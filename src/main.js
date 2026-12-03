// src/main.js — hub: hash router + per-game controllers.
// Each game has its own page, canvas, transport and settings panel.

import { W as FW, H as FH, DURATION as FRUIT_DUR, createRenderer } from './scene.js';
import { FRUITS, fruitPixels } from './fruits.js';
import { renderAudio, renderPopAudio, encodeWav } from './audio.js';
import { DURATION as PRESS_DUR, createPressRenderer } from './press.js';
import { DURATION as WAR_DUR, createWarRenderer } from './war.js';
import { DURATION as SPIN_DUR, createSpinRenderer } from './spin.js';
import { DURATION as PLANETS_DUR, createPlanetsRenderer } from './planets.js';
import { DURATION as CUTS_DUR, createCutsRenderer } from './cuts.js';
import { DURATION as BOUNCE_DUR, createBounceRenderer } from './bounce.js';
import { DURATION as ESCAPE_DUR, createEscapeRenderer } from './escape.js';
import { DURATION as TERR_DUR, createTerritoryRenderer } from './territory.js';
import { DURATION as FLAG_DUR, createFlagRenderer } from './flag.js';
import { DURATION as SORT_DUR, createSortRenderer } from './sort.js';

const $ = (id) => document.getElementById(id);
const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const font = new FontFace('FruitTitle', 'url(../assets/fonts/LilitaOne-Regular.ttf)');
await font.load();
document.fonts.add(font);

// ---- generic controller -------------------------------------------------

function makeController({ canvasId, bigId, toggleId, restartId, seekId, timeId, loopId, muteId, duration, build }) {
  const canvas = $(canvasId);
  const ctx = canvas.getContext('2d');
  const ui = {
    big: $(bigId),
    toggle: $(toggleId),
    restart: $(restartId),
    seek: $(seekId),
    time: $(timeId),
    loop: $(loopId),
    mute: $(muteId),
  };
  ui.seek.max = String(duration);

  let renderer = build();
  let t = 0;
  let playing = false;
  let actx = null;
  let gain = null;
  let source = null;
  let startedAt = 0;

  function rebuild() {
    renderer = build();
    t = 0;
    if (actx) {
      actx.close();
      actx = null;
      gain = null;
      source = null;
      playing = false;
    }
    syncUi();
  }

  function ensureAudio() {
    if (actx) return;
    actx = new (window.AudioContext || window.webkitAudioContext)();
    gain = actx.createGain();
    gain.connect(actx.destination);
    const a = renderer.audio;
    const buffer = actx.createBuffer(2, a.left.length, a.sampleRate);
    buffer.copyToChannel(a.left, 0);
    buffer.copyToChannel(a.right, 1);
    actx._buffer = buffer;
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
    if (t >= duration - 0.02) t = 0;
    stopSource();
    source = actx.createBufferSource();
    source.buffer = actx._buffer;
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
    t = Math.min(duration, Math.max(0, to));
    if (playing) play();
  }

  function syncUi() {
    if (ui.toggle) ui.toggle.textContent = playing ? 'Duraklat' : 'Oynat';
    if (ui.big) {
      ui.big.classList.toggle('hidden', playing);
      ui.big.textContent = t >= duration - 0.02 ? '↺' : '▶';
    }
  }

  const toggle = () => (playing ? pause() : play());
  ui.toggle?.addEventListener('click', toggle);
  ui.big?.addEventListener('click', toggle);
  canvas.addEventListener('click', toggle);
  ui.restart?.addEventListener('click', () => {
    t = 0;
    play();
  });
  ui.seek?.addEventListener('input', () => seek(Number(ui.seek.value)));
  ui.mute?.addEventListener('change', () => {
    if (gain) gain.gain.value = ui.mute.checked ? 0 : 1;
  });
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !document.activeElement?.matches('input, select, textarea')) {
      e.preventDefault();
      toggle();
    }
  });

  function frame() {
    if (playing) {
      t = actx.currentTime - startedAt;
      if (t >= duration) {
        if (ui.loop?.checked ?? true) {
          t = 0;
          play();
        } else {
          t = duration;
          pause();
        }
      }
    }
    renderer.draw(ctx, t);
    if (document.activeElement !== ui.seek) ui.seek.value = String(t);
    ui.time.textContent = `${t.toFixed(1)} / ${duration.toFixed(1)}`;
  }

  return { rebuild, frame, syncUi };
}

