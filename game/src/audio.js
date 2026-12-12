// Procedural WebAudio for Saltchart: every sound is synthesized in code, so
// the game ships no audio files and makes no network request. The context is
// created lazily on the first user gesture, as browsers require.

let ctx = null;
let master = null;
let ambientTimer = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

function tone(freq, seconds, type, volume, slideTo, delay) {
  if (!ctx || muted) return;
  const start = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), start + seconds);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume || 0.15, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain);
  gain.connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

function noiseBurst(seconds, volume, filterFreq) {
  if (!ctx || muted) return;
  const frames = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq || 900;
  const gain = ctx.createGain();
  gain.gain.value = volume || 0.12;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start();
}

export const sfx = {
  step() { tone(180 + Math.random() * 40, 0.07, 'triangle', 0.045, 120); },
  bump() { tone(90, 0.1, 'square', 0.05, 60); noiseBurst(0.06, 0.04, 500); },
  pearl() { tone(1175, 0.16, 'sine', 0.14); tone(1760, 0.22, 'sine', 0.1, null, 0.06); },
  flask() { tone(520, 0.14, 'triangle', 0.13, 780); tone(1040, 0.18, 'sine', 0.08, null, 0.08); },
  key() { [659, 880, 1319].forEach((f, i) => tone(f, 0.24, 'triangle', 0.14, null, i * 0.09)); },
  conch() { tone(196, 0.7, 'sine', 0.2, 147); tone(294, 0.7, 'sine', 0.1, 220); noiseBurst(0.5, 0.05, 1400); },
  dim() { tone(740, 0.12, 'sine', 0.07, 440); },
  bright() { tone(440, 0.12, 'sine', 0.07, 880); },
  hit() { tone(220, 0.35, 'sawtooth', 0.16, 55); noiseBurst(0.25, 0.14, 700); },
  buy() { tone(988, 0.14, 'triangle', 0.13); tone(1480, 0.2, 'triangle', 0.11, null, 0.07); },
  denied() { tone(160, 0.18, 'square', 0.07, 120); },
  gate() { tone(98, 0.6, 'triangle', 0.18, 65); noiseBurst(0.5, 0.08, 400); },
  depthClear() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, null, i * 0.11)); },
  victory() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.42, 'triangle', 0.15, null, i * 0.16)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.14, null, i * 0.2)); },
  eelWarn() { tone(880, 0.12, 'sine', 0.05, 1175); },
};

// A slow pentatonic bubble-arpeggio under the dive; sparse enough to sit
// behind play and cheap enough to run forever.
export function startAmbient() {
  if (!ctx || ambientTimer) return;
  const notes = [262, 294, 330, 392, 440, 523, 587];
  let step = 0;
  ambientTimer = window.setInterval(() => {
    if (muted || !ctx) return;
    const note = notes[Math.floor(Math.random() * notes.length)];
    tone(note, 1.6, 'sine', 0.035);
    if (step % 4 === 0) tone(131, 2.4, 'sine', 0.045);
    step += 1;
  }, 1400);
}
