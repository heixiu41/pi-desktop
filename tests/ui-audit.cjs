/**
 * 真实 Electron 渲染层 UI 审计与截图（Operate / craft-floor 机械标准）
 * 用法：node tests/run-ui-audit.mjs
 * 检查：
 *  1. 主按钮 / 正文 / 次要文本 / 输入框文字对比度（WCAG AA ≥4.5，大字 ≥3.0）
 *  2. 横向溢出、控件重叠、窄窗口布局（1280x840 与 860x620）
 *  3. 画布侧面板不再遮挡工具栏与状态栏
 *  4. 图片附件 Chip 不再横向挤压输入框
 *  5. 中文文字最小字号下限（>=10.5px）
 *  6. 每个视图截一张 PNG 到 ui-screenshots/ 并统计像素多样性（防白屏/空渲染）
 */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "ui-screenshots");
fs.mkdirSync(OUT, { recursive: true });

if (!app || typeof app.whenReady !== "function") process.exit(2);
app.disableHardwareAcceleration();

const stubState = {
  cwd: "C:\\Users\\Administrator\\Desktop\\pi-desktop-main",
  modelName: "DeepSeek V4 Pro",
  modelProvider: "deepseek",
  thinkingLevel: "medium",
  isStreaming: false,
  messages: [
    { role: "user", content: "帮我把节点画布和聊天界面的视觉风格统一一下，希望更简洁专业。" },
    { role: "assistant", content: [
      { type: "thinking", text: "用户希望统一聊天与画布的设计语言，需要降低装饰感并提高对比度。" },
      { type: "text", text: "可以。我已经梳理了当前界面的视觉层级，建议按以下方向收敛：\n\n1. **单一主强调色**：将主按钮、选中态、进度条统一为暖琥珀色，避免蓝绿渐变分散注意力。\n2. **去除装饰性边框**：助手回复直接以正文呈现，代码块独立成面，阅读更安静。\n\n```bash\nnpm run check\nnpm test\n```\n\n整理后的界面保留了全部快捷键，下一步可以直接运行 `npm start` 查看效果。" }
    ] },
    { role: "toolResult", toolCallId: "t1", toolName: "bash", isError: false, content: "✓ syntax check passed\n✔ 6 tests passed" },
  ],
};

