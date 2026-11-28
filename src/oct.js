// Procedural OCT B-scan in the annotation style of Midena et al. (deck slides 14–25):
// IRF red cysts, SRF blue dome, I-HRF yellow dots (central 3 mm), ELM orange / EZ yellow bands (central 1 mm),
// guide lines yellow = 3 mm, green = 1 mm, blue = foveal centre. Illustrative only — not patient data.
import { rng } from './data.js';

const gauss = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));

// Reflectivity by normalised depth through the neurosensory retina (0 = ILM, 1 = top of RPE).
function layer(d) {
  if (d < 0.08) return 0.78; // RNFL
  if (d < 0.17) return 0.42; // GCL
  if (d < 0.26) return 0.62; // IPL
  if (d < 0.36) return 0.28; // INL
  if (d < 0.44) return 0.56; // OPL
  if (d < 0.79) return 0.16; // ONL
  if (d < 0.815) return 0.5; // ELM
  if (d < 0.84) return 0.22;
  if (d < 0.885) return 0.86; // EZ
  if (d < 0.94) return 0.36;
  return 0.6; // interdigitation
}

export function drawOCT(canvas, p, seed = 11) {
  const W = canvas.width;
  const H = canvas.height;
  const g = canvas.getContext('2d');
  const R = rng(seed);
  const cx = W / 2;
  const fluid = p.irf + p.srf * 0.8;

  const top = new Float32Array(W);
  const bot = new Float32Array(W); // bottom of neurosensory retina (lifted by SRF)
  const rpe = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const wav = Math.sin(x * 0.011 + 1.3) * 0.012 * H + Math.sin(x * 0.037) * 0.004 * H;
    const central = p.dist !== 'peripheral' ? gauss(x, cx, W * 0.15) : 0.3 * gauss(x, cx, W * 0.15);
    const periph = p.dist !== 'central' ? gauss(x, cx - W * 0.24, W * 0.085) + gauss(x, cx + W * 0.23, W * 0.085) : 0;
    const swell = H * (0.05 * p.irf * central + 0.04 * p.irf * periph + 0.05 * p.srf * gauss(x, cx, W * 0.14));
    const pit = H * 0.07 * gauss(x, cx, W * 0.045) * Math.max(0, 1 - fluid / 2.4);
    rpe[x] = H * 0.71 + Math.sin(x * 0.006) * H * 0.012;
    const dome = p.srf ? gauss(x, cx, W * (0.06 + 0.045 * p.srf)) * H * (0.04 + 0.05 * p.srf) : 0;
    bot[x] = rpe[x] - dome;
    top[x] = Math.min(bot[x] - H * 0.12, H * 0.31 + wav - swell + pit + (x / W - 0.5) * H * 0.03);
  }

  // speckle image
  const img = g.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    let prev = R();
    for (let x = 0; x < W; x++) {
      prev = prev * 0.6 + R() * 0.4; // horizontal correlation → streaky OCT texture
      const sp = prev;
      const t0 = top[x];
      const b0 = bot[x];
      const r0 = rpe[x];
      let v;
      if (y < t0) v = 0.03 + sp * 0.05;
      else if (y < b0) v = layer((y - t0) / (b0 - t0)) * (0.5 + sp);
      else if (y < r0) v = 0.03 + sp * 0.05; // SRF space
      else if (y < r0 + H * 0.028) v = 0.95 * (0.7 + sp * 0.5); // RPE / Bruch
      else {
        const k = (y - r0 - H * 0.028) / (H * 0.32);
        v = Math.max(0.04, 0.6 * (1 - k)) * (0.35 + sp * 1.05); // choroid
      }
      if (Math.abs(y - t0) < 1.4) v = Math.max(v, 0.9);
      const c = Math.min(255, v * 255);
      const i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = c;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const at = (x, frac) => {
    const xi = Math.max(0, Math.min(W - 1, Math.round(x)));
    return top[xi] + (bot[xi] - top[xi]) * frac;
  };

  // IRF cysts (red)
  if (p.irf > 0) {
    g.fillStyle = '#FF1616';
    const n = p.irf * 8;
    for (let i = 0; i < n; i++) {
      let x;
      if (p.dist === 'central') x = cx + (R() - 0.5) * W * 0.26;
      else if (p.dist === 'peripheral') x = cx + (R() < 0.5 ? -1 : 1) * (W * 0.12 + R() * W * 0.2);
      else x = cx + (R() - 0.5) * W * 0.66;
      const rx = 3 + R() * 7 + p.irf * 2;
      const ry = rx * (1.1 + R() * 0.9);
      const y = at(x, 0.3 + R() * 0.4);
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (p.irf >= 2 && p.dist !== 'peripheral') {
      const y1 = at(cx, 0.1);
      const y2 = at(cx, 0.78);
      g.beginPath();
      g.ellipse(cx, (y1 + y2) / 2, 10 + p.irf * 5, (y2 - y1) / 2, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  // SRF (blue)
  if (p.srf > 0) {
    g.fillStyle = '#1430FF';
    g.beginPath();
    let started = false;
    for (let x = 0; x < W; x++) {
      if (rpe[x] - bot[x] > 1.5) {
        if (!started) { g.moveTo(x, rpe[x]); started = true; }
        g.lineTo(x, bot[x]);
      }
    }
    for (let x = W - 1; x >= 0; x--) if (rpe[x] - bot[x] > 1.5) g.lineTo(x, rpe[x]);
    g.closePath();
    g.fill();
  }

  // ELM (orange) & EZ (yellow) within the central 1 mm — broken when disrupted
  const band = (frac, color, disrupted) => {
    g.strokeStyle = color;
    g.lineWidth = 3;
    const x0 = cx - W * 0.1;
    const x1 = cx + W * 0.1;
    let on = true;
    let nextSwitch = x0 + 20 + R() * 30;
    g.beginPath();
    let pen = false;
    for (let x = x0; x <= x1; x += 2) {
      if (disrupted && x > nextSwitch) { on = !on; nextSwitch = x + (on ? 14 + R() * 26 : 8 + R() * 16); pen = false; }
      if (!on) continue;
      const y = at(x, frac) + (disrupted ? (R() - 0.5) * 2.5 : 0);
      if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
    }
    g.stroke();
  };
  band(0.805, '#FF8A1A', p.elm > 0);
  band(0.865, '#FFE51A', p.ez > 0);

  // I-HRF (yellow dots) within the central 3 mm
  if (p.ihrf > 0) {
    g.fillStyle = '#FFE600';
    const n = p.ihrf * 30;
    for (let i = 0; i < n; i++) {
      const x = cx + (R() - 0.5) * W * 0.54;
      const y = at(x, 0.05 + R() * 0.72);
      g.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }

  // ETDRS-style guide lines
  const vline = (x, c) => { g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); };
  g.globalAlpha = 0.85;
  vline(cx - W * 0.27, '#D9D400'); vline(cx + W * 0.27, '#D9D400');
  vline(cx - W * 0.1, '#1FBF4A'); vline(cx + W * 0.1, '#1FBF4A');
  vline(cx, '#2B3CFF');
  g.globalAlpha = 1;

  // scale bar
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(16, H - 44); g.lineTo(16, H - 14); g.lineTo(40, H - 14);
  g.stroke();
  g.fillStyle = '#fff';
  g.font = '600 13px Inter, Arial, sans-serif';
  g.fillText('200 µm', 22, H - 22);
}
