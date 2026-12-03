// src/war.js — "Who Wins?" line-war scene.
// Deterministic: all shots are precomputed from a seeded RNG.

export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

const CX = 360;
const CY = 620;
const R = 250;

export const WAR_THEMES = {
  countries: [
    { name: 'BRAZIL', emoji: 'BRA', color: '#ffd23f' },
    { name: 'MEXICO', emoji: 'MEX', color: '#ff4dd8' },
    { name: 'ENGLAND', emoji: 'ENG', color: '#b388ff' },
    { name: 'ARGENTINA', emoji: 'ARG', color: '#4dc9ff' },
  ],
  football: [
    { name: 'HAALAND', emoji: '9', color: '#ff4d5e' },
    { name: 'MBAPPÉ', emoji: '10', color: '#4dc9ff' },
    { name: 'RONALDO', emoji: '7', color: '#7bd88f' },
    { name: 'MESSI', emoji: '10', color: '#ffd23f' },
  ],
  fruits: [
    { name: 'STRAWBERRY', emoji: 'STR', color: '#ff4d6d' },
    { name: 'ORANGE', emoji: 'ORG', color: '#ff9f1c' },
    { name: 'WATERMELON', emoji: 'WM', color: '#2ec4b6' },
    { name: 'GRAPE', emoji: 'GRP', color: '#9b5de5' },
  ],
  colors: [
    { name: 'RED', emoji: 'R', color: '#ff4d5e' },
    { name: 'BLUE', emoji: 'B', color: '#4dc9ff' },
    { name: 'GREEN', emoji: 'G', color: '#7bd88f' },
    { name: 'GOLD', emoji: 'Y', color: '#ffd23f' },
  ],
};

const BGS = {
  black: ['#0a0a0c', '#050507'],
  navy: ['#141b36', '#0a0e22'],
  purple: ['#1e1033', '#0f0820'],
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

const TAU = Math.PI * 2;

/** Precompute shots: [{ t, who, lines: [angle,...], count }] */
export function simulateWar(opts = {}) {
  const n = opts.count || 4;
  const speed = opts.speed || 1;
  const rnd = mulberry32(4242);
  const shots = [];
  let t = 0.6;
  while (t < DURATION - 0.5) {
    const who = Math.floor(rnd() * n);
    const base = -Math.PI / 2 + (who / n) * TAU;
    const opp = base + Math.PI + (rnd() - 0.5) * 0.5;
    const count = 15 + Math.floor(rnd() * 30);
    const spread = 0.6 + rnd() * 0.8;
    const lines = [];
    for (let k = 0; k < count; k++) {
      lines.push(opp + (k / (count - 1) - 0.5) * spread);
    }
    shots.push({ t, who, lines, count });
    t += (0.22 + rnd() * 0.25) / speed;
  }
  return shots;
}

export function createWarRenderer(opts = {}) {
  const theme = WAR_THEMES[opts.theme] || WAR_THEMES.countries;
  const n = opts.count || 4;
  const fighters = theme.slice(0, n);
  const bg = BGS[opts.bg] || BGS.black;
  const title = opts.title || ['WHO WINS?', 'ROUND 1'];
  const shots = simulateWar(opts);
  const positions = fighters.map((_, i) => {
    const a = -Math.PI / 2 + (i / n) * TAU;
    return { x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R, a };
  });

  // score over time
  const scoreAt = (t) => {
    const s = fighters.map(() => 0);
    for (const sh of shots) {
      if (sh.t <= t) s[sh.who] += sh.count;
      else break;
    }
    return s;
  };

  function drawBackground(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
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

  function draw(ctx, time) {
    const t = Math.max(0, Math.min(DURATION, time));
    drawBackground(ctx);

    // ring
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(255,255,255,0.6)';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // line fans (fade after 5s)
    for (const sh of shots) {
      if (sh.t > t) break;
      const age = t - sh.t;
      if (age > 5) continue;
      const alpha = 1 - age / 5;
      const p = positions[sh.who];
      const col = fighters[sh.who].color;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
      for (const a of sh.lines) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(CX + Math.cos(a) * R, CY + Math.sin(a) * R);
        ctx.stroke();
      }
      ctx.restore();
    }

    // fighters
    fighters.forEach((f, i) => {
      const p = positions[i];
      ctx.fillStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 32, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.font = '26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.emoji, p.x, p.y + 1);
      ctx.textBaseline = 'alphabetic';
      outlined(ctx, f.name, p.x, p.y + 54, 17, 5);
    });

    // popups for recent shots
    for (const sh of shots) {
      if (sh.t > t) break;
      const age = t - sh.t;
      if (age > 0.9) continue;
      const p = positions[sh.who];
      const f = fighters[sh.who];
      ctx.save();
      ctx.globalAlpha = 1 - age / 0.9;
      outlined(ctx, `+${sh.count} LINES`, p.x, p.y - 48 - age * 30, 20, 6, f.color);
      ctx.restore();
    }

    // title
    outlined(ctx, title[0], W / 2, 150, 58, 11);
    outlined(ctx, title[1], W / 2, 205, 30, 8, '#ff4d5e');

    // scoreboard
    const scores = scoreAt(t);
    const cols = Math.min(4, n);
    const bw = 150;
    const x0 = W / 2 - ((cols - 1) * bw) / 2;
    fighters.forEach((f, i) => {
      const x = x0 + (i % cols) * bw;
      const y = 980 + Math.floor(i / cols) * 70;
      ctx.font = '22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.emoji, x - 52, y - 7);
      ctx.textBaseline = 'alphabetic';
      outlined(ctx, String(scores[i]), x - 24, y, 30, 7);
    });

    // winner reveal in the last 3 seconds
    if (t > DURATION - 3) {
      const win = scores.indexOf(Math.max(...scores));
      const w = fighters[win];
      ctx.save();
      ctx.globalAlpha = Math.min(1, (t - (DURATION - 3)) / 0.5);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      outlined(ctx, 'WINNER', W / 2, 560, 44, 9, '#ffd23f');
      outlined(ctx, `${w.name} WINS!`, W / 2, 680, 52, 10, w.color);
      outlined(ctx, `${scores[win]} LINES`, W / 2, 740, 36, 8);
      ctx.restore();
    }
  }

  return { timeline: { shots, duration: DURATION }, draw, duration: DURATION };
}
