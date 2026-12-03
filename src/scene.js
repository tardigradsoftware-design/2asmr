// src/scene.js
// Single source of truth for the "Pixel Fruit" video.
// The same module draws the browser preview and the final Node render.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 20;

export const BOARD = { x: 104, y: 350, size: 512 };
export const FONT_FAMILY = 'FruitTitle';
export const TITLE = ['CAN YOU GUESS', 'THE FRUIT?'];

const STAGES = 6; // 1x1 -> 64x64
const HORIZON = 300;
const KNIFE = { blade: 520, handle: 230, half: 9 };

// grid-line look per stage: [width px, alpha]
const LINE_STYLE = [null, [6, 0.92], [5, 0.9], [4, 0.85], [3, 0.75], [2, 0.6], [1, 0.55]];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, u) => a + (b - a) * u;
const easeInOutCubic = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOutCubic = (u) => 1 - Math.pow(1 - u, 3);
const easeInCubic = (u) => u * u * u;
const easeInOutSine = (u) => -(Math.cos(Math.PI * u) - 1) / 2;
const easeOutBack = (u) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
};

/** Build the cut schedule: every cut, when it moves, when its blade travels. */
export function buildTimeline() {
  const cuts = [];
  for (let s = 1; s <= STAGES; s++) {
    const n = 1 << s;
    for (let k = 0; k < n / 2; k++) {
      cuts.push({ stage: s, orient: 'V', k: 2 * k + 1, pos: ((2 * k + 1) / n) * BOARD.size });
    }
    for (let k = 0; k < n / 2; k++) {
      cuts.push({ stage: s, orient: 'H', k: 2 * k + 1, pos: ((2 * k + 1) / n) * BOARD.size });
    }
  }

  // Slow deliberate cuts first, then a rapid ASMR-like acceleration.
  const n = cuts.length;
  const INTRO = 0.95;
  const OUTRO = 1.9;
  const TARGET = DURATION - INTRO - OUTRO;
  const DMIN = 0.062;
  const weight = cuts.map((_, i) => Math.pow(1 - i / (n - 1), 2.2) + 0.07);
  const total = (scale) => weight.reduce((a, x) => a + Math.max(DMIN, scale * x), 0);
  let lo = 0;
  let hi = 5;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (total(mid) > TARGET) hi = mid;
    else lo = mid;
  }

  let t = INTRO;
  let v = 0;
  let h = 0;
  cuts.forEach((c, i) => {
    const d = Math.max(DMIN, lo * weight[i]);
    c.i = i;
    c.d = d;
    c.t0 = t; // knife starts moving to this line
    c.ts = t + 0.28 * d; // blade starts travelling
    c.te = t + 0.85 * d; // blade arrives: cut is counted
    c.t1 = t + d;
    if (c.orient === 'V') v++;
    else h++;
    c.count = i + 1;
    c.pixels = (1 + v) * (1 + h);
    t = c.t1;
  });

  return { cuts, introEnd: INTRO, outroStart: t, end: DURATION };
}

/** Mip levels + summed-area tables so any merged cell colour is O(1). */
export function prepareFruit(rgba, size) {
  let cur = new Float32Array(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    cur[i * 3] = rgba[i * 4];
    cur[i * 3 + 1] = rgba[i * 4 + 1];
    cur[i * 3 + 2] = rgba[i * 4 + 2];
  }
  const levels = [];
  for (let s = STAGES; s >= 0; s--) {
    const n = 1 << s;
    const stride = (n + 1) * 3;
    const sat = new Float64Array(stride * (n + 1));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const o = (y * n + x) * 3;
        const r = (y + 1) * stride + (x + 1) * 3;
        for (let ch = 0; ch < 3; ch++) {
          sat[r + ch] = cur[o + ch] + sat[r - 3 + ch] + sat[r - stride + ch] - sat[r - stride - 3 + ch];
        }
      }
    }
    levels[s] = { n, sat };
    if (s > 0) {
      const half = n >> 1;
      const next = new Float32Array(half * half * 3);
      for (let y = 0; y < half; y++) {
        for (let x = 0; x < half; x++) {
          const a = (2 * y * n + 2 * x) * 3;
          const b = a + 3;
          const c = a + n * 3;
          const d = c + 3;
          const o = (y * half + x) * 3;
          for (let ch = 0; ch < 3; ch++) next[o + ch] = (cur[a + ch] + cur[b + ch] + cur[c + ch] + cur[d + ch]) / 4;
        }
      }
      cur = next;
    }
  }
  return levels;
}

