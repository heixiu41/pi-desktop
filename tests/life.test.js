import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

// 项目 type:module，life.js 采用 UMD 经典脚本；在隔离上下文以 CommonJS 形式加载纯逻辑
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(__dirname, "..", "renderer", "life.js"), "utf8");
const sandbox = { module: { exports: {} }, Math, Uint8Array, Uint16Array, Float32Array, Uint32Array, performance, setTimeout, clearTimeout, console };
vm.runInNewContext(code, sandbox);
const { PALETTE, PATTERNS, LifeGrid, LifeField } = sandbox.module.exports;

function mockCanvas(w = 300, h = 300) {
  return {
    width: w, height: h, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    getContext: () => ({
      globalAlpha: 1, fillStyle: "",
      setTransform() {}, clearRect() {}, fillRect() {},
    }),
  };
}

test("生命游戏：图案定义合法、滑翔机 4 代平移 (1,1)", () => {
  assert.equal(PALETTE.length, 4);
  for (const [name, rows] of Object.entries(PATTERNS)) {
    const w = rows[0].length;
    assert.ok(rows.every((r) => r.length === w), `${name} 每行等宽`);
  }

  const g = new LifeGrid(20, 20);
  assert.equal(g.stamp("glider", 4, 4, 0), true);
  assert.equal(g.generation, 0);
  assert.equal(g.population, 5);
  for (let i = 0; i < 4; i++) g.step();
  assert.equal(g.generation, 4);
  assert.equal(g.population, 5);
  // 期望在 (5,5) 处出现相同的滑翔机
  const shifted = new LifeGrid(20, 20);
  shifted.stamp("glider", 5, 5, 0);
  for (let i = 0; i < g.cells.length; i++) {
    assert.equal(g.cells[i], shifted.cells[i], `glider 第 4 代第 ${i} 格应一致`);
  }
});

test("生命游戏：静物稳定、振荡器周期 2、经典活细胞种子演化", () => {
  const block = new LifeGrid(6, 6);
  block.stamp("block", 1, 1);
  block.step();
  assert.equal(block.population, 4);
  assert.equal(block.get(1, 1), 1);

  const blinker = new LifeGrid(6, 6);
  blinker.stamp("blinker", 1, 2);
  assert.equal(blinker.population, 3);
  blinker.step();
  assert.equal(blinker.population, 3);
  assert.equal(blinker.get(2, 1), 1);
  assert.equal(blinker.get(2, 2), 1);
  assert.equal(blinker.get(2, 3), 1);
  blinker.step();
  assert.equal(blinker.get(1, 2), 1);

  for (const name of ["rPentomino", "piHeptomino", "acorn"]) {
    const g = new LifeGrid(60, 60);
    g.stamp(name, 10, 10);
    const initialPop = g.population;
    for (let i = 0; i < 12; i++) g.step();
    assert.equal(g.generation, 12);
    assert.ok(g.population > 0, `${name} 12 代后仍有存活细胞（初始 ${initialPop}）`);
  }
});

test("生命游戏：wrap 环面边界与有界边界差异", () => {
  const bounded = new LifeGrid(6, 6, { wrap: false });
  const torus = new LifeGrid(6, 6, { wrap: true });
  // 横跨左右边界横向排布 3 个活细胞：有界时左边缘无法组成邻居，环面可振荡
  for (const [x, y] of [[5, 3], [0, 3], [1, 3]]) {
    bounded.set(x, y, 1);
    torus.set(x, y, 1);
  }
  bounded.step();
  torus.step();
  // 有界：横跨接缝处不连通，左端 (0,3) 孤立于 (1,3) 则两处都只有 1-2 邻居
  assert.equal(bounded.get(0, 3), 0, "有界模式下左边缘的 (0,3) 邻居不足");
  // 环面：三格连成一圈上的横排三细胞（5,0,1），blinker 旋转为竖排 (0,2),(0,3),(0,4)
  assert.equal(torus.get(0, 2), 1);
  assert.equal(torus.get(0, 3), 1);
  assert.equal(torus.get(0, 4), 1);
});

test("生命游戏：避让死区（文字/控件区）不允许存活", () => {
  const g = new LifeGrid(10, 10);
  g.mask.fill(0);
  // 把中间 4×4 设为禁放区
  for (let y = 3; y <= 6; y++) {
    for (let x = 3; x <= 6; x++) g.mask[y * 10 + x] = 1;
  }
  assert.equal(g.set(4, 4, 1, 0), false, "禁放区内 set 返回 false");
  g.stamp("rPentomino", 2, 2, 0);
  for (let i = 0; i < 20; i++) {
    g.step();
    for (let y = 3; y <= 6; y++) {
      for (let x = 3; x <= 6; x++) assert.equal(g.get(x, y), 0);
    }
  }
});

test("生命游戏：resize 保留重叠区域、颜色继承合法、randomize 与 stats", () => {
  const g = new LifeGrid(10, 10);
  g.set(2, 2, 1, 3);
  g.resize(20, 20);
  assert.equal(g.cols, 20);
  assert.equal(g.get(2, 2), 1);
  assert.equal(g.colors[g.index(2, 2)], 3);
  g.resize(1, 1);
  assert.equal(g.cols, 1);
  assert.equal(g.population, 0);

  const r = new LifeGrid(40, 40);
  const pop = r.randomize(0.5, 4);
  assert.ok(pop > 400 && pop < 1200, `密度 0.5 的布点数合理: ${pop}`);
  r.step();
  for (const c of r.colors) assert.ok(c >= 0 && c <= 3);
  const st = r.stats();
  assert.equal(st.generation, 1);
  assert.equal(st.cols, 40);
});

