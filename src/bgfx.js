// Living background shared by every screen: soft colour glows, a glowing retina "eye" (top left) and a
// flowing particle wave (bottom right). Built to stay light:
//  · the eye is painted ONCE into a canvas and does not animate (no cost per frame)
//  · the wave is a small 2D canvas at a capped frame rate (look.fps, default 30), drawn at ≤ 1× device pixels,
//    using a handful of pre-built colours; it pauses when the tab is hidden or the admin panel is open.
import { cfg, shown } from './config.js';

const L = cfg.look;
let waveCanvas = null;
let ctx = null;
let running = false;
let paused = false;
let raf = 0;
let last = 0;
let W = 0;
let H = 0;
let buckets = [];

const hex = (h) => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

// ---------------------------------------------------------------- eye (painted once)
function paintEye(cv) {
  const S = 1024;
  cv.width = S;
  cv.height = S;
  const g = cv.getContext('2d');
  const c = S / 2;
  const R = c * 0.96;
  const [e1, e2, e3] = [L.eye1, L.eye2, L.eye3];
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const disc = { x: c + R * 0.08, y: c - R * 0.02 }; // optic disc, where the vessels start

  g.save();
  g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip();

  // retina: warm glowing centre → orange → deep red → violet edge
  const base = g.createRadialGradient(disc.x, disc.y, 0, c, c, R);
  base.addColorStop(0, '#fff1c2');
  base.addColorStop(0.08, '#ffc45a');
  base.addColorStop(0.22, e1);
  base.addColorStop(0.45, e2);
  base.addColorStop(0.72, '#5b1d63');
  base.addColorStop(0.9, e3);
  base.addColorStop(1, '#2a1f7a');
  g.fillStyle = base; g.fillRect(0, 0, S, S);

  // fine texture
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * R * 0.75;
    g.fillStyle = `rgba(255,${120 + rnd() * 80 | 0},60,${0.03 + rnd() * 0.05})`;
    g.fillRect(disc.x + Math.cos(a) * r, disc.y + Math.sin(a) * r, 2, 2);
  }

  // branching vessels from the optic disc, tapering outwards
  const vessel = (x, y, ang, len, w, depth) => {
    if (depth <= 0 || w < 0.5) return;
    const steps = 9;
    let px = x, py = y;
    g.beginPath(); g.moveTo(px, py);
    for (let k = 0; k < steps; k++) {
      ang += (rnd() - 0.5) * 0.32 + 0.04;
      px += Math.cos(ang) * (len / steps);
      py += Math.sin(ang) * (len / steps);
      g.lineTo(px, py);
    }
    g.lineWidth = w;
    g.stroke();
    vessel(px, py, ang - 0.35 - rnd() * 0.4, len * 0.72, w * 0.7, depth - 1);
    if (rnd() < 0.8) vessel(px, py, ang + 0.3 + rnd() * 0.4, len * 0.68, w * 0.62, depth - 1);
  };
  g.lineCap = 'round';
  g.shadowColor = 'rgba(255,120,40,0.9)';
  g.shadowBlur = 8;
  for (let pass = 0; pass < 2; pass++) {
    seed = 11;
    g.strokeStyle = pass ? 'rgba(255,215,150,0.55)' : 'rgba(255,70,40,0.75)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rnd() * 0.2;
      vessel(disc.x + Math.cos(a) * R * 0.05, disc.y + Math.sin(a) * R * 0.05, a, R * 0.22, pass ? 2.4 : 6, 5);
    }
  }
  g.shadowBlur = 0;

  // optic disc + macula glow
  const od = g.createRadialGradient(disc.x, disc.y, 0, disc.x, disc.y, R * 0.12);
  od.addColorStop(0, 'rgba(255,250,220,0.95)'); od.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = od; g.beginPath(); g.arc(disc.x, disc.y, R * 0.12, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'source-over';

  // sphere shading: darker limb, violet rim light, glass highlight
  const limb = g.createRadialGradient(c, c, R * 0.55, c, c, R);
  limb.addColorStop(0, 'rgba(20,10,60,0)'); limb.addColorStop(0.82, 'rgba(20,10,60,0.35)'); limb.addColorStop(1, 'rgba(20,10,60,0.6)');
  g.fillStyle = limb; g.fillRect(0, 0, S, S);
  const rim = g.createRadialGradient(c, c, R * 0.9, c, c, R);
  rim.addColorStop(0, 'rgba(190,170,255,0)'); rim.addColorStop(1, 'rgba(190,170,255,0.75)');
  g.fillStyle = rim; g.fillRect(0, 0, S, S);
  const hi = g.createRadialGradient(c - R * 0.38, c - R * 0.45, 0, c - R * 0.38, c - R * 0.45, R * 0.5);
  hi.addColorStop(0, 'rgba(255,255,255,0.5)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hi; g.fillRect(0, 0, S, S);
  g.restore();
}

// ---------------------------------------------------------------- particle wave
function sizeWave() {
  if (!waveCanvas) return;
  const dpr = Math.min(1, window.devicePixelRatio || 1);
  const cw = Math.max(1, Math.round(innerWidth * L.waveWidth));
  const ch = Math.max(1, Math.round(innerHeight * L.waveHeight));
  waveCanvas.style.width = `${cw}px`;
  waveCanvas.style.height = `${ch}px`;
  // cap the backing store so a 4K TV doesn't draw a huge canvas
  const cap = Math.min(1, 1600 / cw);
  W = waveCanvas.width = Math.round(cw * dpr * cap);
  H = waveCanvas.height = Math.round(ch * dpr * cap);
  const a = hex(L.wave1);
  const b = hex(L.wave2);
  buckets = [];
  for (let i = 0; i < 8; i++) {
    const col = mix(a, b, i / 7);
    buckets.push([0.25, 0.5, 0.8, 1].map((al) => `rgba(${col[0]},${col[1]},${col[2]},${al})`));
  }
}

function drawWave(t) {
  const g = ctx;
  g.clearRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const dens = Math.max(0.3, Math.min(2, L.waveDensity));
  const C = Math.round(96 * dens);
  const R = Math.round(30 * dens);
  const sp = L.waveSpeed;
  const dot = Math.max(1, W / 900);
  for (let j = 0; j < R; j++) {
    const v = j / (R - 1); // 0 back → 1 front
    const p = 0.45 + 0.55 * v; // perspective
    for (let i = 0; i < C; i++) {
      const u = i / (C - 1);
      const amp = 0.35 + 0.65 * u;
      const y = (Math.sin(u * 5.2 + t * 0.7 * sp + v * 1.6) * 0.55 + Math.sin(u * 11.5 - t * 1.1 * sp + v * 4.2) * 0.22 + Math.sin(v * 6 + t * 0.9 * sp) * 0.18) * amp;
      const x = W * (0.5 + (u - 0.5) * (0.75 + 0.45 * p) + 0.08);
      const yy = H * (0.18 + v * 0.62) - y * H * 0.2 * p;
      const fade = Math.min(1, u * 3.2) * Math.min(1, (1 - v) * 6 + 0.2) * (0.35 + 0.65 * v);
      if (fade <= 0.02) continue;
      const ci = Math.min(7, Math.max(0, Math.round(u * 5 + (y + 0.6) * 1.6)));
      const ai = Math.min(3, Math.floor(fade * 4));
      g.fillStyle = buckets[ci][ai];
      const s = dot * (0.7 + 1.6 * p);
      g.fillRect(x, yy, s, s);
    }
  }
  // two flowing light threads
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const v = 0.42 + k * 0.28;
      const p = 0.45 + 0.55 * v;
      const amp = 0.35 + 0.65 * u;
      const y = (Math.sin(u * 5.2 + t * 0.7 * sp + v * 1.6) * 0.55 + Math.sin(u * 11.5 - t * 1.1 * sp + v * 4.2) * 0.22) * amp;
      const x = W * (0.5 + (u - 0.5) * (0.75 + 0.45 * p) + 0.08);
      const yy = H * (0.18 + v * 0.62) - y * H * 0.2 * p;
      if (i) g.lineTo(x, yy); else g.moveTo(x, yy);
    }
    g.strokeStyle = buckets[k ? 7 : 4][1];
    g.lineWidth = dot * 1.4;
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  if (paused || document.hidden) return;
  const fps = Math.max(10, Math.min(60, L.fps || 30));
  if (now - last < 1000 / fps - 1) return;
  last = now;
  drawWave((now / 1000) * L.waveSpeed);
}

