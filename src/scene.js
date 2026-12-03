// src/scene.js
// Single source of truth for the "Pixel Fruit" video.
// The same module draws the browser preview and the final Node render.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 25;

export const BOARD = { x: 104, y: 350, size: 512 };
export const FONT_FAMILY = 'FruitTitle';
export const TITLE = ['CAN YOU GUESS', 'THE FRUIT?'];

const STAGES = 7; // 1x1 -> 128x128
const HORIZON = 300;
const KNIFE = { blade: 520, handle: 230, half: 6 };

// grid-line look per stage: [width px, alpha]
const LINE_STYLE = [null, [6, 0.92], [5, 0.9], [4, 0.85], [3, 0.75], [2, 0.65], [1.5, 0.6], [1, 0.55]];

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

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const KNIFE_COLORS = {
  steel: ['#262a31', '#59616d', '#aab3bf', '#e9eef4'],
  gold: ['#4a3410', '#8a6420', '#d4af37', '#ffe9a8'],
  neon: ['#101030', '#2a2a8a', '#00e5ff', '#e0ffff'],
  rose: ['#3a1620', '#7a2a3f', '#ff8fab', '#ffe5ec'],
};

export const BG_THEMES = {
  light: { wall: ['#ddd4c6', '#d2c9b8'], floor: ['#b1aca4', '#99948c'], glow: 'rgba(255,250,240,0.24)' },
  dark: { wall: ['#23242e', '#191a22'], floor: ['#17181f', '#101116'], glow: 'rgba(120,140,255,0.14)' },
  sunset: { wall: ['#3a1f3d', '#2a1530'], floor: ['#2a1530', '#1a0d20'], glow: 'rgba(255,140,80,0.16)' },
};

