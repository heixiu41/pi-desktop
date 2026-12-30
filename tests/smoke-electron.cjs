/**
 * Electron 渲染端冒烟测试（无需 API Key）：
 * 在真实 Electron 窗口中加载 index.html 与 canvas.html，拦截并 stub IPC，
 * 验证页面初始化无报错、视图切换不叠加、转义函数安全、Markdown fail-closed、流式增量无异常。
 * 注意：不要用 require("electron") 判定（node 环境下 require("electron") 返回路径字符串），
 * 但本脚本必须以 Electron 主进程方式运行（启动前需清空 ELECTRON_RUN_AS_NODE）。
 */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const ROOT = path.resolve(__dirname, "..");
const errors = [];
const traceFile = path.join(ROOT, "tests", "smoke-trace.log");
const trace = (msg) => fs.appendFileSync(traceFile, `${new Date().toISOString()} ${msg}\n`);
fs.writeFileSync(traceFile, "");
trace("boot");

if (!app || typeof app.whenReady !== "function") {
  trace("not electron main");
  process.exit(2);
}

app.disableHardwareAcceleration();
app.on("window-all-closed", () => trace("window-all-closed"));

function okResult(channel) {
  const map = {
    "pi:get-available-models": [],
    "pi:get-state": { cwd: "C:\\test", modelName: "mock", messages: [], isStreaming: false },
    "dl:list": { tasks: [] },
    "session:history": { sessions: [], archived: [] },
    "home:get-runs": { runs: [] },
    "kb:status": { modelReady: false },
    "kb:list": { docs: [] },
    "summary:get-state": { config: { enabled: false }, items: [], running: false },
    "node:get-state": { presets: [], saved: [], nodes: [] },
    "api:get-state": { providers: [], authOk: false, hasKey: false, models: [] },
    "window:set-titlebar-theme": undefined,
    "window:is-maximized": false,
  };
  return map[channel] ?? {};
}

app.whenReady().then(async () => {
  for (const ch of [
    "pi:get-available-models", "pi:get-state", "pi:get-system-prompt", "dl:list",
    "session:history", "home:get-runs", "kb:status", "kb:list", "summary:get-state",
    "node:get-state", "api:get-state", "window:set-titlebar-theme", "window:is-maximized",
  ]) {
    ipcMain.handle(ch, () => okResult(ch));
  }

  async function loadPage(file, extraChecks = "") {
    trace(`loadPage start ${file}`);
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(ROOT, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.webContents.on("console-message", (_e, level, message) => {
      if (level >= 3) errors.push(`[${file}] console.error: ${message}`);
    });
    win.webContents.on("render-process-gone", (_e, details) => {
      errors.push(`[${file}] render-process-gone: ${JSON.stringify(details)}`);
    });
    win.webContents.on("did-fail-load", (_e, code, desc, url) => {
      errors.push(`[${file}] did-fail-load: ${code} ${desc} ${url}`);
    });
    await win.loadFile(path.join(ROOT, "renderer", file)).catch((e) => {
      errors.push(`[${file}] loadFile error: ${e.message}`);
    });
    trace(`loadFile done ${file}`);
    await new Promise((r) => setTimeout(r, 1200));
    trace(`executing checks ${file}`);
    const result = await win.webContents
      .executeJavaScript(`(async () => { ${extraChecks} })()`)
      .catch((e) => ({ __evalError: e.message }));
    trace(`checks done ${file}: ${JSON.stringify(result)}`);
    win.destroy();
    return result;
  }

  const indexRes = await loadPage("index.html", `
    await new Promise(r => setTimeout(r, 400));
    if (typeof window.pi?.onEvent !== 'function') throw new Error('window.pi bridge missing');
    switchView('kb');
    switchView('summary');
    const kbStillVisible = !document.getElementById('kbView').hidden;
    const summaryVisible = !document.getElementById('summaryView').hidden;
    switchView('api');
    const kbStillVisibleAfterApi = !document.getElementById('kbView').hidden;
    const escaped = escapeHtml('<img src="x" onerror="1">\\'');
    handlers['session:delta']({ kind: 'text', delta: '你好' });
    handlers['session:delta']({ kind: 'text', delta: '，世界 **bold**' });
    handlers['session:message-end']({ message: { role: 'assistant', content: [{ type: 'text', text: '你好，世界 **bold**' }] } });
    const lastHtml = document.querySelector('#msgList .msg.assistant:last-child .text-area')?.innerHTML || '';
    return {
      kbStillVisible, summaryVisible, kbStillVisibleAfterApi,
      escaped, hasBold: lastHtml.includes('<strong>'),
      itemsCount: state.items.length,
    };
  `);

  const canvasRes = await loadPage("canvas.html", `
    await new Promise(r => setTimeout(r, 300));
    return {
      hasCanvasWrap: !!document.getElementById('canvasWrap'),
      title: document.title,
    };
  `);

  const report = {
    indexRes,
    canvasRes,
    errors,
  };
  fs.writeFileSync(path.join(ROOT, "tests", "smoke-result.json"), JSON.stringify(report, null, 2));

  const pass =
    errors.length === 0 &&
    !indexRes?.__evalError &&
    indexRes?.kbStillVisible === false &&
    indexRes?.summaryVisible === true &&
    indexRes?.kbStillVisibleAfterApi === false &&
    indexRes?.hasBold === true &&
    String(indexRes?.escaped).includes("&quot;") &&
    canvasRes?.hasCanvasWrap === true;

  // 用 exitCode + destroy 窗口，确保 stdout 刷出后再退出
  console.log("SMOKE_REPORT", JSON.stringify(report));
  process.exitCode = pass ? 0 : 1;
  app.quit();
}).catch((err) => {
  fs.appendFileSync(traceFile, `FATAL ${err?.stack || err}\n`);
  console.error("SMOKE_FATAL", err?.stack || err);
  process.exitCode = 1;
  app.quit();
});
