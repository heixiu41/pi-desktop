/* ============================================================
 * Pi Desktop — 像素图形库（参考 pi.dev 官方像素标识与 8×8 像素艺术风格）
 * 颜色来自 CSS 变量 --px-cerulian / --px-coral / --px-cream / --px-calamine / --px-ink / --px-muted
 * 纯内联 SVG + shape-rendering="crispEdges"，符合本地 CSP，不依赖任何图片请求。
 * ============================================================ */
(function () {
  "use strict";

  // 官方像素 π Logo（560×560 网格，官方三段路径与配色顺序）
  function logoOfficial(size = 24, extraClass = "") {
    const cls = ("pixel-logo " + extraClass).trim();
    return (
      `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 560 560" shape-rendering="crispEdges" role="img" aria-label="π" focusable="false">` +
      `<path class="px-logo-top" d="M420 0V280H280V140H0V0H420Z" style="fill:var(--px-coral)"/>` +
      `<path class="px-logo-left" d="M140 560H0V140H140V280H280V420H140V560Z" style="fill:var(--px-cerulian)"/>` +
      `<path class="px-logo-corner" d="M560 560H420V280H560V560Z" style="fill:var(--px-cream)"/>` +
      `</svg>`
    );
  }

  // 官方 4 个像素图标的精确 rect 规格（来自 pi.dev 页面内联 SVG）
  // 每个元素 [x, y, w, colorVar]
  const ART_RECTS = {
    // 环（Minimal / 内核）
    minimal: {
      w: 8, h: 8,
      rects: [
        [2,0,2,"c"],[4,0,2,"r"],[1,1,1,"c"],[6,1,1,"r"],[0,2,1,"c"],[7,2,1,"r"],
        [0,3,1,"c"],[7,3,1,"r"],[0,4,1,"y"],[7,4,1,"b"],[0,5,1,"y"],[7,5,1,"b"],
        [1,6,1,"y"],[6,6,1,"b"],[2,7,2,"y"],[4,7,2,"b"],
      ],
    },
    // 像素积木（Extensions / 节点扩展）
    extensions: {
      w: 16, h: 8,
      rects: [
        [4,2,4,"c"],[4,3,4,"c"],[2,4,4,"y"],[6,4,4,"k"],
        [2,5,4,"y"],[6,5,4,"k"],[0,6,4,"k"],[4,6,4,"r"],[8,6,4,"c"],
        [0,7,4,"k"],[4,7,4,"r"],[8,7,4,"c"],
      ],
    },
    // 节点连接（Models / 节点网络）
    models: {
      w: 16, h: 8,
      rects: [
        [0,0,2,"c"],[14,0,2,"r"],[0,1,2,"c"],[2,1,3,"g"],[11,1,3,"g"],[14,1,2,"r"],
        [4,2,1,"g"],[6,2,4,"k"],[11,2,1,"g"],[6,3,4,"k"],[6,4,4,"k"],
        [4,5,1,"g"],[6,5,4,"k"],[11,5,1,"g"],[0,6,2,"b"],[2,6,3,"g"],
        [11,6,3,"g"],[14,6,2,"y"],[0,7,2,"b"],[14,7,2,"y"],
      ],
    },
    // 像素心（Open / 开放）
    open: {
      w: 9, h: 8,
      rects: [
        [1,0,3,"r"],[5,0,3,"r"],[0,1,9,"r"],[0,2,9,"r"],[0,3,9,"r"],
        [1,4,7,"r"],[2,5,5,"r"],[3,6,3,"r"],[4,7,1,"r"],
      ],
    },
    // 额外像素图标：滑翔机（康威生命游戏经典图案）
    glider: {
      w: 8, h: 8,
      rects: [
        [2,1,1,"c"],[3,2,1,"r"],[1,3,1,"c"],[2,3,1,"y"],[3,3,1,"c"],
      ],
    },
  };

  const COLOR_MAP = {
    c: "var(--px-cerulian)",
    r: "var(--px-coral)",
    y: "var(--px-cream)",
    b: "var(--px-calamine)",
    k: "var(--px-ink)",
    g: "var(--px-muted)",
  };

  function art(name, cellPx = 8, extraClass = "") {
    const spec = ART_RECTS[name] || ART_RECTS.minimal;
    const vw = spec.w, vh = spec.h;
    const w = vw * cellPx, h = vh * cellPx;
    const cls = ("pixel-art " + extraClass).trim();
    const rects = spec.rects
      .map(([x, y, rw, col], i) =>
        `<rect x="${x}" y="${y}" width="${rw}" height="1" style="fill:${COLOR_MAP[col]};--pi:${i}" class="px-cell"/>`
      )
      .join("");
    return `<svg class="${cls}" width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${rects}</svg>`;
  }

  // 把静态容器填充为像素图形
  function inject(root) {
    (root || document).querySelectorAll("[data-pixel]").forEach((el) => {
      if (el.children.length) return;
      const kind = el.dataset.pixel;
      const size = Number(el.dataset.pixelSize) || (kind === "logo" ? 24 : 7);
      el.innerHTML = kind === "logo" ? logoOfficial(size) : art(kind, size);
    });
  }

  window.PiPixel = { logo: logoOfficial, art, inject, ART_RECTS };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => inject());
  } else {
    inject();
  }
})();
