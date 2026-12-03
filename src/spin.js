// src/spin.js — "Every spin does something different" arena.
// Top-down star arena, rotating bar, zone effects multiply shapes.
// Deterministic: precomputed at fixed dt.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

const CX = 360;
const CY = 640;
const R_OUT = 280;
const R_IN = 195;
const POINTS = 8;
const DT = 1 / 60;
const CAP = 500;

const ZONES = [
  { a: Math.PI, label: 'x20', color: '#f5c518', fx: 'x20' },
  { a: 0, label: 'x5', color: '#2ecc71', fx: 'x5' },
  { a: -Math.PI * 0.75, label: 'BIG', color: '#9b59b6', fx: 'big' },
  { a: Math.PI * 0.75, label: 'SMALL', color: '#3498db', fx: 'small' },
  { a: Math.PI / 2, label: '☠', color: '#e74c3c', fx: 'kill' },
];

const SHAPES = ['#ff9f1c', '#ff5d73', '#2ecc71', '#4dc9ff', '#b388ff', '#ffd23f'];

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

/** Star radius at angle. */
function starR(a) {
  const seg = Math.PI / POINTS;
  let u = ((a % (2 * seg)) + 2 * seg) % (2 * seg);
  if (u > seg) u = 2 * seg - u;
  return R_IN + ((R_OUT - R_IN) * (1 - u / seg));
}

export function simulateSpin(opts = {}) {
  const speed = opts.speed || 1;
  const rnd = mulberry32(2024);
  const steps = Math.round(DURATION / DT);
  const shapes = [];
  for (let i = 0; i < 5; i++) {
    shapes.push({
      x: CX + (rnd() - 0.5) * 120,
      y: CY + (rnd() - 0.5) * 120,
      vx: (rnd() - 0.5) * 200,
      vy: (rnd() - 0.5) * 200,
      r: 14 + rnd() * 8,
      c: Math.floor(rnd() * SHAPES.length),
      kind: Math.floor(rnd() * 3),
      cool: 0,
    });
  }
  const zonePts = ZONES.map((z) => ({ ...z, x: CX + Math.cos(z.a) * (R_OUT - 40), y: CY + Math.sin(z.a) * (R_OUT - 40) }));
  const frames = [];
  const counts = [];
  const events = [];

  for (let s = 0; s <= steps; s++) {
    const t = s * DT;
    const ang = t * 0.9 * speed;
    const barLen = 150;
    const barW = 13;

    for (const sh of shapes) {
      sh.x += sh.vx * DT;
      sh.y += sh.vy * DT;
      // star wall
      const dx = sh.x - CX;
      const dy = sh.y - CY;
      const d = Math.hypot(dx, dy);
      const maxR = starR(Math.atan2(dy, dx)) - sh.r;
      if (d > maxR && d > 0) {
        sh.x = CX + (dx / d) * maxR;
        sh.y = CY + (dy / d) * maxR;
        const nx = dx / d;
        const ny = dy / d;
        const dot = sh.vx * nx + sh.vy * ny;
        sh.vx -= 2 * dot * nx;
        sh.vy -= 2 * dot * ny;
        sh.vx *= 0.92;
        sh.vy *= 0.92;
      }
      // bar collision (in bar frame)
      const ca = Math.cos(-ang);
      const sa = Math.sin(-ang);
      const lx = dx * ca - dy * sa;
      const ly = dx * sa + dy * ca;
      if (Math.abs(lx) < barLen + sh.r && Math.abs(ly) < barW + sh.r) {
        const push = barW + sh.r - Math.abs(ly);
        const sgn = ly >= 0 ? 1 : -1;
        const ny2 = ly + sgn * push;
        const wx = lx * Math.cos(ang) - ny2 * Math.sin(ang);
        const wy = lx * Math.sin(ang) + ny2 * Math.cos(ang);
        sh.x = CX + wx;
        sh.y = CY + wy;
        sh.vy += sgn * 60;
        sh.vx += (rnd() - 0.5) * 40;
      }
      // zones
      if (sh.cool > 0) sh.cool -= DT;
      if (sh.cool <= 0) {
        for (const z of zonePts) {
          const zd = Math.hypot(sh.x - z.x, sh.y - z.y);
          if (zd < 46) {
            sh.cool = 0.6;
            events.push({ t, fx: z.fx, x: sh.x, y: sh.y });
            if (z.fx === 'x20' && shapes.length + 20 <= CAP) {
              for (let k = 0; k < 20; k++) {
                shapes.push({
                  x: z.x + (rnd() - 0.5) * 40, y: z.y + (rnd() - 0.5) * 40,
                  vx: (rnd() - 0.5) * 240, vy: (rnd() - 0.5) * 240,
                  r: 8 + rnd() * 8, c: Math.floor(rnd() * SHAPES.length),
                  kind: Math.floor(rnd() * 3), cool: 0.6,
                });
              }
            } else if (z.fx === 'x5' && shapes.length + 5 <= CAP) {
              for (let k = 0; k < 5; k++) {
                shapes.push({
                  x: z.x + (rnd() - 0.5) * 40, y: z.y + (rnd() - 0.5) * 40,
                  vx: (rnd() - 0.5) * 240, vy: (rnd() - 0.5) * 240,
                  r: 8 + rnd() * 8, c: Math.floor(rnd() * SHAPES.length),
                  kind: Math.floor(rnd() * 3), cool: 0.6,
                });
              }
            } else if (z.fx === 'big') {
              sh.r = Math.min(34, sh.r * 1.5);
            } else if (z.fx === 'small') {
              sh.r = Math.max(5, sh.r * 0.6);
            } else if (z.fx === 'kill') {
              sh.dead = true;
            }
            break;
          }
        }
      }
    }
    for (let i = shapes.length - 1; i >= 0; i--) if (shapes[i].dead) shapes.splice(i, 1);

    frames.push(shapes.map((sh) => [sh.x, sh.y, sh.r, sh.c, sh.kind]));
    counts.push(shapes.length);
  }
  return { frames, counts, events, steps, zonePts };
}