// ---- fruit --------------------------------------------------------------

const fruitSelect = $('fruit-select');
for (const f of Object.values(FRUITS)) {
  const o = document.createElement('option');
  o.value = f.id;
  o.textContent = f.label;
  fruitSelect.append(o);
}

function fruitOpts() {
  return {
    bg: $('fruit-bg').value,
    knife: $('fruit-knife').value,
    speed: Number($('fruit-speed').value),
    title: [$('fruit-title1').value, $('fruit-title2').value],
    showCounter: $('fruit-counter').checked,
  };
}

function buildFruit() {
  const f = FRUITS[fruitSelect.value] || FRUITS.strawberry;
  const r = createRenderer({ ...f, rgba: fruitPixels(f) }, { makeCanvas }, fruitOpts());
  r.audio = renderAudio(r.timeline, 44100);
  return r;
}

const fruitCtl = makeController({
  canvasId: 'stage-fruit',
  bigId: 'big-fruit',
  toggleId: 'toggle-fruit',
  restartId: 'restart-fruit',
  seekId: 'seek-fruit',
  timeId: 'time-fruit',
  loopId: 'loop-fruit',
  muteId: 'mute-fruit',
  duration: FRUIT_DUR,
  build: buildFruit,
});

for (const id of ['fruit-bg', 'fruit-knife', 'fruit-title1', 'fruit-title2', 'fruit-counter']) {
  $(id).addEventListener('change', () => fruitCtl.rebuild());
}
$('fruit-speed').addEventListener('input', () => {
  $('fruit-speed-val').textContent = `${Number($('fruit-speed').value).toFixed(1)}x`;
});
$('fruit-speed').addEventListener('change', () => fruitCtl.rebuild());
fruitSelect.addEventListener('change', () => fruitCtl.rebuild());

// ---- press --------------------------------------------------------------

function pressOpts() {
  return {
    split: Number($('press-split').value),
    theme: $('press-theme').value,
    bg: $('press-bg').value,
    pressColor: $('press-color').value,
    speed: Number($('press-speed').value),
    title: [$('press-title1').value, $('press-title2').value],
  };
}

function buildPress() {
  const r = createPressRenderer(pressOpts());
  const events = [];
  let lastT = -1;
  for (const e of r.timeline.events) {
    if (e.t - lastT < 0.05) continue; // throttle: max ~20 pops/sec
    lastT = e.t;
    events.push({ t: e.t, pan: e.pan, base: 90 + e.r * 2 });
  }
  r.audio = renderPopAudio(events, PRESS_DUR, 44100);
  return r;
}

const pressCtl = makeController({
  canvasId: 'stage-press',
  bigId: 'big-press',
  toggleId: 'toggle-press',
  restartId: 'restart-press',
  seekId: 'seek-press',
  timeId: 'time-press',
  loopId: 'loop-press',
  muteId: 'mute-press',
  duration: PRESS_DUR,
  build: buildPress,
});

for (const id of ['press-split', 'press-theme', 'press-bg', 'press-color', 'press-title1', 'press-title2']) {
  $(id).addEventListener('change', () => pressCtl.rebuild());
}
$('press-speed').addEventListener('input', () => {
  $('press-speed-val').textContent = `${Number($('press-speed').value).toFixed(1)}x`;
});
$('press-speed').addEventListener('change', () => pressCtl.rebuild());

// ---- war ----------------------------------------------------------------

function warOpts() {
  return {
    theme: $('war-theme').value,
    count: Number($('war-count').value),
    bg: $('war-bg').value,
    speed: Number($('war-speed').value),
    title: [$('war-title1').value, $('war-title2').value],
  };
}