function runs(n, boundary, useInProgress) {
  const a = new Int16Array(n);
  const e = new Int16Array(n);
  const on = (k) => boundary[k] === 1 || (useInProgress && boundary[k] === 2);
  let last = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0 && on(i)) last = i;
    a[i] = last;
  }
  let next = n;
  for (let i = n - 1; i >= 0; i--) {
    if (i + 1 < n && on(i + 1)) next = i + 1;
    e[i] = next;
  }
  return { a, e };
}

const strokeProgress = (c, t) => easeInOutSine(clamp01((t - c.ts) / (c.te - c.ts)));

/**
 * @param fruit  { size, rgba: Uint8ClampedArray }
 * @param env    { makeCanvas(w, h) }
 */
export function createRenderer(fruit, env) {
  const tl = buildTimeline();
  const levels = prepareFruit(fruit.rgba, fruit.size);
  const CELL = fruit.size;
  const cellCanvas = env.makeCanvas(CELL, CELL);
  const cellCtx = cellCanvas.getContext('2d');
  const cellImg = cellCtx.createImageData(CELL, CELL);

  const stageCuts = Array.from({ length: STAGES + 1 }, () => ({ V: [], H: [] }));
  for (const c of tl.cuts) stageCuts[c.stage][c.orient].push(c);

  function cutIndexAt(t) {
    let lo = 0;
    let hi = tl.cuts.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tl.cuts[mid].t0 <= t) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  }

  // ---- cells -------------------------------------------------------------

  function drawCells(ctx, t, s, inProgress) {
    const { n, sat } = levels[s];
    const stride = (n + 1) * 3;
    const done = stageCuts[s];
    const bV = new Uint8Array(n + 1);
    const bH = new Uint8Array(n + 1);
    if (s > 0) {
      for (const c of done.V) if (c.te <= t) bV[c.k] = 1;
      for (const c of done.H) if (c.te <= t) bH[c.k] = 1;
    }
    let progV = null;
    let progH = null;
    let tipRow = 0;
    let tipCol = 0;
    if (inProgress) {
      if (inProgress.orient === 'V') {
        progV = inProgress;
        bV[inProgress.k] = 2;
        tipRow = Math.floor(strokeProgress(inProgress, t) * n - 0.5) + 1;
      } else {
        progH = inProgress;
        bH[inProgress.k] = 2;
        tipCol = Math.floor(strokeProgress(inProgress, t) * n - 0.5) + 1;
      }
    }
    const xSplit = runs(n, bV, true);
    const xPlain = progV ? runs(n, bV, false) : xSplit;
    const ySplit = runs(n, bH, true);
    const yPlain = progH ? runs(n, bH, false) : ySplit;

    const data = cellImg.data;
    for (let j = 0; j < n; j++) {
      const rx = progV && j < tipRow ? xSplit : xPlain;
      const ry0 = progH ? ySplit.a[j] : yPlain.a[j];
      const ry1 = progH ? ySplit.e[j] : yPlain.e[j];
      for (let i = 0; i < n; i++) {
        const ry = progH && i < tipCol ? ySplit : yPlain;
        const x0 = rx.a[i];
        const x1 = rx.e[i];
        const y0 = progH && i < tipCol ? ry.a[j] : ry0;
        const y1 = progH && i < tipCol ? ry.e[j] : ry1;
        const cnt = (x1 - x0) * (y1 - y0);
        const p = y1 * stride + x1 * 3;
        const q = y0 * stride + x1 * 3;
        const r = y1 * stride + x0 * 3;
        const u = y0 * stride + x0 * 3;
        const o = (j * CELL + i) * 4;
        data[o] = (sat[p] - sat[q] - sat[r] + sat[u]) / cnt + 0.5;
        data[o + 1] = (sat[p + 1] - sat[q + 1] - sat[r + 1] + sat[u + 1]) / cnt + 0.5;
        data[o + 2] = (sat[p + 2] - sat[q + 2] - sat[r + 2] + sat[u + 2]) / cnt + 0.5;
        data[o + 3] = 255;
      }
    }
    cellCtx.putImageData(cellImg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cellCanvas, 0, 0, n, n, BOARD.x, BOARD.y, BOARD.size, BOARD.size);
  }

  // ---- grid lines --------------------------------------------------------

  const lineStart = (w, pos) => (w % 2 === 0 ? pos - w / 2 : pos - (w - 1) / 2);

  function drawLines(ctx, t, s, inProgress, fade) {
    const { x: bx, y: by, size: bs } = BOARD;
    for (let st = 1; st <= s; st++) {
      const n = 1 << st;
      const cell = bs / n;
      const [w, alpha] = LINE_STYLE[st];
      const lists = stageCuts[st];
      ctx.fillStyle = `rgba(26,26,30,${(alpha * fade).toFixed(3)})`;
      for (const c of lists.V) {
        if (st < s || c.te <= t) ctx.fillRect(lineStart(w, bx + c.k * cell), by, w, bs);
      }
      for (const c of lists.H) {
        if (st < s || c.te <= t) ctx.fillRect(bx, lineStart(w, by + c.k * cell), bs, w);
      }
    }
    if (inProgress && inProgress.ts <= t) {
      const p = strokeProgress(inProgress, t);
      const [w, alpha] = LINE_STYLE[inProgress.stage];
      const c = inProgress;
      ctx.fillStyle = `rgba(20,20,24,${Math.min(1, alpha * fade + 0.25).toFixed(3)})`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      if (c.orient === 'V') {
        const x = lineStart(w, bx + c.pos);
        ctx.fillStyle = `rgba(20,20,24,${Math.min(1, alpha * fade + 0.25).toFixed(3)})`;
        ctx.fillRect(x, by, w, bs * p);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(x + w, by, 1, bs * p);
      } else {
        const y = lineStart(w, by + c.pos);
        ctx.fillStyle = `rgba(20,20,24,${Math.min(1, alpha * fade + 0.25).toFixed(3)})`;
        ctx.fillRect(bx, y, bs * p, w);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(bx, y + w, bs * p, 1);
      }
    }
    // a short white flash where a blade just landed
    for (const c of tl.cuts) {
      if (c.te > t || t - c.te > 0.2) continue;
      const u = (t - c.te) / 0.2;
      const w = LINE_STYLE[c.stage][0] + 2;
      ctx.fillStyle = `rgba(255,255,255,${(0.7 * (1 - u)).toFixed(3)})`;
      if (c.orient === 'V') ctx.fillRect(lineStart(w, bx + c.pos), by, w, bs);
      else ctx.fillRect(bx, lineStart(w, by + c.pos), bs, w);
    }
  }

  // ---- background, board -------------------------------------------------

  function drawBackground(ctx) {
    const wall = ctx.createLinearGradient(0, 0, 0, HORIZON);
    wall.addColorStop(0, '#ddd4c6');
    wall.addColorStop(1, '#d2c9b8');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, HORIZON);

    const floor = ctx.createLinearGradient(0, HORIZON, 0, H);
    floor.addColorStop(0, '#b1aca4');
    floor.addColorStop(1, '#99948c');
    ctx.fillStyle = floor;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);

    const glow = ctx.createRadialGradient(W / 2, 580, 40, W / 2, 580, 640);
    glow.addColorStop(0, 'rgba(255,250,240,0.24)');
    glow.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const vignette = ctx.createRadialGradient(W / 2, H / 2, 430, W / 2, H / 2, 900);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
  }

  function drawBoardBase(ctx) {
    const { x, y, size } = BOARD;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 38;
    ctx.shadowOffsetX = 16;
    ctx.shadowOffsetY = 22;
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(x, y, size, size);
    ctx.restore();

    ctx.fillStyle = '#33333a';
    ctx.beginPath();
    ctx.moveTo(x + size, y);
    ctx.lineTo(x + size + 10, y + 8);
    ctx.lineTo(x + size + 10, y + size + 8);
    ctx.lineTo(x + size, y + size);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#5b5b63';
    ctx.beginPath();
    ctx.moveTo(x, y + size);
    ctx.lineTo(x + size, y + size);
    ctx.lineTo(x + size + 10, y + size + 8);
    ctx.lineTo(x + 10, y + size + 8);
    ctx.closePath();
    ctx.fill();
  }

  function drawBoardBorder(ctx) {
    const { x, y, size } = BOARD;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#222226';
    ctx.strokeRect(x - 1.5, y - 1.5, size + 3, size + 3);
  }

  // ---- reveal: shine + sparkles -----------------------------------------

  function drawReveal(ctx, t) {
    const { x, y, size } = BOARD;
    const u = (t - (tl.outroStart + 0.3)) / 0.95;
    if (u > 0 && u < 1) {
      const cx = x - 140 + easeInOutSine(u) * (size + 280);
      const slant = 190;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, size, size);
      ctx.clip();
      const g = ctx.createLinearGradient(cx - 95, 0, cx + 95, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - 95, y);
      ctx.lineTo(cx + 95, y);
      ctx.lineTo(cx + 95 - slant, y + size);
      ctx.lineTo(cx - 95 - slant, y + size);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const stars = [
      [x + 96, y + 84, 0.45, 26],
      [x + 410, y + 150, 0.62, 20],
      [x + 372, y + 420, 0.8, 16],
    ];
    for (const [sx, sy, delay, r] of stars) {
      const v = (t - (tl.outroStart + delay)) / 0.7;
      if (v <= 0 || v >= 1) continue;
      const k = Math.sin(Math.PI * v);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(v * 0.9);
      ctx.fillStyle = `rgba(255,255,255,${(0.95 * k).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * k);
      ctx.quadraticCurveTo(0, 0, r * k, 0);
      ctx.quadraticCurveTo(0, 0, 0, r * k);
      ctx.quadraticCurveTo(0, 0, -r * k, 0);
      ctx.quadraticCurveTo(0, 0, 0, -r * k);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- knife -------------------------------------------------------------

  const startPoint = (c) =>
    c.orient === 'V' ? { x: BOARD.x + c.pos, y: BOARD.y } : { x: BOARD.x, y: BOARD.y + c.pos };
  const endPoint = (c) =>
    c.orient === 'V' ? { x: BOARD.x + c.pos, y: BOARD.y + BOARD.size } : { x: BOARD.x + BOARD.size, y: BOARD.y + c.pos };
  const angleOf = (c) => (c.orient === 'V' ? 0 : -Math.PI / 2);

  function knifeState(t) {
    const cuts = tl.cuts;
    const first = cuts[0];
    if (t < first.t0) {
      const u = clamp01((t - (first.t0 - 0.6)) / 0.6);
      const e = easeOutCubic(u);
      const p = startPoint(first);
      return { x: p.x, y: p.y - (1 - e) * 780, angle: 0, lift: 1 - e };
    }
    const i = cutIndexAt(t);
    const c = cuts[i];
    const S = startPoint(c);
    const E = endPoint(c);
    if (t < c.ts) {
      const prev = i > 0 ? cuts[i - 1] : null;
      const from = prev ? endPoint(prev) : S;
      const fromAngle = prev ? angleOf(prev) : 0;
      const u = clamp01((t - c.t0) / (c.ts - c.t0));
      const e = easeInOutCubic(u);
      return {
        x: lerp(from.x, S.x, e),
        y: lerp(from.y, S.y, e),
        angle: lerp(fromAngle, angleOf(c), e),
        lift: Math.sin(Math.PI * u),
      };
    }
    if (t < c.te) {
      const p = strokeProgress(c, t);
      return { x: lerp(S.x, E.x, p), y: lerp(S.y, E.y, p), angle: angleOf(c), lift: 0 };
    }
    if (i === cuts.length - 1) {
      const u = clamp01((t - c.t1 - 0.05) / 0.75);
      const e = easeInCubic(u);
      const dx = c.orient === 'V' ? 0 : 1;
      const dy = c.orient === 'V' ? 1 : 0;
      return { x: E.x + dx * e * 950, y: E.y + dy * e * 950, angle: angleOf(c), lift: 0 };
    }
    return { x: E.x, y: E.y, angle: angleOf(c), lift: 0 };
  }

  function drawKnife(ctx, k) {
    const { blade, handle, half } = KNIFE;
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.angle);
    ctx.shadowColor = `rgba(0,0,0,${(0.3 - k.lift * 0.12).toFixed(3)})`;
    ctx.shadowBlur = 12 + k.lift * 20;
    ctx.shadowOffsetX = 8 + k.lift * 16;
    ctx.shadowOffsetY = 12 + k.lift * 20;

    // blade: straight spine on the left, belly curving to the tip
    const g = ctx.createLinearGradient(-half, 0, half, 0);
    g.addColorStop(0, '#5f6775');
    g.addColorStop(0.5, '#cfd6df');
    g.addColorStop(0.62, '#f6f8fb');
    g.addColorStop(1, '#8b94a2');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-half, -blade);
    ctx.lineTo(half, -blade);
    ctx.lineTo(half, -120);
    ctx.quadraticCurveTo(half, -28, -half + 2, 0);
    ctx.lineTo(-half, -8);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = 'transparent';
    // bolster
    ctx.fillStyle = '#aab2be';
    ctx.fillRect(-half - 6, -blade - 16, half * 2 + 12, 16);
    // handle
    ctx.fillStyle = '#17181b';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-13, -blade - 16 - handle, 26, handle + 8, 12);
    else ctx.rect(-13, -blade - 16 - handle, 26, handle + 8);
    ctx.fill();
    ctx.fillStyle = '#2d2f35';
    ctx.fillRect(-13, -blade - 16 - handle + 14, 4, handle - 28);
    ctx.fillStyle = '#9aa1ad';
    for (const ry of [-70, -165]) {
      ctx.beginPath();
      ctx.arc(0, -blade - 16 + ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- text --------------------------------------------------------------

  function outlined(ctx, text, x, y, size, strokeW, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.font = `${size}px ${FONT_FAMILY}, "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = '#141416';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawText(ctx, t, count, pixels, lastChange) {
    const pop = 0.55 + 0.45 * easeOutBack(clamp01(t / 0.45));
    outlined(ctx, TITLE[0], W / 2, 152, 58, 11, pop);
    outlined(ctx, TITLE[1], W / 2, 216, 58, 11, pop);

    const bump = 1 + 0.16 * Math.exp(-(t - lastChange) * 16);
    outlined(ctx, `${count} CUT${count === 1 ? '' : 'S'}`, W / 2, 986, 31, 8, bump);
    outlined(ctx, `${pixels.toLocaleString('en-US')} PIXEL${pixels === 1 ? '' : 'S'}`, W / 2, 1044, 50, 10, bump);
  }

  // ---- frame -------------------------------------------------------------

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    const i = cutIndexAt(t);
    const c = i >= 0 ? tl.cuts[i] : null;
    const stage = c ? c.stage : 0;
    const inProgress = c && c.ts <= t && t < c.te ? c : null;

    let count = 0;
    let pixels = 1;
    let lastChange = -10;
    for (let k = 0; k <= i; k++) {
      const cc = tl.cuts[k];
      if (cc.te <= t) {
        count = cc.count;
        pixels = cc.pixels;
        lastChange = cc.te;
      }
    }
    const outro = clamp01((t - tl.outroStart - 0.1) / 0.8);
    const fade = 1 - 0.45 * easeOutCubic(outro);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    drawBackground(ctx);
    drawBoardBase(ctx);
    drawCells(ctx, t, stage, inProgress);
    drawLines(ctx, t, stage, inProgress, fade);
    drawBoardBorder(ctx);
    drawReveal(ctx, t);
    drawKnife(ctx, knifeState(t));
    drawText(ctx, t, count, pixels, lastChange);
  }

  return { timeline: tl, draw };
}
