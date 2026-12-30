/**
 * 下载管理器：统一管理所有下载任务（Pi 工具触发的 + 侧边栏手动添加的）。
 * 支持：进度跟踪、速度计算、暂停/继续（Range 断点续传）、停止、失败重试。
 * 可靠性设计：
 * - 未完成数据写入 <文件名>.part，完成后原子重命名为最终文件，避免残缺文件被误用
 * - 断点偏移始终以磁盘 .part 实际大小为准，避免网络缓冲字节数导致文件错位
 * - 每轮下载独立 Promise 与 runId，暂停/恢复/重试后旧请求回调不会污染新轮次
 */
import { EventEmitter } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir, stat, unlink, rename } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const DEFAULT_DIR = path.join(os.homedir(), "Downloads");
const MAX_REDIRECTS = 10;
const UA = "pi-desktop/1.1";
const SPEED_INTERVAL = 500;
const IDLE_TIMEOUT_MS = 45000; // 45 秒无任何数据到达视为连接假死

const ACTIVE_STATUS = new Set(["downloading", "queued"]);

function isActive(task) {
  return ACTIVE_STATUS.has(task.status);
}

function sanitizeFilename(name) {
  let n = String(name || "download").trim();
  n = n.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
  n = n.replace(/[. ]+$/g, "");
  if (!n) n = "download";
  if (n.length > 180) {
    const ext = path.extname(n);
    n = n.slice(0, Math.max(1, 180 - ext.length)) + ext;
  }
  return n;
}

function defaultFilename(url) {
  try {
    const u = new URL(url);
    const seg = decodeURIComponent(u.pathname.split("/").pop() || "");
    return sanitizeFilename(seg) || "download";
  } catch {
    return "download";
  }
}

export class DownloadManager extends EventEmitter {
  constructor({ dir = DEFAULT_DIR } = {}) {
    super();
    this.defaultDir = dir;
    this.tasks = new Map();
  }

  /** 添加并开始一个下载任务，返回任务对象（含 promise） */
  add({ url, dest, filename, source = "manual" }) {
    if (typeof url !== "string" || !url.trim()) {
      throw new Error("缺少下载链接");
    }
    let u;
    try {
      u = new URL(url.trim());
    } catch {
      throw new Error(`无效的链接: ${url}`);
    }
    if (!/^https?:$/.test(u.protocol)) {
      throw new Error("仅支持 http/https 链接");
    }

    const dir = dest ? path.resolve(dest) : this.defaultDir;
    const baseName = sanitizeFilename(filename || defaultFilename(u.href));
    let name = baseName;
    // 若已有活动/暂停任务写入同一目标，自动改名避免两个写流互相覆盖
    const conflicts = (candidate) =>
      [...this.tasks.values()].some(
        (t) =>
          t.status !== "completed" &&
          path.join(dir, t.filename).toLowerCase() === path.join(dir, candidate).toLowerCase()
      );
    let counter = 1;
    while (conflicts(name)) {
      const ext = path.extname(baseName);
      name = `${path.basename(baseName, ext)} (${counter++})${ext}`;
    }

    const fullPath = path.join(dir, name);
    const task = {
      id: crypto.randomUUID(),
      url: u.href,
      filename: name,
      dir,
      fullPath,
      partPath: `${fullPath}.part`,
      status: "downloading",
      received: 0,
      total: null,
      percent: null,
      speed: 0,
      error: null,
      source,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      promise: null,
      _resolve: null,
      _reject: null,
      _abort: null,
      _stream: null,
      _res: null,
      _speedTimer: null,
      _lastBytes: 0,
      _lastTime: 0,
      _runId: 0,
      _redirects: 0,
    };
    this._resetPromise(task);

    this.tasks.set(task.id, task);
    this._run(task);
    this._emit("started", task);
    return task;
  }

  _resetPromise(task) {
    task.promise = new Promise((resolve) => {
      task._resolve = resolve;
    });
  }

  pause(id) {
    const task = this.tasks.get(id);
    if (!task || !isActive(task)) return;
    task.status = "paused";
    this._abortRequest(task);
    this._stopSpeedTimer(task);
    this._settle(task, { ok: false, paused: true, filename: task.filename });
    this._emit("paused", task);
  }

  resume(id) {
    const task = this.tasks.get(id);
    if (!task || task.status !== "paused") return;
    task.status = "downloading";
    task.error = null;
    task.updatedAt = Date.now();
    this._resetPromise(task);
    this._run(task);
    this._emit("started", task);
  }