function buildWar() {
  const r = createWarRenderer(warOpts());
  const events = r.timeline.shots.map((s, i) => ({
    t: s.t,
    pan: Math.cos(-Math.PI / 2 + (s.who / warOpts().count) * Math.PI * 2) * 0.8,
    base: 700 + (i % 5) * 120,
  }));
  r.audio = renderPopAudio(events, WAR_DUR, 44100);
  return r;
}

const warCtl = makeController({
  canvasId: 'stage-war',
  bigId: 'big-war',
  toggleId: 'toggle-war',
  restartId: 'restart-war',
  seekId: 'seek-war',
  timeId: 'time-war',
  loopId: 'loop-war',
  muteId: 'mute-war',
  duration: WAR_DUR,
  build: buildWar,
});

for (const id of ['war-theme', 'war-count', 'war-bg', 'war-title1', 'war-title2']) {
  $(id).addEventListener('change', () => warCtl.rebuild());
}
$('war-speed').addEventListener('input', () => {
  $('war-speed-val').textContent = `${Number($('war-speed').value).toFixed(1)}x`;
});
$('war-speed').addEventListener('change', () => warCtl.rebuild());

// ---- router -------------------------------------------------------------

const pages = {
  fruit: $('page-fruit'),
  press: $('page-press'),
  war: $('page-war'),
  spin: document.querySelector('[data-page="spin"]'),
  planets: document.querySelector('[data-page="planets"]'),
  cuts: document.querySelector('[data-page="cuts"]'),
  bounce: document.querySelector('[data-page="bounce"]'),
  escape: document.querySelector('[data-page="escape"]'),
  territory: document.querySelector('[data-page="territory"]'),
  flag: document.querySelector('[data-page="flag"]'),
  sort: document.querySelector('[data-page="sort"]'),
};
// ---- spin ---------------------------------------------------------------

const spinCtl = makeController({
  canvasId: 'c-spin',
  toggleId: 'play-spin',
  seekId: 'scrub-spin',
  timeId: 'time-spin',
  muteId: 'mute-spin',
  duration: SPIN_DUR,
  build: () => {
    const r = createSpinRenderer({
      bg: $('s-bg').value,
      speed: Number($('s-speed').value),
      title: [$('s-title').value, ''],
    });
    const events = [];
    let lastT = -1;
    for (const e of r.timeline.events) {
      if (e.t - lastT >= 0.05) { events.push({ t: e.t, freq: 520 }); lastT = e.t; }
    }
    return {
      draw: r.draw,
      audio: (sr) => renderPopAudio(events, SPIN_DUR, sr),
    };
  },
});
for (const id of ['s-bg', 's-speed', 's-title']) $(id).addEventListener('change', () => spinCtl.rebuild());

// ---- planets ------------------------------------------------------------

const planetsCtl = makeController({
  canvasId: 'c-planets',
  toggleId: 'play-planets',
  seekId: 'scrub-planets',
  timeId: 'time-planets',
  muteId: 'mute-planets',
  duration: PLANETS_DUR,
  build: () => {
    const r = createPlanetsRenderer({
      bg: $('pl-bg').value,
      speed: Number($('pl-speed').value),
    });
    const events = r.timeline.drops.map((d) => ({ t: d.t + 0.5, freq: 260 + d.i * 35 }));
    return {
      draw: r.draw,
      audio: (sr) => renderPopAudio(events, PLANETS_DUR, sr),
    };
  },
});
for (const id of ['pl-bg', 'pl-speed']) $(id).addEventListener('change', () => planetsCtl.rebuild());

// ---- cuts ---------------------------------------------------------------

