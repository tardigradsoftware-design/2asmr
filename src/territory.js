// src/territory.js — "4-Color Territory War" cellular expansion.
export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 30;

const N = 40;
const BOARD = { x: 80, y: 340, size: 560 };
const COLORS = ['#ff4d5e', '#4dc9ff', '#ffd23f', '#7bd88f'];
const NAMES = ['RED', 'BLUE', 'GOLD', 'GREEN'];

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateTerritory() {
  const rnd = mulberry32(4242);
  let grid = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      grid[y * N + x] = (y < N / 2 ? 0 : 2) + (x < N / 2 ? 0 : 1);
    }
  }
  const steps = 180;
  const frames = [new Uint8Array(grid)];
  const counts = [];
  for (let s = 0; s < steps; s++) {
    const next = new Uint8Array(grid);
    for (let k = 0; k < 220; k++) {
      const x = Math.floor(rnd() * N);
      const y = Math.floor(rnd() * N);
      const nx = Math.max(0, Math.min(N - 1, x + Math.floor(rnd() * 3) - 1));
      const ny = Math.max(0, Math.min(N - 1, y + Math.floor(rnd() * 3) - 1));
      next[ny * N + nx] = grid[y * N + x];
    }
    grid = next;
    frames.push(new Uint8Array(grid));
    const c = [0, 0, 0, 0];
    for (let i = 0; i < grid.length; i++) c[grid[i]]++;
    counts.push(c);
  }
  return { frames, counts, steps };
}

export function createTerritoryRenderer() {
  const sim = simulateTerritory();
  const cell = BOARD.size / N;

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
    const idx = Math.min(sim.steps, Math.floor((t / DURATION) * sim.steps));
    ctx.fillStyle = '#0d0d12';
    ctx.fillRect(0, 0, W, H);

    const g = sim.frames[idx];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        ctx.fillStyle = COLORS[g[y * N + x]];
        ctx.fillRect(BOARD.x + x * cell, BOARD.y + y * cell, cell + 0.5, cell + 0.5);
      }
    }

    const c = sim.counts[Math.min(sim.counts.length - 1, idx)] || [400, 400, 400, 400];
    outlined(ctx, 'TERRITORY WAR', W / 2, 160, 48, 10);
    NAMES.forEach((n, i) => {
      const pct = Math.round((c[i] / (N * N)) * 100);
      outlined(ctx, `${n} ${pct}%`, 135 + i * 150, 1050, 22, 6, COLORS[i]);
    });
  }

  return { timeline: { duration: DURATION }, draw, duration: DURATION };
}
