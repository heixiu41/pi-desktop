/**
 * RAG 引擎：本地知识库
 * - 模型：Xenova/bge-small-zh-v1.5（本地 ONNX，通过受管下载拉取 → 显示在下载面板）
 * - 向量：自建余弦相似度索引，JSON 持久化到 ~/.pi/kb/
 * - 支持：导入文本/文件 → 分块 → 嵌入 → 检索
 */
import { EventEmitter } from "node:events";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  copyFile,
  stat,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface as readlineCreateInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, "embed-worker.mjs");

const KB_DIR = path.join(os.homedir(), ".pi", "kb");
const MODELS_DIR = path.join(KB_DIR, "models");
const INDEX_FILE = path.join(KB_DIR, "index.json");
const EMBED_MODEL = "Xenova/bge-small-zh-v1.5";
const HF_MIRROR = "https://hf-mirror.com/";
const MODEL_FILES = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/model_quantized.onnx",
];
const CHUNK_SIZE = 700;
const CHUNK_OVERLAP = 80;

export class RagEngine extends EventEmitter {
  constructor({ downloadManager }) {
    super();
    this.downloadManager = downloadManager;
    this.docs = []; // {id, name, source, updated, chunks}
    this.chunks = []; // {id, docId, text, vec}
    this.modelReady = false;
    this.modelError = null;
  }

  async init() {
    await mkdir(MODELS_DIR, { recursive: true });
    await this._loadIndex();
    // 后台异步拉取/校验模型，不阻塞应用启动（首次下载模型可能耗时数分钟）
    this._modelInitPromise = this.ensureModel().catch(() => false);
    return this;
  }

  async whenModelReady() {
    if (this.modelReady) return true;
    if (!this._modelInitPromise) this._modelInitPromise = this.ensureModel().catch(() => false);
    await this._modelInitPromise;
    return this.modelReady;
  }

  status() {
    return {
      modelReady: this.modelReady,
      modelError: this.modelError,
      model: EMBED_MODEL,
      docCount: this.docs.length,
      chunkCount: this.chunks.length,
    };
  }

  /* ---------- 模型 ---------- */

  /** 检查/下载模型文件（走受管下载 → 显示在下载面板）。单例防并发重入。 */
  async ensureModel(force = false) {
    if (!force && this._ensureModelRunning) return this._ensureModelRunning;
    if (force) this.modelReady = false;
    const p = this._ensureModelInner(force).finally(() => {
      this._ensureModelRunning = null;
      this._modelInitPromise = null;
    });
    this._ensureModelRunning = p;
    return p;
  }

  async _fileNonEmpty(p) {
    try {
      return (await stat(p)).size > 0;
    } catch {
      return false;
    }
  }

  /** 等待受管下载完成；若被暂停则挂起等待恢复完成（监听 change 事件而非一次性 promise） */
  _waitTaskComplete(task) {
    return new Promise((resolve, reject) => {
      if (task.status === "completed") return resolve();
      const dm = this.downloadManager;
      const onChange = () => {
        if (task.status === "completed") {
          cleanup();
          resolve();
        } else if (task.status === "failed" || task.status === "stopped") {
          cleanup();
          reject(new Error(task.error || "下载未完成"));
        }
      };
      const cleanup = () => dm.off("change", onChange);
      dm.on("change", onChange);
    });
  }

  async _ensureModelInner(force) {
    const modelDir = path.join(MODELS_DIR, EMBED_MODEL);
    const missing = [];
    for (const f of MODEL_FILES) {
      if (!(await this._fileNonEmpty(path.join(modelDir, f)))) missing.push(f);
    }
    if (!missing.length) {
      this.modelReady = true;
      this.modelError = null;
      this.emit("status", { modelReady: true });
      return true;
    }
    this.emit("status", { downloading: true, text: "正在下载嵌入模型…" });
    try {
      for (const f of missing) {
        const dest = path.dirname(path.join(modelDir, f));
        const url = `${HF_MIRROR}${EMBED_MODEL}/resolve/main/${f}`;
        // 若该目标文件已有未完成的模型任务，复用并恢复（resume 处理暂停，retry 处理失败/停止）
        const targetPart = path.join(dest, path.basename(f) + ".part").toLowerCase();
        let task = [...this.downloadManager.tasks.values()].find(
          (t) =>
            t.source === "model" &&
            t.partPath &&
            t.partPath.toLowerCase() === targetPart &&
            t.status !== "completed"
        );
        if (task) {
          if (task.status === "paused") this.downloadManager.resume(task.id);
          else if (task.status === "failed" || task.status === "stopped") this.downloadManager.retry(task.id);
        } else {
          task = this.downloadManager.add({
            url,
            dest,
            filename: path.basename(f),
            source: "model",
          });
        }
        await this._waitTaskComplete(task);
        if (!(await this._fileNonEmpty(path.join(modelDir, f)))) {
          throw new Error(`模型文件 ${f} 下载后为空`);
        }
      }
      this.modelReady = true;
      this.modelError = null;
      this.emit("status", { modelReady: true, downloading: false });
      return true;
    } catch (err) {
      this.modelError = err?.message || String(err);
      this.modelReady = false;
      this.emit("status", { modelReady: false, downloading: false, error: this.modelError });
      return false;
    }
  }