const cutsCtl = makeController({
  canvasId: 'c-cuts',
  toggleId: 'play-cuts',
  seekId: 'scrub-cuts',
  timeId: 'time-cuts',
  muteId: 'mute-cuts',
  duration: CUTS_DUR,
  build: () => {
    const r = createCutsRenderer({
      object: $('cu-obj').value,
      target: Number($('cu-target').value),
      bg: $('cu-bg').value,
    });
    const events = [];
    for (let t = 0.06; t < CUTS_DUR - 0.3; t += 0.06) events.push({ t, freq: 800 });
    return {
      draw: r.draw,
      audio: (sr) => renderPopAudio(events, CUTS_DUR, sr),
    };
  },
});
for (const id of ['cu-obj', 'cu-target', 'cu-bg']) $(id).addEventListener('change', () => cutsCtl.rebuild());

// ---- bounce -------------------------------------------------------------
const bounceCtl = makeController({
  canvasId: 'c-bounce', toggleId: 'play-bounce', seekId: 'scrub-bounce', timeId: 'time-bounce', muteId: 'mute-bounce',
  duration: BOUNCE_DUR,
  build: () => {
    const r = createBounceRenderer({ grow: Number($('bo-grow').value) });
    return { draw: r.draw, audio: (sr) => renderPopAudio(r.timeline.events, BOUNCE_DUR, sr) };
  },
});
$('bo-grow').addEventListener('change', () => bounceCtl.rebuild());

// ---- escape -------------------------------------------------------------
const escapeCtl = makeController({
  canvasId: 'c-escape', toggleId: 'play-escape', seekId: 'scrub-escape', timeId: 'time-escape', muteId: 'mute-escape',
  duration: ESCAPE_DUR,
  build: () => {
    const r = createEscapeRenderer({ speed: Number($('es-speed').value) });
    return { draw: r.draw, audio: (sr) => renderPopAudio(r.timeline.events, ESCAPE_DUR, sr) };
  },
});
$('es-speed').addEventListener('change', () => escapeCtl.rebuild());

// ---- territory ----------------------------------------------------------
const territoryCtl = makeController({
  canvasId: 'c-territory', toggleId: 'play-territory', seekId: 'scrub-territory', timeId: 'time-territory', muteId: 'mute-territory',
  duration: TERR_DUR,
  build: () => {
    const r = createTerritoryRenderer();
    return { draw: r.draw, audio: (sr) => renderPopAudio([], TERR_DUR, sr) };
  },
});

// ---- flag ---------------------------------------------------------------
const flagCtl = makeController({
  canvasId: 'c-flag', toggleId: 'play-flag', seekId: 'scrub-flag', timeId: 'time-flag', muteId: 'mute-flag',
  duration: FLAG_DUR,
  build: () => {
    const r = createFlagRenderer({ flag: $('fl-flag').value });
    return { draw: r.draw, audio: (sr) => renderPopAudio([], FLAG_DUR, sr) };
  },
});
$('fl-flag').addEventListener('change', () => flagCtl.rebuild());

// ---- sort ---------------------------------------------------------------
const sortCtl = makeController({
  canvasId: 'c-sort', toggleId: 'play-sort', seekId: 'scrub-sort', timeId: 'time-sort', muteId: 'mute-sort',
  duration: SORT_DUR,
  build: () => {
    const r = createSortRenderer();
    return { draw: r.draw, audio: (sr) => renderPopAudio(r.timeline.events, SORT_DUR, sr) };
  },
});

const tabs = document.querySelectorAll('.tabs a');

function route() {
  const name = (location.hash.replace('#/', '') || 'fruit').split('/')[0];
  const key = pages[name] ? name : 'fruit';
  for (const [k, el] of Object.entries(pages)) el.classList.toggle('hidden', k !== key);
  for (const a of tabs) a.classList.toggle('active', a.dataset.tab === key);
  document.title = `${key} · 2ASMR`;
}

window.addEventListener('hashchange', route);
route();

// ---- loop ---------------------------------------------------------------

function frame() {
  fruitCtl.frame();
  pressCtl.frame();
  warCtl.frame();
  spinCtl.frame();
  planetsCtl.frame();
  cutsCtl.frame();
  bounceCtl.frame();
  escapeCtl.frame();
  territoryCtl.frame();
  flagCtl.frame();
  sortCtl.frame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