  /** 停止并删除未完成的部分文件 */
  stop(id) {
    const task = this.tasks.get(id);
    if (!task || task.status === "completed") return;
    const wasActive = isActive(task);
    task.status = "stopped";
    task._runId++; // 使在途轮次立即失效
    this._abortRequest(task);
    this._stopSpeedTimer(task);
    this._settle(task, { ok: false, stopped: true, filename: task.filename });
    this._deletePart(task);
    if (wasActive) this._emit("stopped", task);
    else this._emit("change", task);
  }

  retry(id) {
    const task = this.tasks.get(id);
    if (!task || (task.status !== "failed" && task.status !== "stopped")) return;
    task.status = "downloading";
    task.error = null;
    task.speed = 0;
    task.updatedAt = Date.now();
    this._resetPromise(task);
    this._run(task);
    this._emit("started", task);
  }

  get(id) {
    return this.tasks.get(id);
  }

  remove(id) {
    const task = this.tasks.get(id);
    if (!task) return null;
    if (task.status !== "completed") {
      task.status = "stopped";
      task._runId++;
      this._abortRequest(task);
      this._settle(task, { ok: false, removed: true, filename: task.filename });
      this._deletePart(task);
    }
    this._stopSpeedTimer(task);
    this.tasks.delete(id);
    this.emit("change", task);
    return task;
  }

