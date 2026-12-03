// src/press.js — "Press vs 1 ball" scene.
// Deterministic: the whole sim is precomputed at fixed dt, so browser
// preview and MP4 render draw the exact same frames.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

export const BOX = { x: 70, y: 300, w: 580, h: 680 }; // glass arena
const PLATE = { w: 400, h: 56, top: 340, bottom: 920 };
const GRAV = 900;
const DT = 1 / 60;
const CAP = 900;

const THEMES = {
  rainbow: ['#ff5d73', '#ffb84d', '#ffe066', '#7bd88f', '#4dc9ff', '#b388ff', '#ff7ad9'],
  candy: ['#ff8fb2', '#ffc2d4', '#fff3b0', '#b5ead7', '#c7ceea', '#e2f0cb', '#ffdac1'],
  metal: ['#e8eef4', '#c3cedb', '#9fb2c8', '#7d93ad', '#5d748f', '#3f546e', '#2b3a4f'],
  neon: ['#00f5ff', '#ff00e5', '#ccff00', '#7b00ff', '#00ff9d', '#ffea00', '#ff6b00'],
};

const BGS = {
  navy: ['#1b2340', '#12172e', '#0b0f22'],
  black: ['#1a1a1e', '#101013', '#08080a'],
  light: ['#e8e2d5', '#d8d0bf', '#c4bba6'],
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

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** Plate y at time t. One cycle: down, hold, up, rest. */
function plateYAt(t, speed) {
  const period = 2.4 / speed;
  const u = (t % period) / period;
  if (u < 0.375) return lerp(PLATE.top, PLATE.bottom, easeInOut(u / 0.375));
  if (u < 0.46) return PLATE.bottom;
  if (u < 0.835) return lerp(PLATE.bottom, PLATE.top, easeInOut((u - 0.46) / 0.375));
  return PLATE.top;
}
const plateMovingDown = (t, speed) => {
  const period = 2.4 / speed;
  const u = (t % period) / period;
  return u < 0.375; // only the down-stroke crushes, not the hold
};

/** Precompute the full simulation. Returns frames + crush events. */
export function simulatePress(opts = {}) {
  const split = opts.split || 3;
  const speed = opts.speed || 1;
  const rnd = mulberry32(1337);
  const steps = Math.round(DURATION / DT);
  const balls = [{ x: W / 2, y: BOX.y + BOX.h - 50, vx: 0, vy: 0, r: 34, c: 0, born: -1 }];
  const frames = [];
  const events = [];
  const counts = [];

  for (let s = 0; s <= steps; s++) {
    const t = s * DT;
    const py = plateYAt(t, speed);
    const pBottom = py + PLATE.h;
    const pLeft = W / 2 - PLATE.w / 2;
    const pRight = W / 2 + PLATE.w / 2;
    const crushing = plateMovingDown(t, speed);

    // crush
    if (crushing) {
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        if (t - b.born < 0.4) continue; // just split: let it fly out first
        if (b.x > pLeft - b.r && b.x < pRight + b.r && b.y + b.r > pBottom - 2 && b.y < pBottom) {
          balls.splice(i, 1);
          events.push({ t, x: b.x, pan: (b.x / W - 0.5) * 1.2, r: b.r });
          if (balls.length + split - 1 <= CAP) {
            const nr = Math.max(6, b.r * 0.78);
            for (let k = 0; k < split; k++) {
              balls.push({
                x: clamp(b.x + (rnd() - 0.5) * 30, BOX.x + nr, BOX.x + BOX.w - nr),
                y: clamp(b.y + (rnd() - 0.5) * 10, BOX.y + nr, BOX.y + BOX.h - nr),
                vx: (rnd() - 0.5) * 300,
                vy: -60 - rnd() * 200,
                r: nr,
                c: Math.floor(rnd() * 7),
                born: t,
              });
            }
          }
        }
      }
    }

    // integrate
    for (const b of balls) {
      b.vy += GRAV * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (b.x < BOX.x + b.r) { b.x = BOX.x + b.r; b.vx = Math.abs(b.vx) * 0.7; }
      if (b.x > BOX.x + BOX.w - b.r) { b.x = BOX.x + BOX.w - b.r; b.vx = -Math.abs(b.vx) * 0.7; }
      if (b.y > BOX.y + BOX.h - b.r) { b.y = BOX.y + BOX.h - b.r; b.vy = -Math.abs(b.vy) * 0.55; if (Math.abs(b.vy) < 30) b.vy = 0; }
      if (b.y < BOX.y + b.r) { b.y = BOX.y + b.r; b.vy = Math.abs(b.vy) * 0.5; }
    }

    // ball-ball (grid)
    const cell = 26;
    const gw = Math.ceil(BOX.w / cell) + 2;
    const grid = new Map();
    balls.forEach((b, i) => {
      const k = Math.floor((b.x - BOX.x) / cell) + Math.floor((b.y - BOX.y) / cell) * gw;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    for (const [k, idxs] of grid) {
      const gx = k % gw;
      const gy = Math.floor(k / gw);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nk = (gx + dx) + (gy + dy) * gw;
          const others = grid.get(nk);
          if (!others) continue;
          for (const i of idxs) {
            for (const j of others) {
              if (j <= i) continue;
              const a = balls[i];
              const b = balls[j];
              const ddx = b.x - a.x;
              const ddy = b.y - a.y;
              const rr = a.r + b.r;
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 > 0 && d2 < rr * rr) {
                const d = Math.sqrt(d2);
                const push = (rr - d) / 2;
                const nx = ddx / d;
                const ny = ddy / d;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                const tvx = a.vx;
                const tvy = a.vy;
                a.vx = a.vx * 0.3 + b.vx * 0.7;
                a.vy = a.vy * 0.3 + b.vy * 0.7;
                b.vx = b.vx * 0.3 + tvx * 0.7;
                b.vy = b.vy * 0.3 + tvy * 0.7;
              }
            }
          }
        }
      }
    }

    frames.push(balls.map((b) => [b.x, b.y, b.r, b.c]));
    counts.push(balls.length);
  }
  return { frames, events, counts, steps };
}