/** Build the cut schedule: every cut, when it moves, when its blade travels. */
export function buildTimeline(speed = 1) {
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
  const INTRO = 0.95 / speed;
  const OUTRO = 1.9 / speed;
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
export function createRenderer(fruit, env, opts = {}) {
  const speed = opts.speed || 1;
  const bgTheme = BG_THEMES[opts.bg] || BG_THEMES.light;
  const knifeCols = KNIFE_COLORS[opts.knife] || KNIFE_COLORS.steel;
  const titleLines = opts.title || TITLE;
  const showCounter = opts.showCounter !== false;
  const tl = buildTimeline(speed);
  const levels = prepareFruit(fruit.rgba, fruit.size);
  const CELL = fruit.size;
  const cellCanvas = env.makeCanvas(CELL, CELL);
  const cellCtx = cellCanvas.getContext('2d');
  const cellImg = cellCtx.createImageData(CELL, CELL);

  // fine film grain, generated once
  const grain = env.makeCanvas(128, 128);
  {
    const g = grain.getContext('2d');
    const img = g.createImageData(128, 128);
    const rnd = mulberry32(7);
    for (let i = 0; i < 128 * 128; i++) {
      const v = rnd();
      const shade = v < 0.5 ? 0 : 255;
      img.data[i * 4] = shade;
      img.data[i * 4 + 1] = shade;
      img.data[i * 4 + 2] = shade;
      img.data[i * 4 + 3] = Math.floor(Math.abs(v - 0.5) * 2 * 255);
    }
    g.putImageData(img, 0, 0);
  }
  const drawGrain = (ctx, x, y, w, h, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  };

  const stageCuts = Array.from({ length: STAGES + 1 }, () => ({ V: [], H: [] }));
  for (const c of tl.cuts) stageCuts[c.stage][c.orient].push(c);

  // juice particles per cut (seeded, deterministic)
  const prnd = mulberry32(99);
  for (const c of tl.cuts) {
    c.parts = [];
    const n = 6 + Math.floor(prnd() * 8);
    for (let k = 0; k < n; k++) {
      const u = prnd();
      const px = c.orient === 'V' ? BOARD.x + c.pos : BOARD.x + u * BOARD.size;
      const py = c.orient === 'V' ? BOARD.y + u * BOARD.size : BOARD.y + c.pos;
      c.parts.push({
        x: px,
        y: py,
        vx: (prnd() - 0.5) * 220,
        vy: -40 - prnd() * 160,
        life: 0.35 + prnd() * 0.3,
        s: 2 + prnd() * 4,
      });
    }
  }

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
    const bV = new Uint8Array(n + 1);
    const bH = new Uint8Array(n + 1);
    if (s > 0) {
      // every line cut in earlier stages is a permanent boundary
      for (let st = 1; st < s; st++) {
        const step = 1 << (s - st);
        for (let k = 1; k < 1 << st; k++) {
          bV[k * step] = 1;
          bH[k * step] = 1;
        }
      }
      for (const c of stageCuts[s].V) if (c.te <= t) bV[c.k] = 1;
      for (const c of stageCuts[s].H) if (c.te <= t) bH[c.k] = 1;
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
      for (let i = 0; i < n; i++) {
        const ry = progH && i < tipCol ? ySplit : yPlain;
        const x0 = rx.a[i];
        const x1 = rx.e[i];
        const y0 = ry.a[j];
        const y1 = ry.e[j];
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

  // ---- grooves -----------------------------------------------------------

  const lineStart = (w, pos) => (w % 2 === 0 ? pos - w / 2 : pos - (w - 1) / 2);

  // A soft shoulder under a dark core: reads as a cut with depth, never as a flash.
  function groove(ctx, orient, pos, w, alpha, from, to) {
    const halo = w + 2;
    ctx.fillStyle = `rgba(0,0,0,${(alpha * 0.16).toFixed(3)})`;
    if (orient === 'V') ctx.fillRect(lineStart(halo, pos), from, halo, to - from);
    else ctx.fillRect(from, lineStart(halo, pos), to - from, halo);
    ctx.fillStyle = `rgba(24,24,28,${alpha.toFixed(3)})`;
    if (orient === 'V') ctx.fillRect(lineStart(w, pos), from, w, to - from);
    else ctx.fillRect(from, lineStart(w, pos), to - from, w);
  }

  function drawLines(ctx, t, s, inProgress, fade) {
    const { x: bx, y: by, size: bs } = BOARD;
    for (let st = 1; st <= s; st++) {
      const [w, alpha] = LINE_STYLE[st];
      const lists = stageCuts[st];
      for (const c of lists.V) {
        if (st < s || c.te <= t) groove(ctx, 'V', bx + c.pos, w, alpha * fade, by, by + bs);
      }
      for (const c of lists.H) {
        if (st < s || c.te <= t) groove(ctx, 'H', by + c.pos, w, alpha * fade, bx, bx + bs);
      }
    }
    if (inProgress && inProgress.ts <= t) {
      const p = strokeProgress(inProgress, t);
      const [w, alpha] = LINE_STYLE[inProgress.stage];
      const a = Math.min(1, alpha * fade + 0.2);
      if (inProgress.orient === 'V') {
        groove(ctx, 'V', bx + inProgress.pos, w, a, by, by + bs * p);
      } else {
        groove(ctx, 'H', by + inProgress.pos, w, a, bx, bx + bs * p);
      }
    }
  }

  // ---- background, board -------------------------------------------------

  function drawBackground(ctx) {
    const wall = ctx.createLinearGradient(0, 0, 0, HORIZON);
    wall.addColorStop(0, bgTheme.wall[0]);
    wall.addColorStop(1, bgTheme.wall[1]);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, HORIZON);

    const floor = ctx.createLinearGradient(0, HORIZON, 0, H);
    floor.addColorStop(0, bgTheme.floor[0]);
    floor.addColorStop(1, bgTheme.floor[1]);
    ctx.fillStyle = floor;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);

    const glow = ctx.createRadialGradient(W / 2, 580, 40, W / 2, 580, 640);
    glow.addColorStop(0, bgTheme.glow);
    glow.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const vignette = ctx.createRadialGradient(W / 2, H / 2, 430, W / 2, H / 2, 900);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    drawGrain(ctx, 0, 0, W, H, 0.05);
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

  function drawBoardFinish(ctx) {
    const { x, y, size } = BOARD;
    // soft directional light across the surface
    const light = ctx.createLinearGradient(x, y, x + size, y + size);
    light.addColorStop(0, 'rgba(255,255,255,0.07)');
    light.addColorStop(0.5, 'rgba(255,255,255,0)');
    light.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = light;
    ctx.fillRect(x, y, size, size);
    drawGrain(ctx, x, y, size, size, 0.045);

    ctx.lineWidth = 3;
    ctx.strokeStyle = '#222226';
    ctx.strokeRect(x - 1.5, y - 1.5, size + 3, size + 3);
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
      // lift off the surface, reposition, land on the next line
      const prev = i > 0 ? cuts[i - 1] : null;
      const from = prev ? endPoint(prev) : S;
      const u = clamp01((t - c.t0) / (c.ts - c.t0));
      const e = easeInOutCubic(u);
      return {
        x: lerp(from.x, S.x, e),
        y: lerp(from.y, S.y, e),
        angle: u < 0.5 ? (prev ? angleOf(prev) : 0) : angleOf(c),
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
    const sc = 1 + 0.06 * k.lift; // lifted = closer to the camera
    ctx.scale(sc, sc);
    ctx.shadowColor = `rgba(0,0,0,${(0.34 - 0.14 * k.lift).toFixed(3)})`;
    ctx.shadowBlur = 10 + 24 * k.lift;
    ctx.shadowOffsetX = 9 + 26 * k.lift;
    ctx.shadowOffsetY = 13 + 30 * k.lift;

    // blade seen almost edge-on: dark steel with a thin bright cutting edge
    const g = ctx.createLinearGradient(-half, 0, half, 0);
    g.addColorStop(0, knifeCols[0]);
    g.addColorStop(0.45, knifeCols[1]);
    g.addColorStop(0.8, knifeCols[2]);
    g.addColorStop(1, knifeCols[3]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-half, -blade);
    ctx.lineTo(half, -blade);
    ctx.lineTo(half, -84);
    ctx.quadraticCurveTo(half, -18, 0, 0);
    ctx.quadraticCurveTo(-half, -18, -half, -84);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#6f7884';
    ctx.fillRect(-half - 3, -blade - 12, half * 2 + 6, 12);

    ctx.fillStyle = '#131417';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-9, -blade - 12 - handle, 18, handle + 6, 8);
    else ctx.rect(-9, -blade - 12 - handle, 18, handle + 6);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#2f3238';
    ctx.fillRect(-9, -blade - 12 - handle + 12, 3, handle - 24);
    ctx.fillStyle = '#8d94a0';
    for (const ry of [-60, -160]) {
      ctx.beginPath();
      ctx.arc(0, -blade - 12 + ry, 3, 0, Math.PI * 2);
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

  function drawText(ctx, t, count, pixels, last) {
    const pop = 0.55 + 0.45 * easeOutBack(clamp01(t / 0.45));
    outlined(ctx, titleLines[0], W / 2, 152, 58, 11, pop);
    outlined(ctx, titleLines[1], W / 2, 216, 58, 11, pop);

    if (!showCounter) return;
    const slow = last ? clamp01((last.d - 0.12) / 0.2) : 0;
    const bump = 1 + 0.14 * slow * Math.exp(-(t - (last ? last.te : 0)) * 16);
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
    let last = null;
    for (let k = 0; k <= i; k++) {
      const cc = tl.cuts[k];
      if (cc.te <= t) {
        count = cc.count;
        pixels = cc.pixels;
        last = cc;
      }
    }
    const outro = clamp01((t - tl.outroStart - 0.1) / 0.8);
    const fade = 1 - 0.45 * easeOutCubic(outro);

    // the board gives a little under each deliberate (slow) cut
    let dip = 0;
    if (last && env.shake !== false) {
      const tau = t - last.te;
      const slow = clamp01((last.d - 0.12) / 0.2);
      dip = 4 * slow * Math.exp(-tau * 16) * Math.cos(tau * 34);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    drawBackground(ctx);
    ctx.save();
    ctx.translate(0, dip);
    drawBoardBase(ctx);
    drawCells(ctx, t, stage, inProgress);
    drawLines(ctx, t, stage, inProgress, fade);
    drawBoardFinish(ctx);
    // juice particles from recent cuts
    for (const c of tl.cuts) {
      if (c.te > t) break;
      const age = t - c.te;
      if (age > 0.6) continue;
      for (const p of c.parts) {
        const k = age / p.life;
        if (k > 1) continue;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#ff5d73';
        ctx.beginPath();
        ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 500 * age * age, p.s * (1 - k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (env.knife !== false) drawKnife(ctx, knifeState(t));
    drawText(ctx, t, count, pixels, last);
  }

  return { timeline: tl, draw };
}