  list() {
    return [...this.tasks.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((task) => this.toJSON(task));
  }

  /** 应用退出时中止所有活动任务并关闭写流，避免文件句柄占用 */
  dispose() {
    for (const task of this.tasks.values()) {
      task._runId++;
      this._abortRequest(task);
      this._stopSpeedTimer(task);
    }
  }

  // ---------- 内部 ----------

  toJSON(task) {
    const pct =
      task.total && task.total > 0
        ? Math.min(100, Math.round((task.received / task.total) * 100))
        : null;
    return {
      id: task.id,
      url: task.url,
      filename: task.filename,
      dir: task.dir,
      fullPath: task.fullPath,
      status: task.status,
      received: task.received,
      total: task.total,
      percent: pct,
      speed: task.speed,
      error: task.error,
      source: task.source,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }

  _emit(event, task) {
    if (event !== "change") this.emit(event, task);
    this.emit("change", task);
  }

  _deletePart(task) {
    // 等写流真正关闭后再删除（Windows 下打开中的句柄无法删除）
    const ws = task._closedStream || task._stream;
    const rm = () => {
      unlink(task.partPath).catch((err) => {
        if (err?.code !== "ENOENT") console.warn("[dl] 清理残留文件失败:", err?.message);
      });
    };
    if (ws && !ws.closed && !ws.destroyed) {
      let cleaned = false;
      const once = () => {
        if (cleaned) return;
        cleaned = true;
        rm();
      };
      ws.once("close", once);
      setTimeout(once, 2000);
    } else {
      setTimeout(rm, 100);
    }
  }

  _settle(task, result) {
    const resolve = task._resolve;
    task._resolve = null;
    if (resolve) resolve(result);
  }

  _abortRequest(task) {
    if (task._res) {
      try { task._res.destroy(); } catch { /* ignore */ }
      task._res = null;
    }
    if (task._abort) {
      try { task._abort.abort(); } catch { /* ignore */ }
      task._abort = null;
    }
    if (task._stream) {
      const ws = task._stream;
      task._stream = null;
      task._closedStream = ws;
      try { ws.destroy(); } catch { /* ignore */ }
    }
  }

  _startSpeedTimer(task) {
    this._stopSpeedTimer(task); // 先清旧定时器，防止重复 interval
    task._lastBytes = task.received;
    task._lastTime = Date.now();
    task._speedTimer = setInterval(() => {
      if (!isActive(task)) return;
      const now = Date.now();
      const dt = (now - task._lastTime) / 1000;
      if (dt <= 0) return;
      const instant = Math.max(0, (task.received - task._lastBytes) / dt);
      task.speed = task.speed === 0 ? instant : task.speed * 0.7 + instant * 0.3;
      task._lastBytes = task.received;
      task._lastTime = now;
      this._emit("change", task);
    }, SPEED_INTERVAL);
    task._speedTimer.unref?.();
  }

  _stopSpeedTimer(task) {
    if (task._speedTimer) {
      clearInterval(task._speedTimer);
      task._speedTimer = null;
    }
    task.speed = 0;
  }

  async _run(task) {
    task._redirects = 0;
    const runId = ++task._runId;
    const isStale = () => task._runId !== runId || task.status !== "downloading";
    try {
      await mkdir(task.dir, { recursive: true });
      if (isStale()) return;

      // 续传偏移以磁盘实际落盘字节为准，而不是上次累计的接收字节
      try {
        const st = await stat(task.partPath);
        task.received = st.size;
      } catch {
        task.received = 0;
      }

      this._startSpeedTimer(task);
      let url = task.url;
      for (;;) {
        if (isStale()) return;
        const r = await this._requestOnce(task, url, runId);
        if (isStale()) return;
        if (r.done) break;
        url = r.redirect;
      }

      if (isStale()) return;
      this._stopSpeedTimer(task);
      await this._complete(task);
    } catch (err) {
      if (isStale() || err?.name === "AbortError") return;
      this._stopSpeedTimer(task);
      this._fail(task, err);
    }
  }

  async _complete(task) {
    if (task.status !== "downloading") return;
    // 将 .part 原子移动为正式文件
    try {
      await rename(task.partPath, task.fullPath);
    } catch (err) {
      this._fail(task, new Error(`写入最终文件失败：${err?.message || err}`));
      return;
    }
    task.status = "completed";
    task.updatedAt = Date.now();
    this._settle(task, {
      ok: true,
      path: task.fullPath,
      filename: task.filename,
      size: task.received,
    });
    this._emit("completed", task);
  }

  _fail(task, err) {
    if (task.status === "paused" || task.status === "stopped") return;
    task.status = "failed";
    task.error =
      err?.name === "AbortError" ? "请求被中断" : err?.message || String(err);
    task.updatedAt = Date.now();
    this._abortRequest(task);
    this._settle(task, {
      ok: false,
      error: task.error,
      filename: task.filename,
    });
    this._emit("failed", task);
  }

  /** 发起一次 HTTP 请求：成功返回 { done: true }，重定向返回 { redirect: url } */
  _requestOnce(task, url, runId) {
    return new Promise((resolve, reject) => {
      const isStale = () => task._runId !== runId || task.status !== "downloading";
      const headers = { "User-Agent": UA, "Accept-Encoding": "identity" };
      const offset = task.received;
      if (offset > 0) {
        headers["Range"] = `bytes=${offset}-`;
      }

      const ac = new AbortController();
      task._abort = ac;
      const request = url.startsWith("https:") ? httpsRequest : httpRequest;

      const req = request(url, { headers, signal: ac.signal }, (res) => {
        // 响应回来时已是旧轮次/非下载态，直接丢弃连接
        if (isStale()) {
          res.destroy();
          reject(Object.assign(new Error("请求已取消"), { name: "AbortError" }));
          return;
        }
        const status = res.statusCode;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (++task._redirects > MAX_REDIRECTS) {
            reject(new Error("重定向次数过多"));
            return;
          }
          try {
            resolve({ redirect: new URL(res.headers.location, url).toString() });
          } catch {
            reject(new Error("无效的重定向地址"));
          }
          return;
        }
        if (status >= 400) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }

        if (status === 206 && offset > 0) {
          // 校验 Content-Range 起点与请求偏移一致，不一致则从头重下
          const cr = String(res.headers["content-range"] || "");
          const startMatch = /bytes\s+(\d+)-/.exec(cr);
          const total = parseInt(cr.split("/")[1], 10);
          if (startMatch && Number(startMatch[1]) === offset) {
            task.received = offset;
            if (Number.isFinite(total) && total > 0) task.total = total;
          } else {
            task.received = 0;
            const len = parseInt(res.headers["content-length"] || "0", 10);
            task.total = Number.isFinite(len) && len > 0 ? len : null;
          }
        } else {
          task.received = 0;
          const len = parseInt(res.headers["content-length"] || "0", 10);
          task.total = Number.isFinite(len) && len > 0 ? len : null;
        }

        task._res = res;
        const ws = createWriteStream(task.partPath, {
          flags: task.received > 0 ? "a" : "w",
        });
        task._stream = ws;
        task._closedStream = ws;

        let settled = false;
        let idleTimer = null;
        const resetIdle = () => {
          clearTimeout(idleTimer);
          idleTimer = setTimeout(() => {
            const e = new Error("连接超时：长时间未收到数据");
            res.destroy(e);
            ws.destroy();
          }, IDLE_TIMEOUT_MS);
          idleTimer.unref?.();
        };
        const done = (err, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(idleTimer);
          if (task._res === res) task._res = null;
          if (err) reject(err);
          else resolve(value);
        };

        resetIdle();
        ws.on("error", done);
        res.on("error", done);
        res.on("data", (chunk) => {
          if (isStale()) return;
          resetIdle();
          task.received += chunk.length;
          task.updatedAt = Date.now();
        });
        res.on("end", () => ws.end());
        ws.on("finish", () => done(null, { done: true }));
        ws.on("close", () => done(new Error("写入流意外关闭")));
        res.pipe(ws);
      });

      req.on("error", (err) => {
        if (!isStale()) reject(err);
      });
      req.end();
    });
  }
}
