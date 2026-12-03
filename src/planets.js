// src/planets.js — "Less room. More balls." planet stacking.
// Planets drop into a flask and stack up. Deterministic timeline.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 40;

const FLASK = { cx: 360, cy: 800, r: 235, neckW: 90, neckTop: 380, neckBot: 570 };

export const PLANETS = [
  { name: 'Pluto', r: 18, color: '#d8c3a5' },
  { name: 'Moon', r: 24, color: '#b8b8b8' },
  { name: 'Mercury', r: 28, color: '#a89880' },
  { name: 'Mars', r: 34, color: '#c1613b' },
  { name: 'Venus', r: 40, color: '#e8c88a' },
  { name: 'Earth', r: 48, color: '#4d9de0' },
  { name: 'Neptune', r: 54, color: '#4b5cc4' },
  { name: 'Uranus', r: 58, color: '#9ad1d4' },
  { name: 'Saturn', r: 66, color: '#e3d3a8' },
  { name: 'Jupiter', r: 78, color: '#d8b48a' },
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

/** Precompute drop schedule + stack positions. */
export function simulatePlanets(opts = {}) {
  const speed = opts.speed || 1;
  const rnd = mulberry32(31337);
  const drops = [];
  let stackY = FLASK.cy + FLASK.r;
  let t = 0.5;
  const per = 3.4 / speed;
  PLANETS.forEach((p, i) => {
    const x = FLASK.cx + (rnd() - 0.5) * 60;
    const y = stackY - p.r;
    stackY -= p.r * 1.7;
    drops.push({ t, x, y, p, i });
    t += per;
  });
  return drops;
}

export function createPlanetsRenderer(opts = {}) {
  const bg = opts.bg === 'light' ? ['#e8e2d5', '#d8d0bf'] : ['#0a0a0c', '#050507'];
  const drops = simulatePlanets(opts);
  const total = PLANETS.length;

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

  function drawPlanet(ctx, x, y, p, i) {
    const g = ctx.createRadialGradient(x - p.r * 0.35, y - p.r * 0.35, p.r * 0.1, x, y, p.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, p.color);
    g.addColorStop(1, p.color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, p.r, 0, Math.PI * 2);
    ctx.fill();
    if (p.name === 'Saturn') {
      ctx.strokeStyle = '#c9b896';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(x, y, p.r * 1.7, p.r * 0.45, -0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // progress bar at top
    const bw = 560;
    const bx = W / 2 - bw / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, 150);
    ctx.lineTo(bx + bw, 150);
    ctx.stroke();
    let landed = 0;
    drops.forEach((d, i) => {
      if (d.t <= t) landed = i + 1;
      const x = bx + (i / (total - 1)) * bw;
      if (d.t <= t) drawPlanet(ctx, x, 150, { ...d.p, r: 16 }, i);
      else {
        ctx.fillStyle = '#2a2f45';
        ctx.beginPath();
        ctx.arc(x, 150, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x, 151);
        ctx.textBaseline = 'alphabetic';
      }
    });

    const current = drops[Math.min(landed, total - 1)];
    outlined(ctx, current ? current.p.name : '', W / 2, 220, 44, 9);

    // flask
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(255,210,63,0.5)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(FLASK.cx - FLASK.neckW / 2, FLASK.neckTop);
    ctx.lineTo(FLASK.cx - FLASK.neckW / 2, FLASK.neckBot);
    ctx.arc(FLASK.cx, FLASK.cy, FLASK.r, Math.PI, 0, true);
    ctx.lineTo(FLASK.cx + FLASK.neckW / 2, FLASK.neckTop);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // planets (falling + landed)
    for (const d of drops) {
      if (d.t > t) continue;
      const age = t - d.t;
      const fall = Math.max(0, 1 - age / 0.7);
      const y = d.y - fall * 500;
      drawPlanet(ctx, d.x, y, d.p, d.i);
    }

    outlined(ctx, `${landed} / ${total}`, W / 2, 1120, 54, 11);
  }

  return { timeline: { drops, duration: DURATION }, draw, duration: DURATION };
}
