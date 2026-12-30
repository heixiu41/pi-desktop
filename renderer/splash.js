/* Pi Desktop — 启动窗口：像素培育箱生命游戏 + 平滑进度 + 交接 */
(function () {
  "use strict";

  const root = document.getElementById("splashContent");
  const statusEl = document.getElementById("splashStatus");
  const percentEl = document.getElementById("splashPercent");
  const barInner = document.getElementById("splashBarInner");
  const barTrack = document.querySelector(".splash-bar");
  const continueBtn = document.getElementById("splashContinue");
  const stageBox = document.getElementById("stageBox");
  const stepEls = Array.from(document.querySelectorAll(".splash-step"));

  const STATUS_MAP = [
    { match: "正在检测 Pi 环境", step: 0, pct: 12 },
    { match: "正在初始化模型", step: 1, pct: 30 },
    { match: "正在同步节点说明书", step: 2, pct: 46 },
    { match: "正在加载节点系统", step: 2, pct: 58 },
    { match: "正在初始化知识库", step: 3, pct: 72 },
    { match: "正在加载蓝图与工具", step: 3, pct: 84 },
    { match: "正在准备今日总结", step: 4, pct: 90 },
    { match: "正在创建会话", step: 4, pct: 96 },
    { match: "就绪", step: 5, pct: 100 },
  ];

  let currentStep = 0;
  let failed = false;
  let targetPct = 4;
  let shownPct = 0;
  let leaving = false;

  function setStatus(text, cls) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "splash-status" + (cls ? " " + cls : "");
  }

  function renderSteps() {
    stepEls.forEach((el, i) => {
      el.classList.toggle("done", currentStep > i);
      el.classList.toggle("active", !failed && currentStep === i);
    });
  }

  function paint() {
    const clamped = Math.max(0, Math.min(100, shownPct));
    const p = Math.round(clamped);
    if (percentEl) percentEl.textContent = `${p}%`;
    if (barInner) barInner.style.width = `${clamped}%`;
    if (barTrack) barTrack.setAttribute("aria-valuenow", String(p));
  }

  function pushTo(target) {
    targetPct = Math.max(targetPct, Math.min(100, target));
  }

  // 30ms 定时插值（不用 rAF，避免后台/隐藏窗口节流导致卡住）
  setInterval(() => {
    if (leaving) return;
    const diff = targetPct - shownPct;
    if (Math.abs(diff) < 0.25) {
      if (shownPct !== targetPct) { shownPct = targetPct; paint(); }
      return;
    }
    shownPct += diff * 0.2;
    paint();
  }, 30);

  /* ---------- 生命游戏：只在培育箱 #stageBox 内演化 ---------- */
  let field = null;
  const STAGE_PAD = 8;

  function getAvoidRects() {
    if (!stageBox) return [];
    const r = stageBox.getBoundingClientRect();
    // 返回「培育箱外部」的区域作为避让区：即左、右、上、下四块外围区域
    return [
      { left: -20, top: -20, right: r.left + STAGE_PAD, bottom: 2000 },
      { left: r.right - STAGE_PAD, top: -20, right: 2000, bottom: 2000 },
      { left: r.left - 20, top: -20, right: r.right + 20, bottom: r.top + STAGE_PAD },
      { left: r.left - 20, top: r.bottom - STAGE_PAD, right: r.right + 20, bottom: 2000 },
    ];
  }

  function stampInStage(key, colors) {
    if (!field || !field.grid || !window.PiLife) return false;
    const g = field.grid;
    const rows = window.PiLife.PATTERNS[key];
    if (!rows) return false;
    const w = rows[0].length, h = rows.length;
    for (let tries = 0; tries < 20; tries++) {
      const x = 3 + Math.floor(Math.random() * Math.max(1, g.cols - w - 6));
      const y = 3 + Math.floor(Math.random() * Math.max(1, g.rows - h - 6));
      let blocked = false;
      for (let yy = y - 1; yy < y + h + 1 && !blocked; yy++) {
        for (let xx = x - 1; xx < x + w + 1; xx++) {
          const idx = yy * g.cols + xx;
          if (g.mask[idx] || g.cells[idx]) { blocked = true; break; }
        }
      }
      if (!blocked) return g.stamp(key, x, y, 0, colors || [0, 1, 2, 3]);
    }
    return false;
  }

  function celebrate() {
    if (!field || failed || leaving) return;
    const keys = ["glider", "piHeptomino", "rPentomino", "lwss"];
    for (let i = 0; i < 5; i++) {
      stampInStage(keys[i % keys.length], [i % 4, (i + 2) % 4, 0, 3]);
    }
    field.draw();
  }

  if (window.PiLife && document.getElementById("splashLifeCanvas")) {
    field = new PiLife.LifeField(document.getElementById("splashLifeCanvas"), {
      cellSize: 7,
      gap: 1,
      speedMs: 200,
      alpha: 0.95,
      avoidRects: getAvoidRects,
    });
    // 初始在培育箱里播几颗经典图案
    stampInStage("glider", [0, 1, 2]);
    stampInStage("piHeptomino", [0, 2, 1]);
    stampInStage("rPentomino", [3, 0, 1]);
    stampInStage("acorn", [1, 3, 2]);
    field.start();
    field.draw();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => field && field.resize());
    }
  }

  function applyStatus(d) {
    if (leaving) return;
    const text = String(d?.text || "");
    const cls = d?.cls || "";

    if (cls === "error" || /失败|错误/.test(text)) {
      failed = true;
      root?.classList.add("error-state");
      setStatus(text, "error");
      renderSteps();
      if (continueBtn) continueBtn.hidden = false;
      pushTo(Math.min(100, Math.max(targetPct, shownPct)));
      return;
    }

    setStatus(text, cls);
    const hit = STATUS_MAP.find((m) => text.includes(m.match)) || (cls === "done" ? STATUS_MAP[STATUS_MAP.length - 1] : null);
    if (!hit) return;

    currentStep = hit.step;
    renderSteps();
    if (hit.step >= stepEls.length) {
      barInner?.classList.add("done");
      percentEl?.classList.remove("active");
      celebrate();
    }
    pushTo(hit.pct);
  }

  renderSteps();
  paint();

  if (window.pi?.onEvent) {
    window.pi.onEvent("splash:status", applyStatus);
    window.pi.onEvent("splash:handoff", () => {
      if (leaving) return;
      // 交接瞬间定格在 100%（若此前失败则保持错误状态不伪造成功）
      if (!failed) {
        shownPct = 100;
        targetPct = 100;
        currentStep = 5;
        barInner?.classList.add("done");
        percentEl?.classList.remove("active");
        paint();
        renderSteps();
        setStatus("就绪 ✓", "done");
      }
      leaving = true;
      field?.pause();
      // 先让 100% 就绪画面定格 180ms 给用户看清，再开始内容淡出
      setTimeout(() => root?.classList.add("leaving"), 180);
    });
  }

  continueBtn?.addEventListener("click", () => {
    continueBtn.disabled = true;
    window.pi?.splashContinue?.();
  });

  if (window.pi?.splashReady) window.pi.splashReady();
})();