export const bgfx = {
  init() {
    const root = document.getElementById('bgStage');
    const eye = document.getElementById('bgEye');
    waveCanvas = document.getElementById('bgWave');
    if (!root) return;
    const st = document.documentElement.style;
    st.setProperty('--eye-size', `${L.eyeSize}px`);
    st.setProperty('--eye-x', `${L.eyeX}px`);
    st.setProperty('--eye-y', `${L.eyeY}px`);
    st.setProperty('--eye-op', L.eyeOpacity);
    st.setProperty('--eye-spin', `${Math.max(10, 240 / Math.max(0.05, L.eyeSpin))}s`);
    st.setProperty('--wave-op', L.waveOpacity);
    st.setProperty('--glow-k', L.glowStrength);
    if (eye && shown('bg.eye')) paintEye(eye.querySelector('canvas'));
    if (waveCanvas && shown('bg.wave')) {
      ctx = waveCanvas.getContext('2d');
      sizeWave();
      addEventListener('resize', sizeWave);
      if (!running) { running = true; raf = requestAnimationFrame(loop); }
    }
  },
  // light mode for slow PCs: fewer particles, lower frame rate
  setLite(on) { if (on) { L.waveDensity = Math.min(L.waveDensity, 0.6); L.fps = Math.min(L.fps, 20); } },
  pause() { paused = true; },
  resume() { paused = false; },
  stop() { cancelAnimationFrame(raf); running = false; },
};
