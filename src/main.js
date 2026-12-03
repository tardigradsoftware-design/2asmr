// src/main.js — browser preview player (no rendering, plays the scene live).

import { W, H, DURATION, createRenderer } from './scene.js';
import { FRUITS, fruitPixels } from './fruits.js';
import { renderAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const font = new FontFace('FruitTitle', 'url(../assets/fonts/LilitaOne-Regular.ttf)');
await font.load();
document.fonts.add(font);

const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const renderers = {};
function rendererFor(id) {
  if (!renderers[id]) {
    const f = FRUITS[id];
    renderers[id] = createRenderer({ ...f, rgba: fruitPixels(f) }, { makeCanvas });
  }
  return renderers[id];
}

// ---- state ---------------------------------------------------------------

const params = new URLSearchParams(location.search);
let fruitId = FRUITS[params.get('fruit')] ? params.get('fruit') : 'strawberry';
let renderer = rendererFor(fruitId);
let t = Math.min(DURATION, Math.max(0, Number(params.get('t')) || 0));
let playing = false;
let loop = true;
let actx = null;
let gain = null;
let buffer = null;
let source = null;
let startedAt = 0;

// ---- audio ---------------------------------------------------------------

function ensureAudio() {
  if (actx) return;
  actx = new (window.AudioContext || window.webkitAudioContext)();
  gain = actx.createGain();
  gain.connect(actx.destination);
  const a = renderAudio(renderer.timeline, 44100);
  buffer = actx.createBuffer(2, a.left.length, a.sampleRate);
  buffer.copyToChannel(a.left, 0);
  buffer.copyToChannel(a.right, 1);
}

function stopSource() {
  if (!source) return;
  try {
    source.stop();
  } catch {
    /* already stopped */
  }
  source.disconnect();
  source = null;
}

function play() {
  ensureAudio();
  if (actx.state === 'suspended') actx.resume();
  if (t >= DURATION - 0.02) t = 0;
  stopSource();
  source = actx.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  source.start(0, t);
  startedAt = actx.currentTime - t;
  playing = true;
  syncUi();
}

function pause() {
  stopSource();
  playing = false;
  syncUi();
}

function seek(to) {
  t = Math.min(DURATION, Math.max(0, to));
  if (playing) play();
}

// ---- ui ------------------------------------------------------------------

const ui = {
  toggle: $('toggle'),
  restart: $('restart'),
  seek: $('seek'),
  time: $('time'),
  loop: $('loop'),
  mute: $('mute'),
  fruit: $('fruit'),
  big: $('big'),
};

for (const f of Object.values(FRUITS)) {
  const o = document.createElement('option');
  o.value = f.id;
  o.textContent = f.label;
  ui.fruit.append(o);
}
ui.fruit.value = fruitId;

function syncUi() {
  ui.toggle.textContent = playing ? 'Duraklat' : 'Oynat';
  ui.big.classList.toggle('hidden', playing);
  ui.big.textContent = t >= DURATION - 0.02 ? '↺' : '▶';
}

const toggle = () => (playing ? pause() : play());
ui.toggle.addEventListener('click', toggle);
ui.big.addEventListener('click', toggle);
canvas.addEventListener('click', toggle);
ui.restart.addEventListener('click', () => {
  t = 0;
  play();
});
ui.seek.addEventListener('input', () => seek(Number(ui.seek.value)));
ui.loop.addEventListener('change', () => {
  loop = ui.loop.checked;
});
ui.mute.addEventListener('change', () => {
  if (gain) gain.gain.value = ui.mute.checked ? 0 : 1;
});
ui.fruit.addEventListener('change', () => {
  fruitId = ui.fruit.value;
  renderer = rendererFor(fruitId);
  buffer = null; // audio is rebuilt for the new fruit on next play
  if (actx) {
    actx.close();
    actx = null;
    gain = null;
    source = null;
    playing = false;
  }
  t = 0;
  syncUi();
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    toggle();
  }
});

// ---- loop ----------------------------------------------------------------

function frame() {
  if (playing) {
    t = actx.currentTime - startedAt;
    if (t >= DURATION) {
      if (loop) {
        t = 0;
        play();
      } else {
        t = DURATION;
        pause();
      }
    }
  }
  renderer.draw(ctx, t);
  if (document.activeElement !== ui.seek) ui.seek.value = String(t);
  ui.time.textContent = `${t.toFixed(1)} / ${DURATION.toFixed(1)}`;
  requestAnimationFrame(frame);
}

syncUi();
requestAnimationFrame(frame);
