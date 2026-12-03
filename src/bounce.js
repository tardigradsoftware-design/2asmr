// src/bounce.js — "Every bounce = bigger" inside a circle.
export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 25;

const CX = 360;
const CY = 630;
const ARENA_R = 260;
const DT = 1 / 60;

export function simulateBounce(opts = {}) {
  const grow = opts.grow || 4.2;
  const grav = opts.gravity || 900;
  let x = CX + 40;
  let y = CY - 80;
  let vx = 180;
  let vy = -60;
  let r = 18;
  const steps = Math.round(DURATION / DT);
  const frames = [];
  const events = [];
  let bounces = 0;

  for (let s = 0; s <= steps; s++) {
    const t = s * DT;
    vy += grav * DT;
    x += vx * DT;
    y += vy * DT;
    const dx = x - CX;
    const dy = y - CY;
    const d = Math.hypot(dx, dy);
    const maxR = Math.max(4, ARENA_R - r);
    if (d > maxR && d > 0) {
      const nx = dx / d;
      const ny = dy / d;
      x = CX + nx * maxR;
      y = CY + ny * maxR;
      const dot = vx * nx + vy * ny;
      vx -= 2 * dot * nx;
      vy -= 2 * dot * ny;
      vx *= 1.01;
      vy *= 1.01;
      r = Math.min(ARENA_R - 4, r + grow);
      bounces++;
      events.push({ t, freq: Math.max(180, 760 - r * 2), r });
    }
    frames.push([x, y, r, bounces]);
  }
  return { frames, events, steps };
}

export function createBounceRenderer(opts = {}) {
  const sim = simulateBounce(opts);
  const bg = opts.bg === 'light' ? ['#e8e2d5', '#d8d0bf'] : ['#0a0a0e', '#050508'];
  const frameAt = (t) => Math.min(sim.steps, Math.max(0, Math.floor(t / DT)));

  function outlined(ctx, text, x, y, size, sw, fill = '#fff') {
    ctx.save();
    ctx.font = `${size}px FruitTitle, "Lilita One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = sw;
    ctx.strokeStyle = '#000';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#4dc9ff';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(CX, CY, ARENA_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const [x, y, r, bounces] = sim.frames[frameAt(t)];
    const hue = (bounces * 19) % 360;
    const bgBall = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    bgBall.addColorStop(0, '#fff');
    bgBall.addColorStop(0.35, `hsl(${hue}, 90%, 60%)`);
    bgBall.addColorStop(1, `hsl(${hue}, 85%, 42%)`);
    ctx.fillStyle = bgBall;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    outlined(ctx, 'EVERY BOUNCE = BIGGER', W / 2, 160, 40, 9);
    outlined(ctx, 'BOUNCES', W / 2, 1050, 26, 7);
    outlined(ctx, String(bounces), W / 2, 1115, 64, 12);
  }

  return { timeline: { events: sim.events, duration: DURATION }, draw, duration: DURATION };
}
