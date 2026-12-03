# 2asmr — Pixel Fruit shorts

"Can you guess the fruit?" — a knife cuts a pixel canvas from 1×1 to 64×64
(126 cuts, 4,096 pixels) in 20 s, 720×1280 @ 30 fps.

One scene module (`src/scene.js`) drives both the live browser preview and the
final MP4 render, and the soundtrack is synthesised from the same cut timeline
(`src/audio.js`), so preview and render match.

## Preview (no render)

```bash
npm install
npm run preview        # http://0.0.0.0:5173/
```

## Render (only after the preview is approved)

```bash
npm run render -- --fruit strawberry     # out/pixel-fruit-strawberry.mp4
```

Needs ffmpeg (`FFMPEG_PATH`, system `ffmpeg`, or `pip install imageio-ffmpeg`).

## Fruits

`assets/fruit-src/*.png` → `npm run fruit` (needs Pillow + numpy) → `src/fruits.js`.
