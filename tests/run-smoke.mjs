/**
 * 运行 Electron 渲染端冒烟测试：
 * npm run smoke
 * 说明：Node 中 require("electron") 返回 electron 可执行文件路径；
 * 启动前必须移除 ELECTRON_RUN_AS_NODE，否则 Electron 会退化为纯 Node 进程。
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const electronPath = require("electron");
const smokeScript = path.join(root, "tests", "smoke-electron.cjs");
const resultFile = path.join(root, "tests", "smoke-result.json");

try { fs.unlinkSync(resultFile); } catch { /* ignore */ }

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.DEEPSEEK_API_KEY;
delete env.PI_API_KEY;
env.ELECTRON_DISABLE_SECURITY_WARNINGS = "1";

const child = spawn(electronPath, [smokeScript, "--no-sandbox", "--disable-gpu"], {
  cwd: root,
  env,
  stdio: "inherit",
  windowsHide: true,
});

const exitCode = await new Promise((resolve) => {
  child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  child.on("error", (err) => {
    console.error("[smoke] 启动 Electron 失败:", err?.message || err);
    resolve(1);
  });
});

let report = null;
try {
  report = JSON.parse(fs.readFileSync(resultFile, "utf-8"));
} catch {
  console.error("[smoke] 未生成测试报告 tests/smoke-result.json");
}
if (report) {
  console.log("[smoke] errors:", report.errors?.length || 0, "index:", JSON.stringify(report.indexRes), "canvas:", JSON.stringify(report.canvasRes));
  if (report.errors?.length) {
    for (const e of report.errors) console.error("[smoke] error:", e);
  }
}
process.exit(exitCode === 0 && report && !(report.errors?.length) ? 0 : 1);
