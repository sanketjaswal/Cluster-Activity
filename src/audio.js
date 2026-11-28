// Tiny synthesised sound kit (no audio files needed — works offline at the booth).
let ctx = null;
let muted = false;
let volume = 1;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * volume), t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, { gain = 0.08, from = 400, to = 4000, delay = 0, q = 1.2 } = {}) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * volume), t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  unlock() { ac(); },
  tap() { tone(880, 0.06, { gain: 0.04 }); },
  pick() { tone(560, 0.12, { type: 'triangle', gain: 0.07, slide: 1.6 }); },
  drop() { tone(460, 0.22, { gain: 0.09, slide: 0.6 }); },
  plop() { tone(240, 0.16, { gain: 0.08, slide: 0.45 }); noise(0.22, { gain: 0.035, from: 900, to: 250 }); },
  back() { tone(520, 0.14, { type: 'triangle', gain: 0.05, slide: 0.7 }); },
  error() { tone(190, 0.14, { type: 'square', gain: 0.035 }); tone(150, 0.18, { type: 'square', gain: 0.035, delay: 0.1 }); },
  submit() { noise(1.1, { gain: 0.07, from: 180, to: 3200 }); tone(196, 0.9, { type: 'sawtooth', gain: 0.025, slide: 3 }); },
  form() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.8, { gain: 0.05, delay: i * 0.09 })); },
  reveal() { tone(392, 1.4, { gain: 0.05 }); tone(587.33, 1.4, { gain: 0.045, delay: 0.06 }); tone(783.99, 1.6, { gain: 0.04, delay: 0.12 }); noise(0.8, { gain: 0.05, from: 3000, to: 300 }); },
  fail() { tone(330, 0.5, { type: 'triangle', gain: 0.06, slide: 0.5 }); tone(247, 0.7, { type: 'triangle', gain: 0.05, slide: 0.5, delay: 0.18 }); noise(0.5, { gain: 0.05, from: 2400, to: 200, delay: 0.05 }); },
  scatter() { noise(0.35, { gain: 0.06, from: 600, to: 4000 }); },
  setMuted(m) { muted = m; },
  setVolume(v) { volume = Math.max(0, Math.min(1, v)); },
  get muted() { return muted; },
};
