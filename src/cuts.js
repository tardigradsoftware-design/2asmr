// src/cuts.js — "10,000 cuts" object slicing.
// A big circle accumulates knife lines; the counter races to the target.
// Deterministic: seeded lines, counter is a pure function of time.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

const CX = 360;
const CY = 620;
const R = 240;

export const CUT_OBJECTS = {
  onion: { name: 'Onion', base: '#a03050', dark: '#5e1a2e', line: '#f5e6d3' },
  apple: { name: 'Apple', base: '#c0392b', dark: '#7b241c', line: '#f9e79f' },
  orange: { name: 'Orange', base: '#e67e22', dark: '#935116', line: '#fdebd0' },
  watermelon: { name: 'Watermelon', base: '#27ae60', dark: '#145a32', line: '#f1948a' },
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

export function createCutsRenderer(opts = {}) {
  const target = opts.target || 10000;
  const obj = CUT_OBJECTS[opts.object] || CUT_OBJECTS.onion;
  const bg = opts.bg === 'light' ? ['#e8e2d5', '#d8d0bf'] : ['#14101c', '#0a0812'];
  const title = opts.title || [`${target.toLocaleString('en-US')} Cuts`, obj.name];

  // seeded cut lines: angle + offset
  const rnd = mulberry32(8080);
  const lines = [];
  for (let i = 0; i < 1200; i++) {
    lines.push({ a: rnd() * Math.PI, o: (rnd() - 0.5) * R * 1.6 });
  }

  const counterAt = (t) => Math.floor((t / DURATION) * target);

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

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // object
    const og = ctx.createRadialGradient(CX - 60, CY - 60, 40, CX, CY, R);
    og.addColorStop(0, obj.base);
    og.addColorStop(1, obj.dark);
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.fill();

    // cut lines (clip to circle)
    const n = counterAt(t);
    const shown = Math.min(lines.length, Math.floor(n / (target / lines.length)));
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = obj.line;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < shown; i++) {
      const { a, o } = lines[i];
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      const px = -ny;
      const py = nx;
      const cx = CX + nx * o;
      const cy = CY + ny * o;
      ctx.beginPath();
      ctx.moveTo(cx - px * R, cy - py * R);
      ctx.lineTo(cx + px * R, cy + py * R);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // knife at current cut
    if (t < DURATION - 0.3) {
      const cur = lines[Math.min(lines.length - 1, shown)];
      const nx = Math.cos(cur.a);
      const ny = Math.sin(cur.a);
      const kx = CX + nx * cur.o;
      const ky = CY + ny * cur.o;
      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(cur.a + Math.PI / 2);
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath();
      ctx.moveTo(-6, -90);
      ctx.lineTo(6, -90);
      ctx.lineTo(6, -10);
      ctx.quadraticCurveTo(0, 0, -6, -10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#141416';
      ctx.fillRect(-5, -150, 10, 60);
      ctx.restore();
    }

    outlined(ctx, title[0], W / 2, 150, 56, 11);
    outlined(ctx, `${n.toLocaleString('en-US')} / ${target.toLocaleString('en-US')}`, W / 2, 215, 34, 8);
    outlined(ctx, title[1], W / 2, 1120, 44, 9);
  }

  return { timeline: { duration: DURATION }, draw, duration: DURATION };
}
