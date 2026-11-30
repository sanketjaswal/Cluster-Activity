// Synthesised sound kit (no audio files — works offline at the booth).
// Two styles: "bio" (default) = soft, organic lab sounds (liquid bloops, glassy bells, warm pads, a light
// room reverb) · "classic" = the original beeps. Every effect has its own volume in the admin (0 = off).
let ctx = null;
let out = null; // master bus → compressor → speakers (+ reverb send)
let wet = null;
let muted = false;
let volume = 1;
let style = 'bio';
let levels = { ui: 0.8, add: 1, remove: 1, form: 1, fail: 1, restart: 1, finish: 1 };
let cur = 1; // volume of the effect being played

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    out = ctx.createGain();
    out.connect(comp);
    // small generated room: 1.6 s of decaying stereo noise
    const len = Math.floor(ctx.sampleRate * 1.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    wet = ctx.createGain();
    wet.gain.value = 0.22;
    wet.connect(conv).connect(comp);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const level = () => volume * cur;

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0, attack = 0.012, vib = 0, verb = 0.6, detune = 0 } = {}) {
  if (muted || !level()) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  if (vib) {
    const lfo = a.createOscillator();
    const lg = a.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = freq * vib;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * level()), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(out);
  if (verb && style === 'bio') { const s = a.createGain(); s.gain.value = verb; g.connect(s).connect(wet); }
  o.start(t);
  o.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noise(dur, { gain = 0.08, from = 400, to = 4000, delay = 0, q = 1.2, type = 'bandpass', verb = 0.5 } = {}) {
  if (muted || !level()) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * level()), t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g);
  g.connect(out);
  if (verb && style === 'bio') { const s = a.createGain(); s.gain.value = verb; g.connect(s).connect(wet); }
  src.start(t);
  src.stop(t + dur + 0.05);
}

// soft glass bell: fundamental + inharmonic partial
const bell = (f, delay = 0, gain = 0.05, dur = 1.6) => {
  tone(f, dur, { gain, delay, attack: 0.004, verb: 0.9 });
  tone(f * 2.76, dur * 0.5, { gain: gain * 0.35, delay, attack: 0.003, verb: 0.9 });
};
// liquid bloop: a quick rising sine (the sound of a bubble)
const bloop = (f, delay = 0, gain = 0.09) => tone(f, 0.16, { gain, delay, slide: 2.1, attack: 0.006, verb: 0.35 });

const CLASSIC = {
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
  restart() { tone(520, 0.14, { type: 'triangle', gain: 0.05, slide: 0.7 }); },
  finish() { tone(660, 0.12, { gain: 0.05 }); tone(880, 0.2, { gain: 0.04, delay: 0.08 }); },
  node(i) { tone(523.25 * Math.pow(2, (i % 8) / 8), 0.12, { gain: 0.04 }); },
};
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