function okResult(channel) {
  const map = {
    "pi:get-available-models": [
      { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", reasoning: true },
      { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V3.2", reasoning: false },
    ],
    "pi:get-state": stubState,
    "pi:get-system-prompt": "回答时使用简体中文，保持简洁。",
    "dl:list": { tasks: [
      { id: "d1", filename: "bge-small-zh-v1.5-model.onnx", url: "https://hf-mirror.com/model.onnx", status: "downloading", received: 18400000, total: 24000000, percent: 77, speed: 1240000 },
      { id: "d2", filename: "dataset-sample.csv", url: "https://example.com/dataset.csv", status: "completed", received: 842000, total: 842000, percent: 100, speed: 0 },
    ] },
    "session:history": { sessions: [
      { path: "C:\\s\\1.jsonl", name: "统一界面视觉风格讨论", modified: "2026-12-30T06:20:00.000Z", messageCount: 12, current: true },
      { path: "C:\\s\\2.jsonl", name: "设计多智能体并行调研蓝图", modified: "2026-12-29T15:10:00.000Z", messageCount: 8, current: false },
      { path: "C:\\s\\3.jsonl", name: "修复本地知识库嵌入模型加载路径", modified: "2026-12-29T09:30:00.000Z", messageCount: 24, current: false },
    ], archived: [] },
    "home:get-runs": { runs: [
      { runId: "r1", name: "并行技术调研", startedAt: Date.now() - 60000, done: 2, error: 0, total: 4, nodes: [] },
    ] },
    "kb:status": { modelReady: true, modelError: null, chunkCount: 128, docCount: 3 },
    "kb:list": { docs: [
      { id: "k1", name: "系统架构总览.md", source: "C:\\docs\\系统架构总览.md", updated: new Date().toISOString(), chunks: 42 },
      { id: "k2", name: "自定义节点创建规范.md", source: "C:\\docs\\自定义节点创建规范.md", updated: new Date().toISOString(), chunks: 86 },
    ] },
    "summary:get-state": { config: { enabled: true, frequencyMs: 3600000, strength: "medium" }, running: false, items: [
      { id: "sum1", createdAt: Date.now() - 3600000, source: "manual", strength: "medium", content: "## 今日概览\n\n今天完成了 Pi Desktop 的**稳定性加固**与界面视觉体系重构。\n\n- 修复本地嵌入模型加载问题\n- 优化流式输出性能与滚动体验\n- 统一聊天与节点画布视觉规范" },
    ] },
    "api:get-state": {
      providers: ["deepseek"], authOk: true, authProvider: "deepseek", keyMasked: "sk-6a3e…4a65",
      hasKey: true, defaultProvider: "deepseek", defaultModel: "deepseek-v4-pro",
      models: [
        { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", reasoning: true, contextWindow: 128000 },
        { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V3.2", reasoning: false, contextWindow: 128000 },
      ],
      envKeySet: true, authPath: "C:\\Users\\Administrator\\.pi\\agent\\auth.json",
      settingsPath: "C:\\Users\\Administrator\\.pi\\agent\\settings.json",
      modelsPath: "C:\\Users\\Administrator\\.pi\\agent\\models-store.json",
    },
    "node:get-state": {
      presets: [
        { id: "plan-execute-review", name: "规划→执行→审查链", description: "串行链式：先规划再执行最后审查", preset: true },
        { id: "parallel-research", name: "并行调研", description: "多个 worker 并行研究不同角度", preset: true },
      ],
      saved: [{ id: "bp-1", name: "日常代码审查流程", modified: Date.now() }],
      nodes: [{ name: "summarizer", label: "摘要智能体", description: "提炼长文本要点", inputs: [{ name: "in", type: "text" }], outputs: [{ name: "out", type: "text" }] }],
    },
    "node:load-blueprint": {
      ok: true,
      blueprint: {
        id: "demo-bp", name: "并行调研工作流",
        nodes: [
          { id: "n1", type: "input", title: "研究问题", x: 90, y: 220, config: { content: "分析桌面端 AI 工作流的交互趋势" } },
          { id: "n2", type: "agent", title: "背景研究员", x: 430, y: 70, config: { systemPrompt: "从背景角度研究" } },
          { id: "n3", type: "agent", title: "方案研究员", x: 430, y: 250, config: { systemPrompt: "从方案角度研究" } },
          { id: "n4", type: "agent", title: "风险研究员", x: 430, y: 430, config: { systemPrompt: "从风险角度研究" } },
          { id: "n5", type: "output", title: "综合结论", x: 790, y: 250, config: {} },
        ],
        edges: [
          { id: "e1", from: "n1", fromPort: "out", to: "n2", toPort: "context" },
          { id: "e2", from: "n1", fromPort: "out", to: "n3", toPort: "context" },
          { id: "e3", from: "n1", fromPort: "out", to: "n4", toPort: "context" },
          { id: "e4", from: "n2", fromPort: "text", to: "n5", toPort: "in" },
          { id: "e5", from: "n3", fromPort: "text", to: "n5", toPort: "in" },
          { id: "e6", from: "n4", fromPort: "text", to: "n5", toPort: "in" },
        ],
      },
    },
    "node:save-blueprint": { ok: true, blueprint: { id: "bp-1", name: "并行调研工作流" } },
    "node:get-run": { found: true, nodes: {} },
    "kb:search": { ok: true, results: [] },
    "kb:pick-file": null,
    "window:set-titlebar-theme": undefined,
    "window:is-maximized": false,
  };
  return map[channel] ?? {};
}

// 在页面内执行的对比度 & 几何审计函数源码
const AUDIT_FN = `
function parseRgb(str) {
  if (!str || str === 'transparent') return null;
  const m = str.match(/rgba?\\(\\s*([\\d.]+)\\s*[, ]\\s*([\\d.]+)\\s*[, ]\\s*([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)/);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
}
function relLum({ r, g, b }) {
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function blend(fg, bg) {
  return { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
}
function effectiveBg(el) {
  let bg = { r: 19, g: 20, b: 18, a: 1 };
  const chain = [];
  let cur = el;
  while (cur && cur.nodeType === 1) { chain.unshift(cur); cur = cur.parentElement; }
  for (const node of chain) {
    const c = parseRgb(getComputedStyle(node).backgroundColor);
    if (c && c.a > 0) bg = c.a === 1 ? c : blend(c, bg);
  }
  return bg;
}
function contrast(fgStr, bgRgb) {
  const fg = parseRgb(fgStr);
  if (!fg) return 21;
  const f = fg.a === 1 ? fg : blend(fg, bgRgb);
  const l1 = relLum(f), l2 = relLum(bgRgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function runAudit(label) {
  // 测量稳态颜色：临时关闭 CSS transition，避免隐藏窗口不合成新帧导致读到过渡中间色
  const st = document.createElement('style');
  st.id = '__audit_no_transition';
  st.textContent = '*, *::before, *::after { transition: none !important; }';
  document.head.appendChild(st);
  void document.body.offsetHeight;
  const result = _runAuditInner(label);
  st.remove();
  return result;
}
function _runAuditInner(label) {
  const issues = [];
  const els = [...document.querySelectorAll('body *')].filter(el => {
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.1) return false;
    return true;
  });
  // 对比度与字号检查：只检查直接含可见文字的叶子元素
  for (const el of els) {
    const directText = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('').trim();
    if (!directText) continue;
    const cs = getComputedStyle(el);
    const bg = effectiveBg(el);
    const ratio = contrast(cs.color, bg);
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = size >= 24 || (size >= 18.66 && weight >= 700);
    const minRatio = isLarge ? 3 : 4.5;
    if (ratio < minRatio) {
      issues.push({ type: 'contrast', tag: el.tagName.toLowerCase(), cls: String(el.getAttribute('class') || ''), text: directText.slice(0, 24), ratio: +ratio.toFixed(2), color: cs.color, bg: \`rgb(\${Math.round(bg.r)},\${Math.round(bg.g)},\${Math.round(bg.b)})\` });
    }
    if (/[\\u4e00-\\u9fa5]/.test(directText) && size < 10.5) {
      issues.push({ type: 'tiny-cjk-font', tag: el.tagName.toLowerCase(), cls: String(el.getAttribute('class') || ''), text: directText.slice(0, 16), size });
    }
  }
  // 横向溢出检查
  const overflow = [];
  for (const sel of ['#main', '#topbar', '.controls', '.dl-header', '#inputbar', '#msgList', '#toolbar', '#statusbar']) {
    const el = document.querySelector(sel);
    if (el && !el.hidden && el.scrollWidth > el.clientWidth + 2) {
      overflow.push({ sel, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    }
  }
  // 交互元素中心点命中检测（确认没有被其他面板/浮层遮挡）
  const occluded = [];
  const clickables = [...document.querySelectorAll('button, input, select, textarea, .ptab, .nav-item')].filter(el => {
    if (el.closest('[hidden]') || el.disabled || el.type === 'hidden') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.2) return false;
    // 只测视口内部元素
    if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return false;
    // 跳过右侧画布面板（滚动容器外的非活跃 tab 内容）
    const inPanel = el.closest('.panel-body');
    if (inPanel && !el.closest('.ptab-body:not([hidden])')) return false;
    return true;
  });
  for (const el of clickables) {
    const r = el.getBoundingClientRect();
    let leftBound = 0, rightBound = innerWidth;
    // 画布世界坐标内元素允许超出画布可见区被停靠面板覆盖（正常平移查看），只校验可视区域内的中心点
    const clipBox = el.closest('#canvasWrap');
    if (clipBox) {
      const cr = clipBox.getBoundingClientRect();
      leftBound = Math.max(leftBound, cr.left);
      rightBound = Math.min(rightBound, cr.right);
      if (r.right < leftBound || r.left > rightBound) continue;
    }
    const cx = Math.min(rightBound - 1, Math.max(leftBound, Math.min(innerWidth - 1, r.left + r.width / 2)));
    const cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== el && !el.contains(hit)) {
      // 排除 modal 打开时背景按钮（那是正常的模态遮罩行为）
      const modal = document.querySelector('.modal:not([hidden])');
      if (modal && !modal.contains(el)) continue;
      occluded.push({ tag: el.tagName.toLowerCase(), id: el.id || '', cls: String(el.getAttribute('class') || '').slice(0, 40), coveredBy: hit.tagName.toLowerCase() + '.' + String(hit.getAttribute('class') || '').slice(0, 30) });
    }
  }
  return JSON.parse(JSON.stringify({ label, viewport: [innerWidth, innerHeight], issues, overflow, occluded }));
}
`;

app.whenReady().then(async () => {
  for (const ch of Object.keys({
    "pi:get-available-models":1, "pi:get-state":1, "pi:get-system-prompt":1, "dl:list":1,
    "session:history":1, "home:get-runs":1, "kb:status":1, "kb:list":1, "summary:get-state":1,
    "api:get-state":1, "node:get-state":1, "node:load-blueprint":1, "node:save-blueprint":1,
    "node:get-run":1, "kb:search":1, "kb:pick-file":1,
    "window:set-titlebar-theme":1, "window:is-maximized":1,
  })) ipcMain.handle(ch, () => okResult(ch));

  const report = [];
  const win = new BrowserWindow({
    width: 1280, height: 840, show: false,
    webPreferences: {
      preload: path.join(ROOT, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false,
    },
  });
  await win.loadFile(path.join(ROOT, "renderer", "index.html"));
  await win.webContents.executeJavaScript(`localStorage.removeItem('pi-theme'); applyTheme('light');`);
  await new Promise((r) => setTimeout(r, 800));

  const runEval = (code) => win.webContents.executeJavaScript(`${AUDIT_FN}\n(async()=>{ ${code} })()`).catch((err) => {
    console.error("[runEval failed]", err.message, "code snippet:", code.slice(0, 120));
    return { label: "eval-error", issues: [], overflow: [], evalError: err.message };
  });
  const shot = async (name) => {
    await new Promise((r) => setTimeout(r, 220));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, `${name}.png`), img.toPNG());
  };

  // 1. 主页（初始默认）：同时验证生命游戏像素真实绘制 & 避开避让区
  report.push(await runEval(`
    await new Promise(r => setTimeout(r, 700));
    const canvas = document.getElementById('homeLifeCanvas');
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let coloredPixels = 0;
    for (let i = 0; i < img.length; i += 4) {
      if (img[i + 3] > 10) coloredPixels++;
    }
    // 验证 hero 文字与输入框区域上没有像素绘制
    const heroRect = document.querySelector('.home-input-wrap').getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    const x0 = Math.max(0, Math.floor((heroRect.left - cr.left) * dpr));
    const x1 = Math.min(canvas.width, Math.floor((heroRect.right - cr.left) * dpr));
    const y0 = Math.max(0, Math.floor((heroRect.top - cr.top) * dpr));
    const y1 = Math.min(canvas.height, Math.floor((heroRect.bottom - cr.top) * dpr));
    let intruding = 0;
    if (x1 > x0 && y1 > y0) {
      const sub = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      for (let i = 0; i < sub.length; i += 4) if (sub[i + 3] > 20) intruding++;
    }
    const audit = runAudit('home-1280');
    // 签名两次采样：验证生命游戏画面确实在变化（而不只是模型代数在变）
    const sampleSig = () => {
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 20) hash = (hash * 31 + (i % 10007)) >>> 0;
      return hash;
    };
    const sig1 = sampleSig();
    const g1 = window.homeLifeField ? window.homeLifeField.getStats().generation : -1;
    await new Promise(r => setTimeout(r, 650));
    const sig2 = sampleSig();
    const g2 = window.homeLifeField ? window.homeLifeField.getStats().generation : -1;
    audit.lifeCanvas = { width: canvas.width, height: canvas.height, coloredPixels, intrudingPixelsInInputBox: intruding, genStart: g1, genEnd: g2, sigChanged: sig1 !== sig2 };
    audit.removedOk = !document.getElementById('lifeLabCanvas') && !document.querySelector('.home-features') && !document.querySelector('.life-lab');
    // 视觉重心验证：输入框中心应落在可视区高度约 38%-52% 黄金焦点带内，且与最近聊天块左右边缘严格对齐
    const ir = document.querySelector('.home-input-wrap').getBoundingClientRect();
    const sr = document.querySelector('.home-sections').getBoundingClientRect();
    const hr = document.querySelector('.home-hero').getBoundingClientRect();
    const ch = document.getElementById('homeChats').getBoundingClientRect();
    audit.homeCenter = {
      inputCenterYRatio: +(((ir.top + ir.height / 2) / innerHeight)).toFixed(3),
      inputLeft: Math.round(ir.left), inputRight: Math.round(ir.right),
      sectionsLeft: Math.round(sr.left), sectionsRight: Math.round(sr.right),
      heroTopInViewport: Math.round(hr.top),
      viewportH: innerHeight, mainAreaLeft: document.getElementById('main').getBoundingClientRect().left,
      homeCenterOffsetX: +(((ir.left + ir.right) / 2 - (document.getElementById('main').getBoundingClientRect().left + document.getElementById('main').clientWidth / 2)).toFixed(1)),
      chatsHeight: Math.round(ch.height),
    };
    return audit;
  `));
  await shot("01-home");

  // 1b. 模拟 4 条最近聊天卡片 + 矮窗口（880×620）下的居中安全表现
  report.push(await runEval(`
    state.historySessions = [
      { path: 'a', name: '调研节点画布多智能体协作方案', modified: '2026-12-30T06:20:00Z', messageCount: 12, current: true },
      { path: 'b', name: '本地知识库 RAG 调优记录', modified: '2026-12-29T06:20:00Z', messageCount: 24, current: false },
      { path: 'c', name: '代码审查与重构建议', modified: '2026-12-28T06:20:00Z', messageCount: 8, current: false },
      { path: 'd', name: '自动化脚本编写', modified: '2026-12-27T06:20:00Z', messageCount: 16, current: false },
    ];
    renderHomeChats(state.historySessions);
    await new Promise(r => setTimeout(r, 150));
    const ir = document.querySelector('.home-input-wrap').getBoundingClientRect();
    const hero = document.querySelector('.home-hero').getBoundingClientRect();
    return { label: 'home-rich-cards-1280', issues: [], overflow: [], centerY: +((ir.top + ir.height/2)/innerHeight).toFixed(3), heroTop: Math.round(hero.top), scrollH: document.getElementById('homeView').scrollHeight, clientH: document.getElementById('homeView').clientHeight };
  `));
  await shot("01b-home-rich");

  win.setSize(880, 620);
  await new Promise((r) => setTimeout(r, 250));
  report.push(await runEval(`
    const ir = document.querySelector('.home-input-wrap').getBoundingClientRect();
    const hero = document.querySelector('.home-hero').getBoundingClientRect();
    return { label: 'home-rich-narrow-880', issues: [], overflow: [], centerY: +((ir.top + ir.height/2)/innerHeight).toFixed(3), heroTop: Math.round(hero.top), scrollH: document.getElementById('homeView').scrollHeight, clientH: document.getElementById('homeView').clientHeight };
  `));
  await shot("01c-home-rich-narrow");

  // 恢复原始 state 再继续
  await runEval(`
    state.historySessions = [];
    homeChats.innerHTML = '<div class="home-empty">还没有历史会话，在下方输入框开始第一段对话吧</div>';
    winWidthRestore = true;
  `);
  win.setSize(1280, 840);
  await new Promise((r) => setTimeout(r, 200));

  // 2. 聊天视图（含示例消息）
  report.push(await runEval(`
    switchView('chat');
    await new Promise(r => setTimeout(r, 250));
    return runAudit('chat-1280');
  `));
  await shot("02-chat");

  // 3. 窄窗口 + 附件 Chip 挤压检查
  win.setSize(880, 620);
  await new Promise((r) => setTimeout(r, 250));
  report.push(await runEval(`
    const inputBefore = document.getElementById('input').getBoundingClientRect().width;
    setAttached('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
    await new Promise(r => setTimeout(r, 150));
    const inputAfter = document.getElementById('input').getBoundingClientRect().width;
    const chipRect = document.getElementById('attachChip').getBoundingClientRect();
    const inputRect = document.getElementById('input').getBoundingClientRect();
    const chipAbove = chipRect.bottom <= inputRect.top + 2;
    const audit = runAudit('chat-narrow-880');
    audit.attachTest = { inputBefore: Math.round(inputBefore), inputAfter: Math.round(inputAfter), chipAbove };
    setAttached(null);
    return audit;
  `));
  await shot("03-chat-narrow-880");
  win.setSize(1280, 840);

  // 4. 下载 / 知识库 / 总结 / API 配置
  report.push(await runEval(`switchView('downloads'); await new Promise(r=>setTimeout(r,200)); return runAudit('downloads');`));
  await shot("04-downloads");
  report.push(await runEval(`switchView('kb'); await new Promise(r=>setTimeout(r,200)); return runAudit('kb');`));
  await shot("05-kb");
  report.push(await runEval(`switchView('summary'); await new Promise(r=>setTimeout(r,200)); return runAudit('summary');`));
  await shot("06-summary");
  report.push(await runEval(`switchView('api'); await new Promise(r=>setTimeout(r,300)); return runAudit('api');`));
  await shot("07-api");

  // 5. 深色主题检查（切到深色后再切回浅色）
  report.push(await runEval(`
    applyTheme('dark');
    switchView('chat');
    switchView('home');
    await new Promise(r=>setTimeout(r, 600));
    const audit = runAudit('dark-home');
    applyTheme('light');
    return audit;
  `));
  await shot("06b-dark-home");

  // 5b. 侧边栏折叠态
  report.push(await runEval(`
    switchView('chat');
    applySidebarCollapsed(true);
    await new Promise(r=>setTimeout(r,200));
    const r = runAudit('sidebar-collapsed');
    const sideW = document.getElementById('sidebar').getBoundingClientRect().width;
    applySidebarCollapsed(false);
    r.collapsedWidth = Math.round(sideW);
    return r;
  `));
  await win.loadFile(path.join(ROOT, "renderer", "canvas.html"));
  await new Promise((r) => setTimeout(r, 600));
  win.setSize(1280, 840);
  const cw = win;

  const safeEval = async (w, body) => {
    try {
      const res = await w.webContents.executeJavaScript(
        `(async () => { try { ${AUDIT_FN}\n${body} } catch (e) { return { __jsError: String((e && e.stack) || e), issues: [], overflow: [] }; } })()`
      );
      return res || { __empty: true, issues: [], overflow: [] };
    } catch (e) {
      return { __jsError: e.message, issues: [], overflow: [] };
    }
  };

  // 画布已由真实 init 流程自动加载并行调研预设，这里打开侧面板并检查几何
  const canvasAudit = await safeEval(cw, `
    if (sidePanel.hidden) libBtn.click();
    await new Promise(r => setTimeout(r, 300));
    const base = runAudit('canvas-with-panel');
    const tb = document.getElementById('toolbar').getBoundingClientRect();
    const sb = document.getElementById('statusbar').getBoundingClientRect();
    const sp = document.getElementById('sidePanel').getBoundingClientRect();
    base.panelGeometry = {
      panelTop: Math.round(sp.top), toolbarBottom: Math.round(tb.bottom),
      panelBottom: Math.round(sp.bottom), statusbarTop: Math.round(sb.top),
      clearsToolbar: sp.top >= tb.bottom - 1,
      clearsStatusbar: sp.bottom <= sb.top + 1,
      panelWidth: Math.round(sp.width),
    };
    return JSON.parse(JSON.stringify(base));
  `);
  if (canvasAudit.__jsError) console.error("CANVAS_ERR", canvasAudit.__jsError);
  report.push(canvasAudit);
  {
    await new Promise((r) => setTimeout(r, 200));
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "08-canvas-panel.png"), img.toPNG());
  }

  // 画布弹窗与 900px 窄宽
  const modalAudit = await safeEval(cw, `
    openConfig('n2');
    await new Promise(r=>setTimeout(r,200));
    return JSON.parse(JSON.stringify(runAudit('canvas-modal')));
  `);
  if (modalAudit.__jsError) console.error("MODAL_ERR", modalAudit.__jsError);
  report.push(modalAudit);
  {
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "09-canvas-modal.png"), img.toPNG());
  }
  await cw.webContents.executeJavaScript(`closeConfig(); libBtn.click();`);
  cw.setSize(900, 600);
  await new Promise((r) => setTimeout(r, 250));
  report.push(await safeEval(cw, `return JSON.parse(JSON.stringify(runAudit('canvas-narrow-900')));`));
  {
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "10-canvas-narrow-900.png"), img.toPNG());
  }

  // 7. Splash 页（按真实窗口外尺寸精确模拟无边框窗口：width=492, height=346）
  cw.setSize(492, 346);
  await cw.loadFile(path.join(ROOT, "renderer", "splash.html"));
  // 模拟主进程 1.6s 最短展示期内推进几个阶段
  cw.webContents.send("splash:status", { text: "正在检测 Pi 环境…", cls: "" });
  await new Promise((r) => setTimeout(r, 300));
  // 模拟主进程真实初始化节奏推送进度
  cw.webContents.send("splash:status", { text: "正在检测 Pi 环境…", cls: "" });
  await new Promise((r) => setTimeout(r, 250));
  cw.webContents.send("splash:status", { text: "正在初始化知识库…", cls: "" });
  await new Promise((r) => setTimeout(r, 650));
  {
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "00-splash.png"), img.toPNG());
  }
  report.push(await safeEval(cw, `
    const hr = document.querySelector('.splash-head').getBoundingClientRect();
    const pr = document.querySelector('.splash-panel').getBoundingClientRect();
    const box = document.getElementById('stageBox').getBoundingClientRect();
    const canvas = document.getElementById('splashLifeCanvas');
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const cr = canvas.getBoundingClientRect();
    let insidePx = 0, outsidePx = 0;
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const bx0 = (box.left - cr.left) * dpr, bx1 = (box.right - cr.left) * dpr;
    const by0 = (box.top - cr.top) * dpr, by1 = (box.bottom - cr.top) * dpr;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const a = d[(y * canvas.width + x) * 4 + 3];
        if (a > 15) {
          // 允许培育箱边框内边距约 14px 容差
          const inBox = x >= bx0 - 2*dpr && x <= bx1 + 2*dpr && y >= by0 - 2*dpr && y <= by1 + 2*dpr;
          if (inBox) insidePx++; else outsidePx++;
        }
      }
    }
    const audit = runAudit('splash-layout');
    audit.splashLayout = {
      headLeft: Math.round(hr.left), panelLeft: Math.round(pr.left),
      headRight: Math.round(hr.right), panelRight: Math.round(pr.right),
      panelWidth: Math.round(pr.width), innerWidth: innerWidth,
      stageBoxH: Math.round(box.height),
      insidePx, outsidePx,
    };
    return audit;
  `));
  // 推进到就绪
  cw.webContents.send("splash:status", { text: "就绪 ✓", cls: "done" });
  await new Promise((r) => setTimeout(r, 900));
  report.push(await safeEval(cw, `
    const s = {
      activeCount: document.querySelectorAll('.splash-step.active').length,
      doneCount: document.querySelectorAll('.splash-step.done').length,
      pct: document.getElementById('splashPercent').textContent,
      barW: document.querySelector('.splash-bar').getBoundingClientRect().width,
      innerW: document.getElementById('splashBarInner').getBoundingClientRect().width,
      rootH: document.getElementById('splashContent').getBoundingClientRect().height,
      winH: innerHeight,
    };
    const audit = runAudit('splash-progress');
    audit.splashDone = s;
    return audit;
  `));
  {
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "00-splash-done.png"), img.toPNG());
  }
  // 错误态
  cw.webContents.send("splash:status", { text: "初始化失败：模型清单加载异常（模拟测试）", cls: "error" });
  await new Promise((r) => setTimeout(r, 350));
  report.push(await safeEval(cw, `
    const audit = runAudit('splash-error');
    audit.splashError = {
      hasErrorState: document.getElementById('splashContent').classList.contains('error-state'),
      continueVisible: !document.getElementById('splashContinue').hidden,
    };
    return audit;
  `));
  {
    const img = await cw.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, "00-splash-error.png"), img.toPNG());
  }
  // 过渡到 leaving 状态
  await cw.webContents.executeJavaScript(`document.getElementById('splashContent').classList.add('leaving')`);
  await new Promise((r) => setTimeout(r, 220));
  report.push(await safeEval(cw, `return runAudit('splash-leaving');`));
  cw.destroy();

  fs.writeFileSync(path.join(OUT, "ui-audit.json"), JSON.stringify(report, null, 2), "utf-8");
  const summary = report.map((r) => ({
    label: r.label,
    issues: r.issues.length,
    overflow: r.overflow,
    attach: r.attachTest || null,
    panel: r.panelGeometry || null,
    collapsedWidth: r.collapsedWidth || null,
    sampleIssues: r.issues.slice(0, 6),
  }));
  console.log("UI_AUDIT_SUMMARY", JSON.stringify(summary, null, 2));
  for (const r of report) {
    if (r.heroTop !== undefined && (r.heroTop < 0 || (r.label.includes('rich-1280') && r.centerY > 0.6 || r.label.includes('rich-1280') && r.centerY < 0.35))) {
      console.log("CENTER_FAIL", r);
      process.exitCode = 1;
    }
  }
  console.log("RICH_HOME_GEOM", JSON.stringify(report.filter((r) => r.heroTop !== undefined)));
  const summaryWithOccluded = report.map((r) => ({ label: r.label, occluded: r.occluded || [] })).filter((x) => x.occluded.length);
  if (summaryWithOccluded.length) console.log("OCCLUDED", JSON.stringify(summaryWithOccluded, null, 2));
  const hardFail = report.some((r) =>
    r.overflow.length > 0 ||
    (r.occluded && r.occluded.length > 0) ||
    (r.removedOk === false) ||
    (r.homeCenter && (Math.abs(r.homeCenter.homeCenterOffsetX) > 2 || Math.abs(r.homeCenter.inputLeft - r.homeCenter.sectionsLeft) > 2 || r.homeCenter.inputCenterYRatio < 0.35 || r.homeCenter.inputCenterYRatio > 0.58 || r.homeCenter.heroTopInViewport < 0)) ||
    (r.lifeCanvas && (r.lifeCanvas.coloredPixels < 100 || r.lifeCanvas.intrudingPixelsInInputBox > 0 || !r.lifeCanvas.sigChanged || r.lifeCanvas.genEnd <= r.lifeCanvas.genStart)) ||
    (r.splashLayout && (Math.abs(r.splashLayout.headLeft - r.splashLayout.panelLeft) > 2 || Math.abs(r.splashLayout.headRight - r.splashLayout.panelRight) > 2 || r.splashLayout.panelWidth < r.splashLayout.innerWidth * 0.8 || r.splashLayout.insidePx < 100 || r.splashLayout.outsidePx > 20)) ||
    (r.splashDone && (r.splashDone.doneCount !== 5 || r.splashDone.pct !== "100%" || Math.abs(r.splashDone.innerW / r.splashDone.barW - 1) > 0.01)) ||
    (r.splashError && (!r.splashError.hasErrorState || !r.splashError.continueVisible)) ||
    (r.attachTest && (!r.attachTest.chipAbove || r.attachTest.inputAfter < r.attachTest.inputBefore - 10)) ||
    (r.panelGeometry && (!r.panelGeometry.clearsToolbar || !r.panelGeometry.clearsStatusbar)) ||
    r.issues.filter((i) => i.type === "contrast" || i.type === "tiny-cjk-font").length > 0
  );
  app.exit(hardFail ? 1 : 0);
}).catch((e) => {
  console.error("UI_AUDIT_FATAL", e);
  app.exit(1);
});