test("生命游戏生命周期：死亡细胞进入半消失余晖并逐代衰减，原地复活清除余晖", () => {
  const field = new LifeField(mockCanvas(400, 400), {
    cellSize: 8, reducedMotion: true, smoothFades: false, pauseWhenHidden: false,
    ghostAlpha: 0.45, ghostDecay: 0.52,
  });
  field._maintainPopulation = () => {}; // 关闭随机补种，确保测试坐标不被新种子占据

  // 场景 1：单个孤立细胞死亡 → 产生约 45% 余晖 → 逐代衰减直至归零
  field.grid.clear();
  field._curAlpha.fill(0); field._targetAlpha.fill(0); field._ghost.fill(0); field._ghostNext.fill(0);
  field.grid.set(10, 10, 1, 0);
  field._curAlpha[field.grid.index(10, 10)] = 1;
  field.step(1, false);

  const idx = field.grid.index(10, 10);
  assert.equal(field.grid.get(10, 10), 0, "孤立细胞第 1 代后已死亡");
  assert.ok(Math.abs(field._ghost[idx] - 0.45) < 1e-4, `死亡后进入 45% 半消失余晖: ${field._ghost[idx]}`);

  const alphas = [field._ghostNext[idx]];
  for (let i = 0; i < 4; i++) { field.step(1, false); alphas.push(field._ghostNext[idx]); }
  for (let i = 1; i < alphas.length; i++) assert.ok(alphas[i] < alphas[i - 1] - 1e-4, "余晖逐代单调减弱");
  for (let i = 0; i < 5; i++) field.step(1, false);
  assert.equal(field._ghost[idx], 0, "余晖最终完全消散");

  // 场景 2：复活分支。用 blinker（横排 3 格）：两端格在第 1 代死亡产生余晖，
  // 但在第 2 代又能由新邻居重生吗？blinker 第 2 代两端是空格，不会复活；
  // 直接验证生命周期代码中「细胞存活时 ghost 必为 0」的不变量：
  field._ghost[idx] = 0.3; field._ghostNext[idx] = 0.3; // 预置残余余晖
  // 放一个 2x2 block 覆盖到 idx 所在格使下代存活：10,10 周围凑 3 邻居让它第 1 代诞生
  field.grid.clear();
  field._ghost.fill(0); field._ghostNext.fill(0);
  field.grid.set(9, 10, 1); field.grid.set(11, 10, 1); field.grid.set(10, 11, 1); // (10,10) 邻居数=3 必生
  field._ghost[idx] = 0.3; field._ghostNext[idx] = 0.3; // (10,10) 上一代为死且有旧余晖
  field.step(1, false);
  assert.equal(field.grid.get(10, 10), 1, "(10,10) 第 1 代成功诞生");
  assert.equal(field._ghost[idx], 0, "存活/复活细胞立即清除余晖");
  field.destroy();
});

test("生命游戏生命周期：静态图案长时间卡死后柔和淡出退场（不瞬间硬切）", () => {
  const field = new LifeField(mockCanvas(400, 400), {
    cellSize: 8, reducedMotion: true, smoothFades: false, pauseWhenHidden: false,
    stillGenerations: 8, fadeGenerations: 6,
  });
  field.grid.clear();
  field.grid.stamp("block", 15, 15); // 2x2 静物块永远不会自己死
  field._afterStructuralChange();
  field.grid.clear();
  field.grid.stamp("block", 15, 15);
  field._afterStructuralChange();

  // 前 7 代仍稳定存活、亮度满格
  field.step(7, false);
  const p00 = field.grid.index(15, 15);
  assert.equal(field.grid.get(15, 15), 1);
  assert.equal(field._targetAlpha[p00], 1);
  assert.equal(field._fading[p00], 0, "阈值前尚未进入退场");

  // 第 8 代后进入退场流程，亮度分阶段逐步下降
  field.step(1, false);
  assert.ok(field._fading[p00] > 0, "达到静态阈值后进入淡出退场");
  const targets = [];
  for (let i = 0; i < 5; i++) {
    targets.push(field._targetAlpha[p00]);
    field.step(1, false);
  }
  // 最后一次 fade 步把 target 设为 0 并转为余晖，检查整体呈递减趋势且中间确实经历了半透明阶段
  const midAlphas = [...targets, field._curAlpha[p00], field._ghost[p00]].filter((v) => v > 0.01 && v < 0.99);
  assert.ok(midAlphas.length >= 2, `退场过程中出现多个半透明中间态: ${targets.map(t => t.toFixed(2)).join(",")}`);

  // 完整退场结束后，静态块本体从逻辑网格移除（腾出空间）
  field.step(4, false);
  assert.equal(field.grid.get(15, 15), 0, "静态老化块最终从逻辑网格淡出移除");
  field.destroy();
});

test("生命游戏生命周期：动态滑翔机不会被误判为静态而淡出", () => {
  const field = new LifeField(mockCanvas(500, 500), {
    cellSize: 8, reducedMotion: true, smoothFades: false, pauseWhenHidden: false,
    stillGenerations: 6, fadeGenerations: 5,
  });
  field.grid.clear();
  field.grid.stamp("glider", 10, 10);
  field._afterStructuralChange();
  field.step(16, false); // 超过静态阈值 16 代
  // 滑翔机 16 步后应移动到 (10+4, 10+4) 附近存活，而不是全部老化消失
  let nearPop = 0;
  for (let y = 12; y <= 18; y++) for (let x = 12; x <= 18; x++) nearPop += field.grid.get(x, y);
  assert.equal(nearPop, 5, "滑翔机持续移动不被静态判定淘汰");
  field.destroy();
});