export function createSpinRenderer(opts = {}) {
  const bg = opts.bg === 'light' ? ['#e8e2d5', '#d8d0bf'] : ['#0a0a0c', '#050507'];
  const title = opts.title || ['Every spin does something different', ''];
  const sim = simulateSpin(opts);
  const frameAt = (t) => Math.min(sim.steps, Math.max(0, Math.floor(t / DT)));

  function starPath(ctx) {
    ctx.beginPath();
    for (let i = 0; i < POINTS * 2; i++) {
      const a = (i / (POINTS * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? R_OUT : R_IN;
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function outlined(ctx, text, x, y, size, strokeW, fill = '#ffffff') {
    ctx.save();
    ctx.translate(x, y);
    ctx.font = `${size}px FruitTitle, "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = '#000000';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawShape(ctx, x, y, r, c, kind) {
    ctx.fillStyle = SHAPES[c % SHAPES.length];
    ctx.beginPath();
    if (kind === 0) ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (kind === 1) ctx.rect(x - r, y - r, r * 2, r * 2);
    else {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      ctx.closePath();
    }
    ctx.fill();
  }

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // arena
    starPath(ctx);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(255,255,255,0.5)';
    ctx.shadowBlur = 16;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // zones
    for (const z of sim.zonePts) {
      ctx.fillStyle = z.color;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(z.x, z.y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      outlined(ctx, z.label, z.x, z.y + 8, 22, 6, z.color);
    }

    // shapes
    const frame = sim.frames[frameAt(t)];
    for (const [x, y, r, c, kind] of frame) drawShape(ctx, x, y, r, c, kind);

    // rotating bar
    const ang = t * 0.9 * (opts.speed || 1);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(ang);
    ctx.fillStyle = '#8a93a5';
    ctx.beginPath();
    ctx.roundRect(-150, -13, 300, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#5a6274';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    outlined(ctx, title[0], W / 2, 150, 40, 9);
    const n = sim.counts[frameAt(t)];
    outlined(ctx, 'SHAPES', W / 2, 1060, 26, 7);
    outlined(ctx, String(n), W / 2, 1120, 64, 12);
  }

  return { timeline: { events: sim.events, duration: DURATION }, draw, duration: DURATION };
}
