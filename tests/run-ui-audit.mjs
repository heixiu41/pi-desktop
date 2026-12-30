// 启动 Electron 运行渲染层 UI 几何/对比度审计与截图
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronPath = require("electron");
const env = { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: "1" };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, [path.join(root, "tests", "ui-audit.cjs"), "--no-sandbox", "--disable-gpu"], {
  cwd: root,
  env,
  stdio: "inherit",
  windowsHide: true,
});
child.on("exit", (code) => process.exit(code ?? 1));
child.on("error", () => process.exit(1));
