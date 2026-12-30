/**
 * 嵌入 worker —— 独立 node 子进程，负责加载 transformers 模型并计算向量。
 * 通过 stdin/stdout JSONL 与主进程通信，规避 Electron 主进程的原生模块兼容风险。
 */
import { pipeline, env } from "@xenova/transformers";
import readline from "node:readline";
import path from "node:path";
import os from "node:os";

const MODEL = "Xenova/bge-small-zh-v1.5";
const MODELS_DIR = path.join(os.homedir(), ".pi", "kb", "models");
// transformers.js v2 在 Node 下将 localModelPath 当普通文件系统路径做字符串拼接，
// 不能传 file:/// URL 字符串（否则 fs.existsSync 永远找不到本地文件）。
env.localModelPath = MODELS_DIR + path.sep;
env.allowRemoteModels = false;
env.allowLocalModels = true;

// 缓存 Promise 而非实例，防止模型加载期间并发请求重复加载两份 ONNX 模型
let extractorPromise = null;
function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", MODEL).catch((err) => {
      extractorPromise = null; // 失败后允许下次重试
      throw err;
    });
  }
  return extractorPromise;
}

// 串行处理推理请求，避免大 batch 并发把子进程内存打爆
let queue = Promise.resolve();
const handleLine = async (line) => {
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  if (req.type === "ping") {
    process.stdout.write(JSON.stringify({ id: req.id, type: "pong", pid: process.pid }) + "\n");
    return;
  }
  if (req.type !== "embed") return;
  try {
    const texts = Array.isArray(req.texts) ? req.texts.map((t) => String(t ?? "")) : [];
    const vecs = [];
    // worker 侧再做一次小批次切片，单次 ONNX 推理不超过 16 条
    const e = await getExtractor();
    for (let i = 0; i < texts.length; i += 16) {
      const sub = texts.slice(i, i + 16);
      const out = await e(sub, { pooling: "mean", normalize: true });
      const data = Array.from(out.data);
      const dim = out.dims[out.dims.length - 1];
      for (let r = 0; r < out.dims[0]; r++) {
        vecs.push(data.slice(r * dim, (r + 1) * dim));
      }
    }
    process.stdout.write(JSON.stringify({ id: req.id, type: "vecs", vecs }) + "\n");
  } catch (err) {
    process.stdout.write(
      JSON.stringify({ id: req.id, type: "error", error: String(err?.message || err) }) + "\n"
    );
  }
};

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  queue = queue.then(() => handleLine(line), () => handleLine(line));
});
process.stdin.on("end", () => process.exit(0));
