// src/flag.js — "Guess the Flag" 1x1 -> 32x32 pixel reveal.
export const W = 720;
export const H = 1280;
export const FPS = 30;
export const DURATION = 18;

const FLAGS = {
  tr: { name: 'TURKEY', draw: (ctx, x, y, w, h) => {
    ctx.fillStyle = '#e30a17'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w * 0.42, y + h / 2, h * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e30a17';
    ctx.beginPath(); ctx.arc(x + w * 0.48, y + h / 2, h * 0.2, 0, Math.PI * 2); ctx.fill();
  }},
  fr: { name: 'FRANCE', draw: (ctx, x, y, w, h) => {
    ctx.fillStyle = '#0055a4'; ctx.fillRect(x, y, w / 3, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + w / 3, y, w / 3, h);
    ctx.fillStyle = '#ef4135'; ctx.fillRect(x + (2 * w) / 3, y, w / 3, h);
  }},
  jp: { name: 'JAPAN', draw: (ctx, x, y, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#bc002d';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, h * 0.3, 0, Math.PI * 2); ctx.fill();
  }},
  br: { name: 'BRAZIL', draw: (ctx, x, y, w, h) => {
    ctx.fillStyle = '#009c3b'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffdf00';
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h * 0.12); ctx.lineTo(x + w * 0.88, y + h / 2);
    ctx.lineTo(x + w / 2, y + h * 0.88); ctx.lineTo(x + w * 0.12, y + h / 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#002776';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, h * 0.18, 0, Math.PI * 2); ctx.fill();
  }},
};

export function createFlagRenderer(opts = {}) {
  const f = FLAGS[opts.flag] || FLAGS.tr;
  const BX = 80, BY = 420, BW = 560, BH = 370;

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
    ctx.fillStyle = '#141622';
    ctx.fillRect(0, 0, W, H);

    const stage = Math.min(5, Math.floor((t / (DURATION - 3)) * 5));
    const n = 2 ** stage; // 1, 2, 4, 8, 16, 32

    ctx.save();
    f.draw(ctx, BX, BY, BW, BH);
    // pixelation overlay grid
    if (stage < 5) {
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = Math.max(1, 6 - stage);
      for (let i = 1; i < n; i++) {
        ctx.beginPath(); ctx.moveTo(BX + (BW * i) / n, BY); ctx.lineTo(BX + (BW * i) / n, BY + BH); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(BX, BY + (BH * i) / n); ctx.lineTo(BX + BW, BY + (BH * i) / n); ctx.stroke();
      }
    }
    ctx.restore();

    outlined(ctx, 'GUESS THE FLAG!', W / 2, 180, 48, 10);
    outlined(ctx, `${n} x ${n}`, W / 2, 920, 44, 9);
    if (t > DURATION - 3) {
      outlined(ctx, f.name, W / 2, 1060, 56, 11, '#ffd23f');
    }
  }

  return { timeline: { duration: DURATION }, draw, duration: DURATION };
}