  async _getWorker() {
    if (this._worker && !this._worker.killed && this._worker.exitCode === null) return this._worker;
    if (this._workerSpawnPromise) return this._workerSpawnPromise;
    this._workerSpawnPromise = (async () => {
      const child = spawn(process.env.NODE_BIN || "node", [WORKER_SCRIPT], {
        stdio: ["pipe", "pipe", "inherit"],
        windowsHide: true, // Windows：隐藏子进程控制台窗口（避免 node.exe 弹出闪烁）
      });
      this._worker = child;
      this._pending = new Map();
      this._msgId = this._msgId || 0;
      const rl = readlineCreateInterface({ input: child.stdout });
      this._workerRl = rl;
      rl.on("line", (line) => {
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }
        const p = this._pending?.get(msg.id);
        if (!p) return;
        this._pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.type === "error") p.reject(new Error(msg.error));
        else p.resolve(msg);
      });
      const onGone = (reason) => {
        if (this._worker !== child) return;
        this._worker = null;
        try { rl.close(); } catch { /* ignore */ }
        for (const p of this._pending?.values() || []) {
          clearTimeout(p.timer);
          p.reject(new Error(reason));
        }
        this._pending?.clear();
      };
      child.on("exit", () => onGone("嵌入进程已退出"));
      child.on("close", () => onGone("嵌入进程已关闭"));
      child.on("error", (err) => onGone(`嵌入进程启动失败：${err?.message || err}（请确认系统已安装 Node.js）`));
      child.stdin.on("error", () => { /* EPIPE 由 pending reject 兜底 */ });
      return child;
    })();
    try {
      return await this._workerSpawnPromise;
    } finally {
      this._workerSpawnPromise = null;
    }
  }

  async embed(texts) {
    const w = await this._getWorker();
    const id = ++this._msgId;
    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error("嵌入计算超时"));
      }, 180000);
      timer.unref?.();
      this._pending.set(id, { resolve, reject, timer });
      try {
        w.stdin.write(JSON.stringify({ id, type: "embed", texts }) + "\n", (err) => {
          if (err && this._pending.has(id)) {
            clearTimeout(timer);
            this._pending.delete(id);
            reject(err);
          }
        });
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
    return res.vecs;
  }

  /** 释放嵌入子进程与索引缓存（应用退出时调用） */
  dispose() {
    try { this._workerRl?.close(); } catch { /* ignore */ }
    if (this._worker && this._worker.exitCode === null) {
      try { this._worker.stdin.end(); } catch { /* ignore */ }
      try { this._worker.kill(); } catch { /* ignore */ }
    }
    this._worker = null;
    for (const p of this._pending?.values() || []) {
      clearTimeout(p.timer);
      p.reject(new Error("RAG 引擎已关闭"));
    }
    this._pending?.clear();
  }

  /* ---------- 索引 ---------- */

  async _loadIndex() {
    try {
      const raw = await readFile(INDEX_FILE, "utf-8");
      const data = JSON.parse(raw);
      this.docs = Array.isArray(data.docs) ? data.docs : [];
      this.chunks = Array.isArray(data.chunks) ? data.chunks : [];
    } catch (err) {
      this.docs = [];
      this.chunks = [];
      // JSON 解析失败说明索引损坏：保留 .bak 备份而不是静默清掉用户数据
      if (err?.name === "SyntaxError") {
        try {
          await copyFile(INDEX_FILE, `${INDEX_FILE}.corrupt-${Date.now()}.bak`);
          console.error("[kb] 索引文件损坏，已备份原文件");
        } catch { /* ignore */ }
      }
    }
  }

  async _persist() {
    await mkdir(KB_DIR, { recursive: true });
    // 写临时文件后原子替换，防止写入中断导致索引文件损坏
    const tmp = `${INDEX_FILE}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(
      tmp,
      JSON.stringify({ docs: this.docs, chunks: this.chunks }),
      "utf-8"
    );
    await rename(tmp, INDEX_FILE);
  }

  /** 串行化索引修改（导入/删除并发时避免相互覆盖与重复写盘） */
  _enqueueMutation(fn) {
    const next = (this._mutationQueue || Promise.resolve()).then(fn, fn);
    this._mutationQueue = next.then(() => {}, () => {});
    return next;
  }

  /* ---------- 导入 ---------- */

  async importText({ name, content, source }) {
    const text = String(content || "").trim();
    if (!text) throw new Error("内容为空");
    if (text.length > 5_000_000) {
      throw new Error("单篇文本超过 500 万字符上限，请拆分后再导入");
    }
    // 分块与向量化放在锁外执行；分批计算防止单次大 batch 撑爆内存
    const pieces = chunkText(text, CHUNK_SIZE, CHUNK_OVERLAP);
    if (!pieces.length) throw new Error("无法分块");
    if (!this.modelReady) await this.whenModelReady();
    if (!this.modelReady) throw new Error(`嵌入模型尚未就绪${this.modelError ? "：" + this.modelError : ""}`);
    const vecs = [];
    for (let i = 0; i < pieces.length; i += 32) {
      vecs.push(...(await this.embed(pieces.slice(i, i + 32))));
    }
    return this._enqueueMutation(async () => {
      const doc = {
        id: crypto.randomUUID().slice(0, 8),
        name: name || `文档 ${this.docs.length + 1}`,
        source: source || "text",
        updated: Date.now(),
        chunks: pieces.length,
      };
      for (let i = 0; i < pieces.length; i++) {
        this.chunks.push({
          id: `${doc.id}-${i}`,
          docId: doc.id,
          text: pieces[i],
          vec: vecs[i],
        });
      }
      this.docs.push(doc);
      try {
        await this._persist();
      } catch (err) {
        // 写盘失败回滚内存，保持内存与磁盘一致
        this.docs = this.docs.filter((d) => d.id !== doc.id);
        this.chunks = this.chunks.filter((c) => c.docId !== doc.id);
        throw err;
      }
      this.emit("change", this.status());
      return { id: doc.id, name: doc.name, chunks: pieces.length };
    });
  }

  async importFile(filePath) {
    if (typeof filePath !== "string" || !filePath) throw new Error("无效的文件路径");
    const st = await stat(filePath);
    if (!st.isFile()) throw new Error("选择的不是文件");
    if (st.size > 20 * 1024 * 1024) throw new Error("文件超过 20MB 上限，请拆分后导入");
    const buf = await readFile(filePath);
    // 简单二进制检测：前 8KB 含 NUL 字节则拒绝导入
    if (buf.subarray(0, 8192).includes(0)) throw new Error("不支持二进制文件导入（仅支持文本类文档）");
    let content;
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
      content = buf.toString("utf16le");
    } else {
      content = buf.toString("utf-8");
      if (content.includes("�") && content.length > 0) {
        // Node Buffer.toString 不支持 gbk，需用内置 TextDecoder（full-icu）
        content = new TextDecoder("gbk").decode(buf);
      }
    }
    const name = path.basename(filePath);
    return this.importText({ name, content, source: filePath });
  }

  async deleteDoc(docId) {
    return this._enqueueMutation(async () => {
      const prevDocs = this.docs;
      const prevChunks = this.chunks;
      this.docs = this.docs.filter((d) => d.id !== docId);
      this.chunks = this.chunks.filter((c) => c.docId !== docId);
      try {
        await this._persist();
      } catch (err) {
        this.docs = prevDocs;
        this.chunks = prevChunks;
        throw err;
      }
      this.emit("change", this.status());
    });
  }

  /* ---------- 检索 ---------- */

  async search(query, k = 4) {
    const q = String(query || "").trim();
    if (!q) return [];
    if (!this.modelReady) {
      await this.whenModelReady();
      if (!this.modelReady) {
        throw new Error(`嵌入模型尚未就绪${this.modelError ? "：" + this.modelError : ""}`);
      }
    }
    const [qvec] = await this.embed([q]);
    // 归一化向量点积 = 余弦相似度；避免每次检索浅拷贝整个向量数组，仅排序索引
    const kBest = Math.max(1, Math.min(Number(k) || 4, 100));
    const candidates = [];
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (Array.isArray(c.vec) && c.vec.length) {
        candidates.push({ idx: i, score: dot(qvec, c.vec) });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const docNames = new Map(this.docs.map((d) => [d.id, d.name]));
    return candidates.slice(0, kBest).map(({ idx, score }) => {
      const c = this.chunks[idx];
      return {
        text: c.text,
        score: +score.toFixed(4),
        docId: c.docId,
        docName: docNames.get(c.docId) || "",
      };
    });
  }

  /* ---------- 清单 ---------- */

  listDocs() {
    return this.docs.map((d) => ({
      id: d.id,
      name: d.name,
      source: d.source,
      updated: new Date(d.updated).toISOString(),
      chunks: d.chunks || 0,
    }));
  }
}

/* ---------- 工具函数 ---------- */

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** 分块：按段落合并到目标长度，块间带重叠；超长段落再硬切 */
export function chunkText(text, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  const clean = String(text || "").replace(/\r/g, "").trim();
  if (!clean) return [];
  const paras = clean.split(/\n{2,}/);
  const chunks = [];
  let cur = "";
  const flush = () => {
    if (cur.trim()) chunks.push(cur.trim());
  };
  for (const p of paras) {
    const para = p.trim();
    if (!para) continue;
    if (para.length > size) {
      // 超长段落硬切
      flush();
      cur = "";
      for (let i = 0; i < para.length; i += size - overlap) {
        chunks.push(para.slice(i, i + size).trim());
      }
      continue;
    }
    if (cur && (cur + "\n\n" + para).length > size) {
      flush();
      cur = cur.slice(-overlap) + "\n\n" + para;
    } else {
      cur = cur ? cur + "\n\n" + para : para;
    }
  }
  flush();
  return chunks.filter(Boolean);
}
