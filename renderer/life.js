/* ============================================================
 * Pi Desktop — 康威生命游戏像素场（Conway's Game of Life, B3/S23）
 * 参考 pi.dev 官网像素生命游戏场：四色像素（天青蓝/珊瑚红/奶黄/浅湖蓝）缓慢演化。
 * UMD 风格：浏览器通过 <script src="life.js"></script> 挂载 window.PiLife；
 *           Node 测试通过 require("../renderer/life.js") 直接测试纯逻辑 LifeGrid。
 * ============================================================ */
(function (global) {
  "use strict";

  const PALETTE = ["#4d9abf", "#f08f88", "#f1be58", "#83ccd2"];

  // 经典种子图案（"." 死、"O" 活，每行等宽）
  const PATTERNS = {
    glider: [".O.", "..O", "OOO"],
    lwss: [".O..O", "O....", "O...O", "OOOO."],
    rPentomino: [".OO", "OO.", ".O."],
    piHeptomino: ["OOO", ".O.", "O.O"],
    acorn: [".O.....", "...O...", "OO..OOO"],
    blinker: ["OOO"],
    block: ["OO", "OO"],
    beacon: ["OO..", "OO..", "..OO", "..OO"],
    loaf: [".OO.", "O..O", ".O.O", "..O."],
  };

  const PATTERN_KEYS = ["piHeptomino", "rPentomino", "glider", "bHeptomino", "acorn", "lwss"];
  // 兜底安全列表（不含未定义的别名）
  const SAFE_SPAWN_KEYS = ["piHeptomino", "rPentomino", "glider", "acorn", "lwss", "loaf"];

  function formatPattern(rows) {
    return (rows || []).map((r) => String(r).replace(/\s+/g, ".")).join("\n");
  }

  /** 纯逻辑网格：无 DOM 依赖，可在 Node 中独立测试 */
  class LifeGrid {
    constructor(cols, rows, { wrap = false } = {}) {
      this.cols = Math.max(1, Math.floor(cols || 1));
      this.rows = Math.max(1, Math.floor(rows || 1));
      this.wrap = !!wrap;
      const n = this.cols * this.rows;
      this.cells = new Uint8Array(n);
      this.next = new Uint8Array(n);
      this.colors = new Uint8Array(n);
      this.nextColors = new Uint8Array(n);
      this.age = new Uint16Array(n);
      this.generation = 0;
      this.mask = new Uint8Array(n); // 1 = 文字/控件避让死区（不可存活）
    }

    get population() {
      let sum = 0;
      for (let i = 0; i < this.cells.length; i++) sum += this.cells[i];
      return sum;
    }

    index(x, y) {
      return y * this.cols + x;
    }

    inBounds(x, y) {
      return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
    }

    clear() {
      this.cells.fill(0);
      this.next.fill(0);
      this.colors.fill(0);
      this.age.fill(0);
      this.generation = 0;
    }

    get(x, y) {
      if (this.wrap) {
        x = ((x % this.cols) + this.cols) % this.cols;
        y = ((y % this.rows) + this.rows) % this.rows;
      }
      if (!this.inBounds(x, y)) return 0;
      return this.cells[this.index(x, y)];
    }

    set(x, y, alive, color = 0) {
      if (!this.inBounds(x, y)) return false;
      const i = this.index(x, y);
      const val = alive ? 1 : 0;
      if (val && this.mask[i]) return false;
      this.cells[i] = val;
      this.colors[i] = ((color % 4) + 4) % 4;
      this.age[i] = val ? 1 : 0;
      return true;
    }

    stamp(nameOrPattern, x0, y0, color = 0, colors = null) {
      const rows = Array.isArray(nameOrPattern) ? nameOrPattern : PATTERNS[nameOrPattern];
      if (!rows || !rows.length) return false;
      let placed = 0;
      let colorIdx = 0;
      for (let r = 0; r < rows.length; r++) {
        const line = rows[r];
        for (let c = 0; c < line.length; c++) {
          const ch = line[c];
          if (ch !== "O" && ch !== "1" && ch !== "#") continue;
          let col = color;
          if (Array.isArray(colors) && colors.length) {
            col = colors[colorIdx % colors.length];
            colorIdx++;
          }
          if (this.set(x0 + c, y0 + r, 1, col)) placed++;
        }
      }
      return placed > 0;
    }

    randomize(density = 0.12, colorCount = 4) {
      const d = Math.max(0, Math.min(1, density));
      const cc = Math.max(1, Math.min(4, colorCount));
      this.clear();
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          const i = this.index(x, y);
          if (this.mask[i]) continue;
          if (Math.random() < d) {
            this.cells[i] = 1;
            this.colors[i] = Math.floor(Math.random() * cc);
            this.age[i] = 1;
          }
        }
      }
      return this.population;
    }

    resize(cols, rows) {
      const nc = Math.max(1, Math.floor(cols || 1));
      const nr = Math.max(1, Math.floor(rows || 1));
      const n = nc * nr;
      const nextCells = new Uint8Array(n);
      const nextColors = new Uint8Array(n);
      const nextAge = new Uint16Array(n);
      const nextMask = new Uint8Array(n);
      const copyC = Math.min(this.cols, nc);
      const copyR = Math.min(this.rows, nr);
      for (let y = 0; y < copyR; y++) {
        for (let x = 0; x < copyC; x++) {
          const from = y * this.cols + x;
          const to = y * nc + x;
          nextCells[to] = this.cells[from];
          nextColors[to] = this.colors[from];
          nextAge[to] = this.age[from];
        }
      }
      this.cols = nc;
      this.rows = nr;
      this.cells = nextCells;
      this.next = new Uint8Array(n);
      this.colors = nextColors;
      this.nextColors = new Uint8Array(n);
      this.age = nextAge;
      this.mask = nextMask;
      return this;
    }

    /** 新生细胞颜色：继承 3x3 邻域内占比最多的颜色（平局取最先遇到的） */
    _dominantNeighborColor(x, y, fallbackColor) {
      const counts = [0, 0, 0, 0];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx, ny = y + dy;
          const cx = this.wrap ? ((nx % this.cols) + this.cols) % this.cols : nx;
          const cy = this.wrap ? ((ny % this.rows) + this.rows) % this.rows : ny;
          if (!this.inBounds(cx, cy)) continue;
          const idx = this.index(cx, cy);
          if (this.cells[idx]) counts[this.colors[idx] & 3]++;
        }
      }
      let best = fallbackColor & 3, bestCount = -1;
      for (let c = 0; c < 4; c++) {
        if (counts[c] > bestCount && counts[c] > 0) {
          bestCount = counts[c];
          best = c;
        }
      }
      return best;
    }

    step() {
      const { cols, rows, cells, next, colors, nextColors, age, mask, wrap } = this;
      let changed = 0;
      let population = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          if (mask[i]) {
            next[i] = 0;
            continue;
          }
          let n = 0;
          // 手动展开 8 邻居以避免函数调用开销
          for (let dy = -1; dy <= 1; dy++) {
            const ny0 = y + dy;
            const ny = wrap ? ((ny0 % rows) + rows) % rows : ny0;
            if (ny < 0 || ny >= rows) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx0 = x + dx;
              const nx = wrap ? ((nx0 % cols) + cols) % cols : nx0;
              if (nx < 0 || nx >= cols) continue;
              n += cells[ny * cols + nx];
            }
          }
          const alive = cells[i] ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0);
          next[i] = alive;
          if (alive !== cells[i]) changed++;
          if (alive) {
            population++;
            nextColors[i] = alive !== cells[i] ? this._dominantNeighborColor(x, y, colors[i]) : colors[i];
            age[i] = Math.min(65535, age[i] + 1);
          } else {
            age[i] = 0;
          }
        }
      }
      this.cells = next;
      this.next = cells;
      this.colors = nextColors;
      this.nextColors = colors;
      this.generation++;
      return { changed, population };
    }

    stats() {
      return { generation: this.generation, population: this.population, cols: this.cols, rows: this.rows };
    }
  }

  /** 浏览器像素渲染与生命周期管理 */
  class LifeField {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext("2d") : null;
      this.cellSize = options.cellSize || 8;
      this.gap = options.gap !== undefined ? options.gap : 1;
      this.speedMs = options.speedMs || 250;
      this.density = options.density || 0.06;
      this.colors = options.colors || PALETTE;
      this.alpha = options.alpha !== undefined ? options.alpha : 1;
      // 生命周期视觉参数：
      // - ghostAlpha 半消失余晖初始透明度；ghostSteps 余晖衰减代数（按指数衰减消散）
      // - stillGenerations 静态/短周期图案连续无变化多少代后进入淡出退场
      // - fadeGenerations 静态团块淡出退场所用代数（结束后转为半消失余晖）
      this.ghostAlpha = options.ghostAlpha !== undefined ? options.ghostAlpha : 0.45;
      this.ghostDecay = options.ghostDecay || 0.52;
      this.stillGenerations = options.stillGenerations || 10;
      this.fadeGenerations = options.fadeGenerations || 8;
      this.smoothFades = options.smoothFades !== false;
      this.interactive = !!options.interactive;
      this.drawColor = options.drawColor || 0;
      this.pauseWhenHidden = options.pauseWhenHidden !== false;
      this.avoidRects = typeof options.avoidRects === "function" ? options.avoidRects : null;
      this.onStats = typeof options.onStats === "function" ? options.onStats : null;

      const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
      this.reducedMotion = options.reducedMotion !== undefined ? !!options.reducedMotion : !!(mq && mq.matches);
      this.motionQuery = mq;

      this.grid = null;
      this.running = false;
      this.destroyed = false;
      this.active = true; // 视图是否处于可见页面
      this._timer = null;
      this._drawing = false;
      this._raf = 0;
      this._staticDrawn = false;
      this._spawnCounter = 0;

      // 渲染层生命周期缓冲（不影响纯逻辑 LifeGrid 规则）
      this._curAlpha = null;   // 当前显示亮度（0..1），代数间插值
      this._targetAlpha = null; // 本代目标亮度
      this._ghost = null;      // 余晖当前亮度（0..ghostAlpha）
      this._ghostNext = null;  // 本代余晖目标亮度
      this._still = null;      // 静止/周期不变代数计数
      this._prevLocalSig = null; // 上一代 3x3 局部特征签名
      this._prev2LocalSig = null; // 上两代 3x3 局部签名（识别周期2振荡卡死）
      this._fading = null;     // 正在老化淡出的进度（0 表示未在退场，>0 表示剩余淡出步数）
      this._fadeTickTimer = null;
      this._lastStepAt = 0;

      this._onVisibility = this._onVisibility.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);
      this._onMotionChange = this._onMotionChange.bind(this);

      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", this._onVisibility);
      }
      if (mq && mq.addEventListener) mq.addEventListener("change", this._onMotionChange);

      if (typeof ResizeObserver !== "undefined" && canvas) {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(canvas);
      } else if (typeof window !== "undefined") {
        this._onWinResize = () => this.resize();
        window.addEventListener("resize", this._onWinResize);
      }

      if (this.interactive && canvas) {
        canvas.style.pointerEvents = "auto";
        canvas.style.touchAction = "none";
        canvas.addEventListener("pointerdown", this._onPointerDown);
        canvas.addEventListener("pointermove", this._onPointerMove);
        window.addEventListener("pointerup", this._onPointerUp);
        window.addEventListener("pointercancel", this._onPointerUp);
      }

      this.resize();
    }

    get runningActive() {
      return this.running && this.active && !this.destroyed && !this.reducedMotion;
    }

    resize() {
      if (!this.canvas || !this.ctx || this.destroyed) return;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.round(rect.width || this.canvas.clientWidth || 0);
      const h = Math.round(rect.height || this.canvas.clientHeight || 0);
      if (w < 8 || h < 8) return;
      const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this._dpr = dpr;
      this._cssW = w;
      this._cssH = h;

      const cols = Math.max(1, Math.floor(w / this.cellSize));
      const rows = Math.max(1, Math.floor(h / this.cellSize));
      const isNew = !this.grid || this.grid.cols !== cols || this.grid.rows !== rows;
      if (!this.grid) {
        this.grid = new LifeGrid(cols, rows);
        this._initLayerBuffers(cols * rows);
        this._applyMasks(w, h);
        this._seedInitial();
        this._afterStructuralChange();
        this.draw();
      } else if (isNew) {
        this.grid.resize(cols, rows);
        this._initLayerBuffers(cols * rows);
        this._applyMasks(w, h);
        this._afterStructuralChange();
        this.draw();
      } else {
        this._applyMasks(w, h);
        this.draw();
      }
    }

    _applyMasks(w, h) {
      if (!this.grid) return;
      const mask = this.grid.mask;
      mask.fill(0);
      if (!this.avoidRects) return;
      let rects = [];
      try {
        rects = this.avoidRects() || [];
      } catch {
        rects = [];
      }
      const cr = this.canvas.getBoundingClientRect();
      const cs = this.cellSize;
      for (const r of rects) {
        if (!r) continue;
        // avoidRects 返回 viewport 坐标；canvas 为 fixed 铺满时 cr.left/top ≈ 0
        const left = Math.floor((r.left - cr.left) / cs);
        const right = Math.ceil((r.right - cr.left) / cs);
        const top = Math.floor((r.top - cr.top) / cs);
        const bottom = Math.ceil((r.bottom - cr.top) / cs);
        for (let y = Math.max(0, top); y < Math.min(this.grid.rows, bottom); y++) {
          for (let x = Math.max(0, left); x < Math.min(this.grid.cols, right); x++) {
            const i = y * this.grid.cols + x;
            mask[i] = 1;
            this.grid.cells[i] = 0;
            if (this._targetAlpha) this._targetAlpha[i] = 0;
            if (this._curAlpha) this._curAlpha[i] = 0;
            if (this._ghost) this._ghost[i] = 0;
          }
        }
      }
    }

    _randomSpawnPoint(pw, ph) {
      const g = this.grid;
      for (let tries = 0; tries < 30; tries++) {
        const x = 1 + Math.floor(Math.random() * Math.max(1, g.cols - pw - 2));
        const y = 1 + Math.floor(Math.random() * Math.max(1, g.rows - ph - 2));
        let blocked = false;
        for (let yy = y - 1; yy < y + ph + 1 && !blocked; yy++) {
          for (let xx = x - 1; xx < x + pw + 1; xx++) {
            const idx = yy * g.cols + xx;
            if (g.mask[idx] || g.cells[idx]) { blocked = true; break; }
          }
        }
        if (!blocked) return { x, y };
      }
      return null;
    }

    _initLayerBuffers(n) {
      this._curAlpha = new Float32Array(n);
      this._targetAlpha = new Float32Array(n);
      this._ghost = new Float32Array(n);
      this._ghostNext = new Float32Array(n);
      this._still = new Uint16Array(n);
      this._prevLocalSig = new Uint32Array(n);
      this._prev2LocalSig = new Uint32Array(n);
      this._fading = new Uint8Array(n);
      this._lastStepAt = performance.now();
    }

    _afterStructuralChange() {
      const g = this.grid;
      if (!g || !this._curAlpha) return;
      for (let y = 0; y < g.rows; y++) {
        for (let x = 0; x < g.cols; x++) {
          const i = y * g.cols + x;
          this._curAlpha[i] = g.cells[i] ? 1 : 0;
          this._targetAlpha[i] = g.cells[i] ? 1 : 0;
          this._ghost[i] = 0;
          this._ghostNext[i] = 0;
          this._fading[i] = 0;
          this._still[i] = 0;
          this._prevLocalSig[i] = this._localSignature(x, y);
          this._prev2LocalSig[i] = 0; // 0 不会与合法签名冲突，首代仍重新计数
        }
      }
    }

    /** 3x3 局部细胞+颜色签名：用于识别静物块（逐代不变）与短周期振荡卡死 */
    _localSignature(x, y) {
      const g = this.grid;
      let h = 2166136261 >>> 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= g.rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= g.cols) continue;
          const i = yy * g.cols + xx;
          const v = g.cells[i] ? ((g.colors[i] & 3) + 2) : 1;
          h = Math.imul(h ^ (v + (dx + 1) * 3 + (dy + 1) * 11), 16777619) >>> 0;
        }
      }
      return h >>> 0;
    }

    _seedInitial() {
      const g = this.grid;
      if (!g) return;
      const area = g.cols * g.rows;
      const count = Math.max(5, Math.min(22, Math.floor(area / 520)));
      const richKeys = ["piHeptomino", "rPentomino", "acorn", "glider", "lwss"];
      for (let i = 0; i < count; i++) {
        const key = richKeys[i % richKeys.length];
        const rows = PATTERNS[key];
        const pt = this._randomSpawnPoint(rows[0].length, rows.length);
        if (pt) {
          g.stamp(key, pt.x, pt.y, 0, [i % 4, (i + 1) % 4, (i + 2) % 4, (i + 3) % 4]);
          // 新播的种子从低亮度柔和淡入
          for (let yy = pt.y; yy < pt.y + rows.length; yy++) {
            for (let xx = pt.x; xx < pt.x + rows[0].length; xx++) {
              if (g.inBounds(xx, yy) && g.cells[yy * g.cols + xx] && this._curAlpha) {
                this._curAlpha[yy * g.cols + xx] = 0.2;
                this._targetAlpha[yy * g.cols + xx] = 1;
              }
            }
          }
        }
      }
      for (let x = 0; x < g.cols; x++) {
        for (let y = 0; y < g.rows; y++) {
          const i = y * g.cols + x;
          this._prevLocalSig[i] = this._localSignature(x, y);
        }
      }
      this._startFadeLoop();
    }

    /** 在生命游戏每代之间做平滑插值：柔化半消失与淡出过程 */
    _startFadeLoop() {
      if (!this.smoothFades || this.destroyed || this._fadeTickTimer) return;
      const stepLoop = () => {
        if (this.destroyed) { this._fadeTickTimer = null; return; }
        this._fadeTickTimer = setTimeout(stepLoop, 32);
        if (!this.grid || !this._curAlpha) return;
        if (!this.running || !this.active || this.reducedMotion || (typeof document !== "undefined" && document.hidden)) return;
        // 计算本代经过的时间比例，逐帧向目标逼近
        const elapsed = Math.max(16, Math.min(this.speedMs, performance.now() - this._lastStepAt));
        const frac = Math.min(1, elapsed / Math.max(60, this.speedMs * 0.85));
        const n = this.grid.cells.length;
        let moving = false;
        for (let i = 0; i < n; i++) {
          const ta = this._targetAlpha[i];
          const ca = this._curAlpha[i];
          if (Math.abs(ta - ca) > 0.004) {
            this._curAlpha[i] = ca + (ta - ca) * 0.24;
            moving = true;
          } else if (ca !== ta) {
            this._curAlpha[i] = ta;
          }
          const tg = this._ghostNext[i];
          const cg = this._ghost[i];
          if (Math.abs(tg - cg) > 0.004) {
            this._ghost[i] = cg + (tg - cg) * 0.24;
            moving = true;
          } else if (cg !== tg) {
            this._ghost[i] = tg;
          }
        }
        void frac;
        if (moving || this._hasVisibleCells()) this.draw();
      };
      this._fadeTickTimer = setTimeout(stepLoop, 32);
    }

    _hasVisibleCells() {
      return !!(this.grid && this.grid.population > 0) || !!(this._ghost && this._ghost.some((v) => v > 0.01));
    }

    draw() {
      const ctx = this.ctx, g = this.grid;
      if (!ctx || !g || !this._cssW) return;
      ctx.setTransform(this._dpr || 1, 0, 0, this._dpr || 1, 0, 0);
      ctx.clearRect(0, 0, this._cssW, this._cssH);
      const prevAlpha = ctx.globalAlpha;
      const cs = this.cellSize;
      const drawSize = Math.max(2, cs - this.gap);
      const pal = this.colors;
      const hasLayer = !!this._curAlpha;

      // 1. 先画“半消失余晖”层（已死亡但未完全消散的细胞，半透明显示）
      if (this._ghost) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = pal[c] || PALETTE[c];
          for (let y = 0; y < g.rows; y++) {
            const rowOff = y * g.cols;
            for (let x = 0; x < g.cols; x++) {
              const i = rowOff + x;
              const ga = this._ghost[i];
              if (ga > 0.012 && !g.cells[i] && (g.colors[i] & 3) === c) {
                ctx.globalAlpha = Math.min(1, ga * this.alpha);
                ctx.fillRect(x * cs + Math.floor(this.gap / 2), y * cs + Math.floor(this.gap / 2), drawSize, drawSize);
              }
            }
          }
        }
      }

      // 2. 再画活体层（新生物柔和淡入、静态老化团块逐渐淡出）
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = pal[c] || PALETTE[c];
        for (let y = 0; y < g.rows; y++) {
          const rowOff = y * g.cols;
          for (let x = 0; x < g.cols; x++) {
            const i = rowOff + x;
            if (!g.cells[i] || (g.colors[i] & 3) !== c) continue;
            const a = hasLayer ? this._curAlpha[i] : 1;
            if (a > 0.012) {
              ctx.globalAlpha = Math.min(1, a * this.alpha);
              ctx.fillRect(x * cs + Math.floor(this.gap / 2), y * cs + Math.floor(this.gap / 2), drawSize, drawSize);
            }
          }
        }
      }
      ctx.globalAlpha = prevAlpha;
    }

    _loopStep() {
      this._timer = null;
      if (!this.runningActive || this.reducedMotion) return;
      if (this.pauseWhenHidden && typeof document !== "undefined" && document.hidden) {
        this._schedule();
        return;
      }
      this.step(1, true); // 必须重绘！此前误传 false 导致模型在演化但画面静止
      this._schedule();
    }

    _schedule() {
      if (!this.runningActive) return;
      this._timer = setTimeout(() => this._loopStep(), this.speedMs);
    }

    _maintainPopulation() {
      this._spawnCounter++;
      const g = this.grid;
      if (!g) return;
      const pop = g.population;
      const targetMin = Math.max(10, Math.floor(g.cols * g.rows * 0.004));
      if (pop < targetMin || this._spawnCounter % 20 === 0) {
        const key = SAFE_SPAWN_KEYS[Math.floor(Math.random() * SAFE_SPAWN_KEYS.length)];
        const rows = PATTERNS[key];
        const pt = this._randomSpawnPoint(rows[0].length, rows.length);
        if (pt) {
          g.stamp(key, pt.x, pt.y, 0, [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)]);
          // 新种子从淡亮度柔和浮现
          for (let yy = pt.y; yy < pt.y + rows.length; yy++) {
            for (let xx = pt.x; xx < pt.x + rows[0].length; xx++) {
              if (g.inBounds(xx, yy) && g.cells[yy * g.cols + xx] && this._curAlpha) {
                this._curAlpha[yy * g.cols + xx] = 0.2;
                this._targetAlpha[yy * g.cols + xx] = 1;
                this._still[yy * g.cols + xx] = 0;
                this._fading[yy * g.cols + xx] = 0;
              }
            }
          }
        }
      }
    }

    start() {
      if (this.destroyed) return;
      this.running = true;
      this._schedule();
      if (this.reducedMotion && !this._staticDrawn) {
        this.draw();
        this._staticDrawn = true;
      }
      return this;
    }

    pause() {
      this.running = false;
      if (this._timer) {
        clearTimeout(this._timer);
        this._timer = null;
      }
    }

    resume() {
      this.active = true;
      this.start();
    }

    setActive(active) {
      this.active = !!active;
      if (!this.active) {
        if (this._timer) {
          clearTimeout(this._timer);
          this._timer = null;
        }
      } else if (this.running) {
        this._schedule();
      }
      return this.active;
    }

    toggle() {
      if (this.running) this.pause();
      else this.start();
      return this.running;
    }

    step(n = 1, redraw = true) {
      if (!this.grid) return this.getStats();
      for (let k = 0; k < n; k++) this._stepOneGeneration();
      this._maintainPopulation();
      if (!this.smoothFades && this._curAlpha) {
        // 非平滑模式下直接按代步进亮度，不依赖插值计时器
        for (let i = 0; i < this._curAlpha.length; i++) {
          this._curAlpha[i] = this._targetAlpha[i];
          this._ghost[i] = this._ghostNext[i];
        }
      }
      this._startFadeLoop();
      this._lastStepAt = performance.now();
      if (redraw) this.draw();
      if (this.onStats) this.onStats(this.getStats());
      return this.getStats();
    }

    /** 推进一代并维护：死亡余晖、新生淡入、静态/周期振荡老化淡出退场 */
    _stepOneGeneration() {
      const g = this.grid;
      if (!g) return;
      // LifeGrid.step 内部采用双缓冲交换，before 数组引用保留上一代状态（零分配）
      const before = g.cells;
      g.step();
      const cells = g.cells;

      if (!this._curAlpha) this._initLayerBuffers(cells.length);
      const curA = this._curAlpha, tarA = this._targetAlpha;
      const ghost = this._ghost, gNext = this._ghostNext;
      const still = this._still, prevSig = this._prevLocalSig, prev2 = this._prev2LocalSig;
      const fading = this._fading;

      // 先计算新一代的局部签名缓存到临时数组，同时推进余晖亮度衰减
      if (!this._sigBuf || this._sigBuf.length !== cells.length) this._sigBuf = new Uint32Array(cells.length);
      const sig = this._sigBuf;

      for (let y = 0; y < g.rows; y++) {
        for (let x = 0; x < g.cols; x++) {
          const i = y * g.cols + x;
          sig[i] = this._localSignature(x, y);

          if (g.mask[i]) {
            tarA[i] = 0; curA[i] = 0; gNext[i] = 0; ghost[i] = 0; fading[i] = 0; still[i] = 0;
            continue;
          }

          // 半消失余晖：每代按 ghostDecay 衰减；新死亡的细胞把余晖设为 ghostAlpha 并清零实体亮度
          if (!cells[i]) {
            let gTarget = gNext[i] * this.ghostDecay;
            if (before[i]) {
              // 自然死亡：立刻进入配置的半消失状态（ghostAlpha 半透明），随后逐代消散
              const startLum = this.ghostAlpha;
              gTarget = startLum;
              ghost[i] = startLum;
              tarA[i] = 0;
              curA[i] = 0;
            } else {
              // 余晖代数间直接按衰减率下降（由帧循环负责视觉平滑插值）
              gTarget = gNext[i] * this.ghostDecay;
              tarA[i] = 0;
            }
            gNext[i] = gTarget;
            if (gTarget < 0.008) { gNext[i] = 0; ghost[i] = 0; }
            fading[i] = 0;
            still[i] = 0;
            continue;
          }

          // 活体细胞：若正在从余晖中“复活”，清掉余晖并柔和接续亮度
          if (!before[i]) {
            if (ghost[i] > 0.02) {
              curA[i] = Math.max(0.3, ghost[i]);
              ghost[i] = 0;
            } else {
              curA[i] = Math.min(curA[i] || 0.18, 0.2);
              if (curA[i] <= 0.01) curA[i] = 0.18;
            }
            gNext[i] = 0; ghost[i] = 0;
            fading[i] = 0;
          }

          // 静止/周期振荡识别：本代局部签名与上一代或上上一代一致则累计 still 计数
          if (sig[i] === prevSig[i] || sig[i] === prev2[i]) {
            if (still[i] < 65535) still[i]++;
          } else {
            still[i] = 0;
          }

          if (fading[i] > 0) {
            // 老化退场进行中：继续降低目标亮度；归零后撤下实体，转为半消失余晖
            fading[i]--;
            const ratio = fading[i] / Math.max(1, this.fadeGenerations);
            tarA[i] = ratio;
            if (fading[i] === 0) {
              g.cells[i] = 0; // 逻辑网格中正式退场腾出空间
              ghost[i] = curA[i];
              gNext[i] = this.ghostAlpha * 0.6;
              tarA[i] = 0;
              curA[i] = 0;
              still[i] = 0;
            }
          } else {
            tarA[i] = 1;
            if (still[i] >= this.stillGenerations) {
              // 静态图案长时间未变化：进入柔和淡出退场阶段
              fading[i] = this.fadeGenerations;
            }
          }
        }
      }

      // 轮转局部签名历史
      prev2.set(prevSig);
      prevSig.set(sig);
    }

    reseed() {
      if (!this.grid) return;
      this.grid.clear();
      const n = this.grid.cells.length;
      if (this._curAlpha) {
        this._curAlpha.fill(0);
        this._targetAlpha.fill(0);
        this._ghost.fill(0);
        this._ghostNext.fill(0);
        this._still.fill(0);
        this._fading.fill(0);
      }
      this._applyMasks(this._cssW, this._cssH);
      this._seedInitial();
      void n;
      this.draw();
      if (this.onStats) this.onStats(this.getStats());
    }

    clear() {
      if (!this.grid) return;
      this.grid.clear();
      if (this._curAlpha) {
        this._curAlpha.fill(0);
        this._targetAlpha.fill(0);
        this._ghost.fill(0);
        this._ghostNext.fill(0);
        this._fading.fill(0);
      }
      this.draw();
    }

    setDrawColor(index) {
      this.drawColor = ((Number(index) || 0) % 4 + 4) % 4;
    }

    getStats() {
      return this.grid ? this.grid.stats() : { generation: 0, population: 0, cols: 0, rows: 0 };
    }

    _paintAtEvent(e) {
      if (!this.grid || !this.canvas) return;
      const cr = this.canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - cr.left) / this.cellSize);
      const y = Math.floor((e.clientY - cr.top) / this.cellSize);
      for (const [dx, dy, col] of [[0, 0, this.drawColor], [1, 0, this.drawColor], [0, 1, (this.drawColor + 1) % 4]]) {
        if (this.grid.set(x + dx, y + dy, 1, col) && this._curAlpha) {
          const idx = this.grid.index(x + dx, y + dy);
          this._curAlpha[idx] = 1;
          this._targetAlpha[idx] = 1;
          this._ghost[idx] = 0;
        }
      }
      this.draw();
      if (this.onStats) this.onStats(this.getStats());
    }

    _onPointerDown(e) {
      if (e.button !== 0) return;
      this._drawing = true;
      this._paintAtEvent(e);
    }

    _onPointerMove(e) {
      if (this._drawing) this._paintAtEvent(e);
    }

    _onPointerUp() {
      this._drawing = false;
    }

    _onVisibility() {
      if (!this.pauseWhenHidden) return;
      if (typeof document !== "undefined" && document.hidden) {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      } else if (this.runningActive) {
        this._schedule();
      }
    }

    _onMotionChange(e) {
      this.reducedMotion = !!e.matches;
      if (this.reducedMotion) {
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this.draw();
      } else if (this.running) {
        this._schedule();
      }
    }

    destroy() {
      this.destroyed = true;
      this.pause();
      if (this._fadeTickTimer) {
        clearTimeout(this._fadeTickTimer);
        this._fadeTickTimer = null;
      }
      if (this._ro) this._ro.disconnect();
      if (this._onWinResize && typeof window !== "undefined") window.removeEventListener("resize", this._onWinResize);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this._onVisibility);
      if (this.motionQuery && this.motionQuery.removeEventListener) this.motionQuery.removeEventListener("change", this._onMotionChange);
      if (this.canvas && this.interactive) {
        this.canvas.removeEventListener("pointerdown", this._onPointerDown);
        this.canvas.removeEventListener("pointermove", this._onPointerMove);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pointerup", this._onPointerUp);
        window.removeEventListener("pointercancel", this._onPointerUp);
      }
    }
  }

  function createField(canvas, options) {
    return new LifeField(canvas, options);
  }

  const api = { PALETTE, PATTERNS, LifeGrid, LifeField, createField, formatPattern };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.PiLife = api;
})(typeof window !== "undefined" ? window : globalThis);
