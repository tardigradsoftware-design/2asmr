// src/audio.js
// Procedural ASMR soundtrack. Pure function of the cut timeline, so the
// browser preview and the final render play exactly the same audio.

import { DURATION, BOARD } from './scene.js';

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param tl  timeline from buildTimeline()
 * @returns   { sampleRate, left: Float32Array, right: Float32Array }
 */
export function renderAudio(tl, sampleRate = 44100) {
  const sr = sampleRate;
  const total = Math.ceil(DURATION * sr);
  const L = new Float32Array(total);
  const R = new Float32Array(total);
  const rnd = mulberry32(20241203);

  // 1) quiet room tone
  let brown = 0;
  for (let i = 0; i < total; i++) {
    const white = rnd() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    const v = brown * 0.12 + white * 0.0011;
    L[i] += v;
    R[i] += v * 0.92 + white * 0.0003;
  }

  // 2) one slice + one soft thunk per cut
  for (const c of tl.cuts) {
    const slow = Math.min(1, c.d / 0.35); // 1 = deliberate, 0 = rapid
    const pan =
      c.orient === 'V' ? (c.pos / BOARD.size - 0.5) * 1.3 : (c.pos / BOARD.size - 0.5) * 0.9;
    const gl = Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((pan + 1) * Math.PI) / 4);

    const s0 = Math.floor(c.ts * sr);
    const len = Math.max(1, Math.floor(c.te * sr) - s0);
    const tail = Math.floor(0.05 * sr);
    const amp = 0.12 + 0.1 * slow;
    let low = 0;
    let band = 0;
    for (let i = 0; i < len + tail; i++) {
      const u = i / len;
      const fc = 4600 - 2400 * Math.min(1, u);
      const f = 2 * Math.sin((Math.PI * fc) / sr);
      const q = 1 / 1.4;
      low += f * band;
      const high = rnd() * 2 - 1 - low - q * band;
      band += f * high;
      let env;
      if (i < len) env = Math.min(1, i / (0.004 * sr)) * (0.55 + 0.45 * Math.min(1, u * 1.5));
      else env = Math.exp(-(i - len) / (0.012 * sr));
      const v = band * env * amp * 1.6;
      const idx = s0 + i;
      if (idx < total) {
        L[idx] += v * gl;
        R[idx] += v * gr;
      }
    }

    const t0 = s0 + len;
    const thLen = Math.floor(0.12 * sr);
    let ph = 0;
    for (let i = 0; i < thLen; i++) {
      const tt = i / sr;
      ph += (2 * Math.PI * (85 + 95 * Math.exp(-tt / 0.018))) / sr;
      const env = Math.exp(-tt / 0.03);
      const clickLen = 0.003 * sr;
      const click = i < clickLen ? (rnd() * 2 - 1) * 0.5 * (1 - i / clickLen) : 0;
      const v = Math.sin(ph) * env * (0.15 + 0.09 * slow) + click * 0.1;
      const idx = t0 + i;
      if (idx < total) {
        L[idx] += v * gl;
        R[idx] += v * gr;
      }
    }
  }

  // 3) knife entrance whoosh
  {
    const start = Math.floor((tl.introEnd - 0.6) * sr);
    const len = Math.floor(0.62 * sr);
    let low = 0;
    let band = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const fc = 500 + 2200 * u;
      const f = 2 * Math.sin((Math.PI * fc) / sr);
      low += f * band;
      const high = rnd() * 2 - 1 - low - (1 / 2.2) * band;
      band += f * high;
      const v = band * Math.pow(Math.sin(Math.PI * u), 2) * 0.085;
      L[start + i] += v * 0.9;
      R[start + i] += v;
    }
  }

  // 4) reveal: soft pad + bell arpeggio
  {
    const base = tl.outroStart + 0.12;
    const pad = [261.63, 329.63, 392.0];
    const padStart = Math.floor(base * sr);
    const padLen = Math.floor(2.2 * sr);
    for (let i = 0; i < padLen && padStart + i < total; i++) {
      const tt = i / sr;
      const env = Math.min(1, tt / 0.35) * Math.exp(-tt / 0.9);
      let v = 0;
      for (const f of pad) v += Math.sin(2 * Math.PI * f * tt);
      v *= env * 0.022;
      L[padStart + i] += v;
      R[padStart + i] += v;
    }
    const bells = [1046.5, 1318.51, 1567.98, 2093.0];
    bells.forEach((f, n) => {
      const start = Math.floor((base + 0.1 + n * 0.085) * sr);
      const len = Math.floor(1.3 * sr);
      const pan = (n - 1.5) * 0.25;
      const gl = Math.cos(((pan + 1) * Math.PI) / 4);
      const gr = Math.sin(((pan + 1) * Math.PI) / 4);
      for (let i = 0; i < len && start + i < total; i++) {
        const tt = i / sr;
        const env = Math.min(1, tt / 0.003) * Math.exp(-tt / 0.32);
        const v =
          (Math.sin(2 * Math.PI * f * tt) +
            0.3 * Math.sin(2 * Math.PI * 2 * f * tt) +
            0.1 * Math.sin(2 * Math.PI * 3.01 * f * tt)) *
          env *
          0.075;
        L[start + i] += v * gl;
        R[start + i] += v * gr;
      }
    });
  }

  // master: normalise, short fades
  let peak = 0;
  for (let i = 0; i < total; i++) {
    const a = Math.abs(L[i]);
    const b = Math.abs(R[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const gain = peak > 0 ? 0.9 / peak : 1;
  const fadeIn = Math.floor(0.02 * sr);
  const fadeOut = Math.floor(0.4 * sr);
  for (let i = 0; i < total; i++) {
    let g = gain;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > total - fadeOut) g *= (total - i) / fadeOut;
    L[i] *= g;
    R[i] *= g;
  }

  return { sampleRate: sr, left: L, right: R };
}

/**
 * Generic pop/zap soundtrack for press & war scenes.
 * events: [{ t, pan, base }] — base = pitch in Hz (low = crush, high = zap).
 */
export function renderPopAudio(events, duration, sampleRate = 44100) {
  const sr = sampleRate;
  const total = Math.ceil(duration * sr);
  const L = new Float32Array(total);
  const R = new Float32Array(total);
  const rnd = mulberry32(777);

  let brown = 0;
  for (let i = 0; i < total; i++) {
    const white = rnd() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    const v = brown * 0.1 + white * 0.001;
    L[i] += v;
    R[i] += v * 0.92;
  }

  for (const e of events) {
    const s0 = Math.floor(e.t * sr);
    const gl = Math.cos(((e.pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((e.pan + 1) * Math.PI) / 4);
    const len = Math.floor(0.16 * sr);
    let ph = 0;
    let low = 0;
    let band = 0;
    for (let i = 0; i < len && s0 + i < total; i++) {
      const tt = i / sr;
      ph += (2 * Math.PI * (e.base * (1 + 2.2 * Math.exp(-tt / 0.02)))) / sr;
      const env = Math.exp(-tt / 0.045);
      const f = 2 * Math.sin((Math.PI * 3200) / sr);
      low += f * band;
      const high = rnd() * 2 - 1 - low - (1 / 1.4) * band;
      band += f * high;
      const v = Math.sin(ph) * env * 0.28 + band * env * 0.12;
      L[s0 + i] += v * gl;
      R[s0 + i] += v * gr;
    }
  }

  let peak = 0;
  for (let i = 0; i < total; i++) {
    const a = Math.abs(L[i]);
    const b = Math.abs(R[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const gain = peak > 0 ? 0.9 / peak : 1;
  const fadeIn = Math.floor(0.02 * sr);
  const fadeOut = Math.floor(0.4 * sr);
  for (let i = 0; i < total; i++) {
    let g = gain;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > total - fadeOut) g *= (total - i) / fadeOut;
    L[i] *= g;
    R[i] *= g;
  }
  return { sampleRate: sr, left: L, right: R };
}

/** 16-bit PCM WAV (stereo) as a Uint8Array. */
export function encodeWav({ sampleRate, left, right }) {
  const n = left.length;
  const bytes = new Uint8Array(44 + n * 4);
  const view = new DataView(bytes.buffer);
  const str = (o, s) => {
    for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i);
  };
  str(0, 'RIFF');
  view.setUint32(4, 36 + n * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    view.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), true);
    view.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), true);
  }
  return bytes;
}
