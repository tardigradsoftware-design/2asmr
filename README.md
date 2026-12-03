# 2asmr — Rahatlatıcı shorts hub

Tek HTML hub (`src/index.html`), her oyun kendi sayfasında + kendi ayarlarıyla:

- **Pixel Fruit** (`src/scene.js`) — bıçak piksel tuvali 1×1→64×64 kesiyor (20 sn)
- **Pres Top** (`src/press.js`) — pres topu eziyor, her top 3'e bölünüyor (30 sn)
- **Kim Kazanır?** (`src/war.js`) — dairede çizgi savaşı, skor sayacı (30 sn)

Her sahne deterministik: tarayıcı önizlemesi ile MP4 render birebir aynı.
Sesler de aynı zaman çizgisinden sentezleniyor (`src/audio.js`).

## Preview (no render)

```bash
npm install
npm run preview        # http://0.0.0.0:5173/
```

## Render (only after the preview is approved)

```bash
npm run render -- --fruit strawberry     # out/pixel-fruit-strawberry.mp4
npm run render -- --game press           # out/press.mp4
npm run render -- --game war             # out/war.mp4
```

Needs ffmpeg (`FFMPEG_PATH`, system `ffmpeg`, or `pip install imageio-ffmpeg`).

## Fruits

`assets/fruit-src/*.png` → `npm run fruit` (needs Pillow + numpy) → `src/fruits.js`.