const BIO = {
  tap() { tone(1320, 0.07, { gain: 0.03, slide: 0.8, attack: 0.003, verb: 0.3 }); },
  // picking a ball up: a soft glassy lift
  pick() { tone(420, 0.18, { type: 'triangle', gain: 0.05, slide: 1.8, attack: 0.01, verb: 0.4 }); },
  // ball lands in the tube: liquid bloop + tiny splash + a trail of bubbles
  drop() { noise(0.28, { gain: 0.035, from: 700, to: 2600, q: 1.4, verb: 0.3 }); },
  // ball lands in the liquid: deep bloop + splash + a trail of small bubbles
  plop() {
    bloop(190, 0, 0.11); bloop(380, 0.03, 0.04);
    noise(0.3, { gain: 0.035, from: 2600, to: 400, type: 'lowpass', q: 0.7 });
    bloop(700, 0.12, 0.03); bloop(950, 0.2, 0.022); bloop(1250, 0.27, 0.016);
  },
  // ball leaves the tube: reverse suction
  back() { noise(0.28, { gain: 0.045, from: 300, to: 2600, q: 2 }); tone(700, 0.22, { gain: 0.045, slide: 0.45, attack: 0.02, verb: 0.4 }); },
  error() { tone(220, 0.16, { type: 'triangle', gain: 0.05, slide: 0.85, attack: 0.005 }); tone(185, 0.2, { type: 'triangle', gain: 0.045, slide: 0.85, delay: 0.11, attack: 0.005 }); },
  // formation starts: balls lift, the liquid hums and swells
  submit() { noise(1.3, { gain: 0.05, from: 150, to: 1800, type: 'lowpass', q: 4 }); tone(110, 1.3, { gain: 0.05, slide: 2, attack: 0.5, vib: 0.01 }); [0.2, 0.45, 0.7, 0.95].forEach((d, i) => bloop(300 + i * 90, d, 0.03)); },
  // the bonds lock in: a rising glassy arpeggio
  form() { [392, 493.88, 587.33, 739.99, 987.77].forEach((f, i) => bell(f, i * 0.075, 0.035, 1.2)); },
  // cluster revealed: warm pad + bells + shimmer
  reveal() {
    tone(90, 0.7, { gain: 0.09, slide: 0.55, attack: 0.01, verb: 0.5 });
    noise(0.6, { gain: 0.04, from: 900, to: 120, type: 'lowpass', q: 0.8 });
    [196, 293.66, 392, 493.88].forEach((f, i) => { tone(f, 2.6, { type: 'triangle', gain: 0.035, attack: 0.35, delay: i * 0.03, verb: 1, detune: i % 2 ? 6 : -6 }); });
    bell(1174.66, 0.15, 0.04, 2); bell(1567.98, 0.32, 0.03, 2);
    noise(1.6, { gain: 0.03, from: 6000, to: 2000, type: 'highpass', q: 0.5, verb: 1 });
  },
  // not formed: a soft deflating two-tone (not harsh) + the balls tumbling back
  fail() {
    tone(392, 0.55, { type: 'triangle', gain: 0.055, slide: 0.7, attack: 0.02, vib: 0.012 });
    tone(311.13, 0.8, { type: 'triangle', gain: 0.05, slide: 0.6, delay: 0.2, attack: 0.02, vib: 0.012 });
    tone(80, 0.4, { gain: 0.07, slide: 0.6, delay: 0.05 });
  },
  scatter() { [0, 0.07, 0.15, 0.22, 0.3].forEach((d, i) => bloop(240 + (i % 3) * 120, d, 0.045)); noise(0.4, { gain: 0.03, from: 2500, to: 600 }); },
  // restart: tube empties with a whoosh and a rising bubble
  restart() { noise(0.5, { gain: 0.05, from: 3000, to: 300, q: 0.9 }); bloop(330, 0.25, 0.06); bloop(495, 0.33, 0.04); },
  // finish: a gentle resolving chime
  finish() { bell(783.99, 0, 0.04); bell(1046.5, 0.12, 0.035); bell(1318.51, 0.24, 0.03, 2); },
  // each ball snapping into the cluster: a glassy tick climbing a pentatonic scale, in time with the animation
  node(i) { bell(SCALE[i % SCALE.length], 0, 0.03, 0.6); bloop(260 + (i % 5) * 40, 0, 0.03); },
};

// which admin volume each effect follows
const GROUP = { node: 'form', tap: 'ui', error: 'ui', pick: 'add', drop: 'add', plop: 'add', back: 'remove', submit: 'form', form: 'form', reveal: 'form', fail: 'fail', scatter: 'fail', restart: 'restart', finish: 'finish' };

export const sfx = {
  unlock() { ac(); },
  setMuted(m) { muted = m; },
  setVolume(v) { volume = Math.max(0, Math.min(1, v)); },
  configure(o = {}) { style = o.style === 'classic' ? 'classic' : 'bio'; levels = { ...levels, ...o }; },
  get muted() { return muted; },
};
for (const name of Object.keys(GROUP)) {
  sfx[name] = (...args) => {
    cur = Math.max(0, Math.min(1.5, Number(levels[GROUP[name]] ?? 1)));
    if (!cur) return;
    (style === 'classic' ? CLASSIC : BIO)[name](...args);
    cur = 1;
  };
}
