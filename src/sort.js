// src/sort.js — "Satisfying Color Sort" 60 bars sorting into rainbow order.
export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 22;

const N = 60;

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateSort() {
  const rnd = mulberry32(9090);
  const arr = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const frames = [[...arr]];
  const events = [];
  // bubble/insertion style steps
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N - i - 1; j++) {
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        frames.push([...arr]);
      }
    }
  }
  for (let i = 0; i < frames.length; i += Math.max(1, Math.floor(frames.length / 120))) {
    const t = (i / frames.length) * (DURATION - 1.5);
    events.push({ t, freq: 240 + (i / frames.length) * 600 });
  }
  return { frames, events };
}

export function createSortRenderer() {
  const sim = simulateSort();
  const bx = 60, bw = 600, barW = bw / N;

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
    ctx.fillStyle = '#0a0a0e';
    ctx.fillRect(0, 0, W, H);

    const idx = Math.min(sim.frames.length - 1, Math.floor((t / (DURATION - 1.5)) * sim.frames.length));
    const arr = sim.frames[idx];
    for (let i = 0; i < N; i++) {
      const v = arr[i];
      const h = 80 + (v / N) * 520;
      ctx.fillStyle = `hsl(${(v / N) * 320}, 90%, 58%)`;
      ctx.fillRect(bx + i * barW, 920 - h, barW - 1.5, h);
    }

    outlined(ctx, 'SATISFYING SORT', W / 2, 180, 48, 10);
    const pct = Math.min(100, Math.round((idx / (sim.frames.length - 1)) * 100));
    outlined(ctx, `${pct}%`, W / 2, 1080, 56, 11);
  }

  return { timeline: { events: sim.events, duration: DURATION }, draw, duration: DURATION };
}
