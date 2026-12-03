// tools/render.mjs — final MP4 render (only run when the preview is approved).
// Usage:
//   node tools/render.mjs [--fruit strawberry] [--out out/pixel-fruit-strawberry.mp4]
//   node tools/render.mjs --game press [--out out/press.mp4]
//   node tools/render.mjs --game war [--out out/war.mp4]

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { findFfmpeg } from './ffmpeg.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};

const game = arg('game', 'fruit');
GlobalFonts.registerFromPath(path.join(ROOT, 'assets/fonts/LilitaOne-Regular.ttf'), 'FruitTitle');

let W, H, FPS, DURATION, renderer, audio;
let outFile;

if (game === 'press') {
  const m = await import('../src/press.js');
  ({ W, H, FPS, DURATION } = m);
  renderer = m.createPressRenderer({});
  const { renderPopAudio, encodeWav } = await import('../src/audio.js');
  const events = [];
  let lastT = -1;
  for (const e of renderer.timeline.events) {
    if (e.t - lastT < 0.05) continue;
    lastT = e.t;
    events.push({ t: e.t, pan: e.pan, base: 90 + e.r * 2 });
  }
  audio = renderPopAudio(events, DURATION, 44100);
  outFile = path.resolve(ROOT, arg('out', 'out/press.mp4'));
} else if (game === 'war') {
  const m = await import('../src/war.js');
  ({ W, H, FPS, DURATION } = m);
  renderer = m.createWarRenderer({});
  const { renderPopAudio, encodeWav } = await import('../src/audio.js');
  const events = renderer.timeline.shots.map((s, i) => ({
    t: s.t,
    pan: Math.cos(-Math.PI / 2 + (s.who / 4) * Math.PI * 2) * 0.8,
    base: 700 + (i % 5) * 120,
  }));
  audio = renderPopAudio(events, DURATION, 44100);
  outFile = path.resolve(ROOT, arg('out', 'out/war.mp4'));
} else {
  const m = await import('../src/scene.js');
  ({ W, H, FPS, DURATION } = m);
  const { FRUITS, fruitPixels } = await import('../src/fruits.js');
  const fruitId = arg('fruit', 'strawberry');
  const fruit = FRUITS[fruitId];
  renderer = m.createRenderer({ ...fruit, rgba: fruitPixels(fruit) }, { makeCanvas: createCanvas });
  const { renderAudio, encodeWav } = await import('../src/audio.js');
  audio = renderAudio(renderer.timeline, 44100);
  outFile = path.resolve(ROOT, arg('out', `out/pixel-fruit-${fruitId}.mp4`));
  var encodeWavFn = encodeWav;
  var wavName = `.${fruitId}-audio.wav`;
}

const { encodeWav } = await import('../src/audio.js');
const outDir = path.dirname(outFile);
await mkdir(outDir, { recursive: true });

// audio
const wavFile = path.join(outDir, wavName || `.${game}-audio.wav`);
await writeFile(wavFile, encodeWav(audio));

// video
const frames = Math.round(DURATION * FPS);
const ff = spawn(
  findFfmpeg(),
  [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
    '-i', wavFile,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart', '-shortest',
    outFile,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
const done = once(ff, 'close');

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
for (let f = 0; f < frames; f++) {
  renderer.draw(ctx, f / FPS);
  const data = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
  if (!ff.stdin.write(data)) await once(ff.stdin, 'drain');
  if (f % 60 === 0) process.stdout.write(`\rframe ${f}/${frames}`);
}
ff.stdin.end();
const [code] = await done;
await rm(wavFile, { force: true });
if (code !== 0) {
  console.error(`\nffmpeg exited with code ${code}`);
  process.exit(code);
}
console.log(`\nwrote ${path.relative(ROOT, outFile)}`);
