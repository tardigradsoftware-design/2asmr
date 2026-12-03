// tools/render.mjs — final MP4 render (only run when the preview is approved).
// Usage: node tools/render.mjs [--fruit strawberry] [--out out/pixel-fruit-strawberry.mp4]

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { W, H, FPS, DURATION, createRenderer } from '../src/scene.js';
import { FRUITS, fruitPixels } from '../src/fruits.js';
import { renderAudio, encodeWav } from '../src/audio.js';
import { findFfmpeg } from './ffmpeg.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};

const fruitId = arg('fruit', 'strawberry');
const outFile = path.resolve(ROOT, arg('out', `out/pixel-fruit-${fruitId}.mp4`));
const outDir = path.dirname(outFile);
await mkdir(outDir, { recursive: true });

GlobalFonts.registerFromPath(path.join(ROOT, 'assets/fonts/LilitaOne-Regular.ttf'), 'FruitTitle');
const fruit = FRUITS[fruitId];
const renderer = createRenderer({ ...fruit, rgba: fruitPixels(fruit) }, { makeCanvas: createCanvas });

// audio
const wavFile = path.join(outDir, `.${fruitId}-audio.wav`);
await writeFile(wavFile, encodeWav(renderAudio(renderer.timeline, 44100)));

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
