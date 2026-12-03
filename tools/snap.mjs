// tools/snap.mjs — draw a few frames to PNG for a quick visual check.
// Usage: node tools/snap.mjs [--fruit strawberry] [--times 0.5,4,9,19] [--out out/snap]

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { W, H, createRenderer } from '../src/scene.js';
import { FRUITS, fruitPixels } from '../src/fruits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};

const fruitId = arg('fruit', 'strawberry');
const times = arg('times', '0.5,2,5,9,13,17,19.6').split(',').map(Number);
const outDir = path.resolve(ROOT, arg('out', 'out/snap'));

GlobalFonts.registerFromPath(path.join(ROOT, 'assets/fonts/LilitaOne-Regular.ttf'), 'FruitTitle');
const fruit = FRUITS[fruitId];
const renderer = createRenderer({ ...fruit, rgba: fruitPixels(fruit) }, { makeCanvas: createCanvas });
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

await mkdir(outDir, { recursive: true });
const scale = 0.5;
const cols = Math.min(times.length, 4);
const rows = Math.ceil(times.length / cols);
const sheet = createCanvas(cols * W * scale + (cols - 1) * 8, rows * H * scale + (rows - 1) * 8);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#111';
sctx.fillRect(0, 0, sheet.width, sheet.height);

times.forEach((t, i) => {
  renderer.draw(ctx, t);
  const png = canvas.toBuffer('image/png');
  writeFile(path.join(outDir, `${fruitId}-${t.toFixed(2)}.png`), png);
  sctx.drawImage(canvas, (i % cols) * (W * scale + 8), Math.floor(i / cols) * (H * scale + 8), W * scale, H * scale);
});
await writeFile(path.join(outDir, `${fruitId}-sheet.png`), sheet.toBuffer('image/png'));

const tl = renderer.timeline;
console.log(`cuts: ${tl.cuts.length}, outro starts at ${tl.outroStart.toFixed(2)}s`);
console.log(`first cut ${tl.cuts[0].d.toFixed(3)}s, last cut ${tl.cuts.at(-1).d.toFixed(3)}s`);
console.log(`sheet: ${path.relative(ROOT, path.join(outDir, `${fruitId}-sheet.png`))}`);