export function createPressRenderer(opts = {}) {
  const theme = THEMES[opts.theme] || THEMES.rainbow;
  const bg = BGS[opts.bg] || BGS.navy;
  const pressColor = opts.pressColor || '#8a93a5';
  const title = opts.title || ['Every crushed ball splits into 3', 'How many can the glass take?'];
  const sim = simulatePress(opts);
  const frameAt = (t) => Math.min(sim.steps, Math.max(0, Math.floor(t / DT)));

  function drawBackground(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(0.6, bg[1]);
    g.addColorStop(1, bg[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }

  function drawBox(ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(BOX.x, BOX.y, BOX.w, BOX.h, 28);
    ctx.stroke();
    // hazard floor
    ctx.save();
    ctx.beginPath();
    ctx.rect(BOX.x - 10, BOX.y + BOX.h, BOX.w + 20, 18);
    ctx.clip();
    for (let x = BOX.x - 10; x < BOX.x + BOX.w + 20; x += 36) {
      ctx.fillStyle = (Math.floor((x - BOX.x) / 36) % 2 === 0) ? '#f5c518' : '#141414';
      ctx.beginPath();
      ctx.moveTo(x, BOX.y + BOX.h + 18);
      ctx.lineTo(x + 18, BOX.y + BOX.h);
      ctx.lineTo(x + 36, BOX.y + BOX.h);
      ctx.lineTo(x + 18, BOX.y + BOX.h + 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPress(ctx, t) {
    const py = plateYAt(t, opts.speed || 1);
    const px = W / 2 - PLATE.w / 2;
    ctx.fillStyle = pressColor;
    ctx.fillRect(W / 2 - 34, 120, 68, py - 120);
    ctx.fillStyle = '#5a6274';
    ctx.fillRect(W / 2 - 70, 108, 140, 26);
    const g = ctx.createLinearGradient(0, py, 0, py + PLATE.h);
    g.addColorStop(0, pressColor);
    g.addColorStop(1, '#3c4353');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + PLATE.w, py);
    ctx.lineTo(px + PLATE.w - 30, py + PLATE.h);
    ctx.lineTo(px + 30, py + PLATE.h);
    ctx.closePath();
    ctx.fill();
    // hazard edge
    for (let x = px + 30; x < px + PLATE.w - 30; x += 28) {
      ctx.fillStyle = (Math.floor((x - px) / 28) % 2 === 0) ? '#f5c518' : '#141414';
      ctx.fillRect(x, py + PLATE.h - 12, 28, 12);
    }
  }

  function drawBalls(ctx, t) {
    const frame = sim.frames[frameAt(t)];
    for (const [x, y, r, c] of frame) {
      const col = theme[c % theme.length];
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, col);
      g.addColorStop(1, col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function outlined(ctx, text, x, y, size, strokeW) {
    ctx.save();
    ctx.translate(x, y);
    ctx.font = `${size}px FruitTitle, "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = '#141416';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // crush bursts (seeded): particles + shake per event
  const bursts = [];
  {
    const brnd = mulberry32(555);
    for (const e of sim.events) {
      const parts = [];
      const n = 8 + Math.floor(brnd() * 8);
      for (let k = 0; k < n; k++) {
        parts.push({
          x: e.x,
          y: BOX.y + BOX.h - 20,
          vx: (brnd() - 0.5) * 420,
          vy: -80 - brnd() * 320,
          life: 0.3 + brnd() * 0.35,
          s: 2 + brnd() * 5,
          c: Math.floor(brnd() * 7),
        });
      }
      bursts.push({ t: e.t, parts });
    }
  }

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    // shake decays after the most recent crush
    let shake = 0;
    let lastCrush = -1;
    for (const e of sim.events) {
      if (e.t <= t) lastCrush = e.t;
      else break;
    }
    if (lastCrush >= 0) shake = 7 * Math.exp(-(t - lastCrush) * 14);
    drawBackground(ctx);
    ctx.save();
    ctx.translate((Math.sin(t * 91) * shake) / 2, (Math.cos(t * 83) * shake) / 2);
    drawBox(ctx);
    drawBalls(ctx, t);
    // burst particles
    for (const b of bursts) {
      if (b.t > t) break;
      const age = t - b.t;
      if (age > 0.6) continue;
      for (const p of b.parts) {
        const k = age / p.life;
        if (k > 1) continue;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = theme[p.c % theme.length];
        ctx.beginPath();
        ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 600 * age * age, p.s * (1 - k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    drawPress(ctx, t);
    ctx.restore();
    outlined(ctx, title[0], W / 2, 180, 34, 8);
    outlined(ctx, title[1], W / 2, 228, 34, 8);
    const n = sim.counts[frameAt(t)];
    const pop = lastCrush >= 0 ? 1 + 0.18 * Math.exp(-(t - lastCrush) * 10) : 1;
    outlined(ctx, 'BALLS', W / 2, 1060, 26, 7);
    ctx.save();
    ctx.translate(W / 2, 1120);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -1120);
    outlined(ctx, String(n), W / 2, 1120, 64, 12);
    ctx.restore();
  }

  return { timeline: { events: sim.events, duration: DURATION }, draw, duration: DURATION };
}
