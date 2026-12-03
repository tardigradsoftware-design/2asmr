// src/escape.js — "Which color escapes first?" rotating rings.
export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

const CX = 360;
const CY = 630;
const DT = 1 / 60;
const RINGS = [250, 195, 140, 85];
const COLORS = [
  { name: 'RED', c: '#ff4d5e' },
  { name: 'BLUE', c: '#4dc9ff' },
  { name: 'GOLD', c: '#ffd23f' },
  { name: 'GREEN', c: '#7bd88f' },
];

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateEscape(opts = {}) {
  const speed = opts.speed || 1;
  const rnd = mulberry32(777);
  const balls = [];
  for (let i = 0; i < 24; i++) {
    const a = rnd() * Math.PI * 2;
    balls.push({
      x: CX + Math.cos(a) * 30,
      y: CY + Math.sin(a) * 30,
      vx: (rnd() - 0.5) * 260,
      vy: (rnd() - 0.5) * 260,
      c: i % 4,
      out: false,
    });
  }
  const steps = Math.round(DURATION / DT);
  const frames = [];
  const events = [];
  const escaped = [0, 0, 0, 0];

  for (let s = 0; s <= steps; s++) {
    const t = s * DT;
    for (const b of balls) {
      b.vy += 420 * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      const dx = b.x - CX;
      const dy = b.y - CY;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      for (let ri = 0; ri < RINGS.length; ri++) {
        const rr = RINGS[ri];
        const gap = ((t * (1.2 + ri * 0.3) * speed * (ri % 2 ? -1 : 1)) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const diff = Math.abs(Math.atan2(Math.sin(ang - gap), Math.cos(ang - gap)));
        if (Math.abs(d - rr) < 10 && diff > 0.42) {
          const nx = dx / d;
          const ny = dy / d;
          const dot = b.vx * nx + b.vy * ny;
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
          b.x = CX + nx * (d < rr ? rr - 11 : rr + 11);
          b.y = CY + ny * (d < rr ? rr - 11 : rr + 11);
        }
      }
      if (!b.out && d > RINGS[0] + 18) {
        b.out = true;
        escaped[b.c]++;
        events.push({ t, freq: 520 + b.c * 110 });
      }
    }
    frames.push({ balls: balls.map((b) => [b.x, b.y, b.c]), escaped: [...escaped] });
  }
  return { frames, events, steps };
}

export function createEscapeRenderer(opts = {}) {
  const sim = simulateEscape(opts);
  const speed = opts.speed || 1;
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
    ctx.fillStyle = '#09090d';
    ctx.fillRect(0, 0, W, H);

    RINGS.forEach((rr, ri) => {
      const gap = t * (1.2 + ri * 0.3) * speed * (ri % 2 ? -1 : 1);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(CX, CY, rr, gap + 0.42, gap + Math.PI * 2 - 0.42);
      ctx.stroke();
    });

    const f = sim.frames[frameAt(t)];
    for (const [x, y, c] of f.balls) {
      ctx.fillStyle = COLORS[c].c;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    outlined(ctx, 'WHICH COLOR ESCAPES?', W / 2, 160, 40, 9);
    COLORS.forEach((col, i) => {
      const x = 135 + i * 150;
      outlined(ctx, `${col.name}: ${f.escaped[i]}`, x, 1080, 22, 6, col.c);
    });
  }

  return { timeline: { events: sim.events, duration: DURATION }, draw, duration: DURATION };
}
