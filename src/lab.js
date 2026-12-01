// 3D layer: glass tube + liquid + biomarker balls (with physics), drag & drop, attract molecule
// and the cluster-forming animation. Rendered on a transparent full-window canvas that sits
// above the HTML UI; HTML element rects are projected into the 3D world so everything lines up.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BIOMARKERS, MEDIATORS, LEVELS, KEYS, rng, cfg } from './config.js';
import { sfx } from './audio.js';

const V3 = THREE.Vector3;
const T = { Ri: 1.0, Ro: 1.1, H: 4.7, base: 0.2, fillet: 0.26 };
const FX = cfg.fx;
const BR = Math.max(0.25, Math.min(0.6, FX.ballSize)); // ball radius in tube space
const PED_H = 0.42;
const TUBE_TOTAL_H = 5.3;
const LIQ_BASE = FX.liquidBase;
const DRAG_Z = 2.5;
const MOL_Z = 5;
const UP = new V3(0, 1, 0);

const E = {
  linear: (t) => t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};

// Additive blending that leaves canvas alpha untouched → light is added on top of the HTML below.
function addBlend(m) {
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  m.transparent = true;
  m.depthWrite = false;
  return m;
}

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const radialTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.22, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

const stripTex = () => canvasTex(32, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.2, '#fff'); gr.addColorStop(0.75, '#ddd'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const gx = g.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gx; g.fillRect(0, 0, w, h);
});

const ticksTex = () => canvasTex(1024, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i <= 20; i++) {
    const y = h - 8 - i * ((h - 16) / 20);
    const major = i % 5 === 0;
    g.lineWidth = major ? 3 : 2;
    g.beginPath();
    g.moveTo(w * 0.5 - (major ? 34 : 18), y);
    g.lineTo(w * 0.5 + (major ? 34 : 18), y);
    g.stroke();
  }
});

// result background: the veil gradient plus a soft light from above (static texture, no cost per frame)
const veilTex = () => canvasTex(512, 512, (g, w, h) => {
  const gr = g.createRadialGradient(w * 0.3, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.75);
  gr.addColorStop(0, FX.veil1); gr.addColorStop(0.5, FX.veil2); gr.addColorStop(1, FX.veil3);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const top = g.createRadialGradient(w * 0.3, 0, 0, w * 0.3, 0, w * 0.45);
  top.addColorStop(0, 'rgba(255,190,150,0.35)'); top.addColorStop(1, 'rgba(255,190,150,0)');
  g.fillStyle = top; g.fillRect(0, 0, w, h);
});

// platform floor ring (drawn once): rings, ticks and arcs in white on black, tinted by the material
const hudTex = () => canvasTex(1024, 1024, (g, w) => {
  const c = w / 2;
  const R = rng(9);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
  g.translate(c, c);
  const ring = (r, lw, a, dash) => { g.beginPath(); g.setLineDash(dash || []); g.lineWidth = lw; g.strokeStyle = `rgba(255,255,255,${a})`; g.arc(0, 0, r * c, 0, Math.PI * 2); g.stroke(); };
  ring(0.98, 4, 0.85); ring(0.94, 2, 0.4); ring(0.82, 3, 0.5, [28, 14]); ring(0.7, 2, 0.35); ring(0.58, 10, 0.18);
  g.setLineDash([]);
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * Math.PI * 2;
    const r0 = i % 5 ? 0.87 : 0.84;
    g.strokeStyle = `rgba(255,255,255,${i % 5 ? 0.3 : 0.75})`; g.lineWidth = i % 5 ? 2 : 3;
    g.beginPath(); g.moveTo(Math.cos(a) * r0 * c, Math.sin(a) * r0 * c); g.lineTo(Math.cos(a) * 0.91 * c, Math.sin(a) * 0.91 * c); g.stroke();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const r = (0.62 + R() * 0.32) * c;
    const a0 = R() * Math.PI * 2;
    g.lineWidth = 8 + R() * 10; g.strokeStyle = `rgba(255,255,255,${0.35 + R() * 0.5})`;
    g.beginPath(); g.arc(0, 0, r, a0, a0 + 0.35 + R() * 0.9); g.stroke();
  }
});

// soft vertical light (bright at the bottom, fading up)
const beamTex = () => canvasTex(64, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, h, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

function ballTex(bm) {
  return canvasTex(1024, 512, (g, w, h) => {
    const R = rng(bm.key.charCodeAt(0) * 131 + bm.key.length);
    g.fillStyle = bm.color; g.fillRect(0, 0, w, h);
    const vg = g.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(255,255,255,0.2)'); vg.addColorStop(0.5, 'rgba(255,255,255,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
    switch (bm.key) {
      case 'irf': // cysts
        for (let i = 0; i < 52; i++) {
          const x = R() * w, y = 30 + R() * (h - 60), rx = 10 + R() * 24, ry = rx * (1.1 + R() * 0.8);
          g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
          g.fillStyle = `rgba(110,0,10,${0.16 + R() * 0.2})`; g.fill();
          g.strokeStyle = 'rgba(255,180,180,0.32)'; g.lineWidth = 2; g.stroke();
        }
        break;
      case 'srf': // fluid waves
        for (let i = 0; i < 16; i++) {
          g.strokeStyle = `rgba(170,205,255,${0.14 + R() * 0.2})`; g.lineWidth = 4 + R() * 9;
          g.beginPath(); const y0 = R() * h;
          for (let x = 0; x <= w; x += 16) { const y = y0 + Math.sin((x / w) * Math.PI * 4 + i) * 14; x ? g.lineTo(x, y) : g.moveTo(x, y); }
          g.stroke();
        }
        break;
      case 'elm':
      case 'ez': { // disrupted bands
        const light = bm.key === 'elm' ? 'rgba(255,236,205,0.9)' : 'rgba(255,255,240,0.85)';
        const dark = bm.key === 'elm' ? 'rgba(150,60,0,0.45)' : 'rgba(150,105,0,0.45)';
        for (const y of [96, 140, 372, 416]) {
          g.setLineDash([70 + R() * 40, 18 + R() * 26]);
          g.strokeStyle = y % 3 ? light : dark; g.lineWidth = y === 140 || y === 372 ? 6 : 10;
          g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.05) * 3); g.stroke();
        }
        g.setLineDash([]);
        break;
      }
      case 'ihrf': // hyperreflective foci
        g.shadowColor = '#FFE97A'; g.shadowBlur = 10;
        for (let i = 0; i < 240; i++) {
          g.beginPath(); g.arc(R() * w, R() * h, 3 + R() * 7, 0, Math.PI * 2);
          g.fillStyle = bm.dot; g.fill();
        }
        g.shadowBlur = 0;
        break;
      default:
    }
    // label front & back (u = 0.25 faces +z on a three.js sphere)
    g.font = `800 ${bm.short.length > 3 ? 86 : 108}px Inter, "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const u of [0.25, 0.75]) {
      const x = u * w;
      g.save();
      g.fillStyle = bm.text === '#FFFFFF' ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.75)';
      g.beginPath(); g.ellipse(x, h / 2 + 2, 150, 76, 0, 0, Math.PI * 2); g.fill();
      g.shadowColor = bm.text === '#FFFFFF' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.6)'; g.shadowBlur = 8;
      g.fillStyle = bm.text; g.fillText(bm.short, x, h / 2 + 6);
      g.restore();
    }
  });
}

function fresnelMat(color, power, strength, side = THREE.FrontSide) {
  return addBlend(new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uStrength: { value: strength } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uPower; uniform float uStrength; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower) * uStrength; gl_FragColor = vec4(uColor * f, 1.0); }',
    side,
  }));
}

function fib(n) {
  const out = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    out.push(new V3(Math.cos(i * ga) * r, y, Math.sin(i * ga) * r));
  }
  return out;
}

const bezier = (a, c, b, t, out) => {
  const u = 1 - t;
  out.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z);
  return out;
};

const LEVEL_COLS = LEVELS.map((l) => new THREE.Color(l.color));
function levelColor(f, out = new THREE.Color()) {
  const i = Math.max(0, Math.min(3, Math.floor(f)));
  return out.copy(LEVEL_COLS[i]).lerp(LEVEL_COLS[i + 1], Math.max(0, Math.min(1, f - i)));
}

export class Lab {
  constructor(canvas, hooks) {
    this.hooks = hooks;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !!FX.antialias, alpha: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, FX.pixelRatio));
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(22, innerWidth / innerHeight, 0.1, 300);
    this.camera.position.set(0, 0, 42);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x203a66, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-8, 12, 14); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fe8ff, 0.9); rim.position.set(10, 4, -8); this.scene.add(rim);

    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.tweens = [];
    this.balls = [];
    this.drag = null;
    this.mode = 'attract';
    this.level = 0;
    this.levelSmooth = 0;
    this.hover = false;
    this.hoverK = 0;
    this.boil = 0;
    this.ripple = 0;
    this.tubeScale = 1;
    this.liquidLevel = LIQ_BASE;
    this.mol = null;
    this.failFlash = 0;
    this.failCol = new THREE.Color(FX.failColor);

    this.radial = radialTex();
    this.sphereGeo = new THREE.SphereGeometry(1, 64, 40);
    this.smallSphere = new THREE.SphereGeometry(1, 14, 10);
    this.materials = {};
    for (const bm of BIOMARKERS) {
      this.materials[bm.key] = new THREE.MeshPhysicalMaterial({
        map: ballTex(bm), roughness: 0.26, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.06,
        iridescence: bm.key === 'ihrf' ? 0.8 : 0.0, iridescenceIOR: 1.4, envMapIntensity: 1.1,
      });
    }

    this.buildTube();
    this.buildSlots();
    this.buildVeil();
    this.buildAttract();
    this.setMode('attract');
    r.setAnimationLoop(() => this.frame());
  }

  // ---------------------------------------------------------------- helpers
  toWorld(x, y, z = 0) {
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), this.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    return o.clone().addScaledVector(d, (z - o.z) / d.z);
  }

  wpp(z = 0) {
    const dist = this.camera.position.z - z;
    return (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / innerHeight;
  }

  tween(o) {
    const sp = FX.animSpeed > 0 ? FX.animSpeed : 1;
    const tw = { t: -(o.delay || 0) / sp, dur: (o.dur || 0.5) / sp, ease: o.ease || E.outCubic, update: o.update || (() => {}), done: o.done, start: o.start, started: false };
    this.tweens.push(tw);
    return tw;
  }

  stepTweens(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      if (!tw) continue;
      tw.t += dt;
      if (tw.t < 0) continue;
      if (!tw.started) { tw.started = true; tw.start && tw.start(); }
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(tw.ease(k), k);
      if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done && tw.done(); }
    }
  }

  // light mode for slow PCs: render at 1× pixels
  setLite() {
    this.lite = true;
    this.renderer.setPixelRatio(1);
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.layout();
  }

  layout() {
    const w0 = this.wpp(0);
    const tr = this.hooks.tubeRect();
    if (tr && tr.width > 0) {
      const s = Math.min((tr.height * 0.8 * w0) / TUBE_TOTAL_H, (tr.width * 0.82 * w0) / 3.6);
      this.tubeScale = s;
      this.tube.scale.setScalar(s);
      const b = this.toWorld(tr.left + tr.width / 2, tr.bottom - tr.height * 0.05, 0);
      this.tube.position.set(b.x, b.y + PED_H * s, 0);
    }
    const rects = this.hooks.slotRects();
    for (const key in this.slots) {
      const rc = rects[key];
      if (!rc || !rc.width) continue;
      const s = this.slots[key];
      s.pos.copy(this.toWorld(rc.left + rc.width / 2, rc.top + rc.height / 2, 0));
      s.radius = rc.width * 0.5 * w0 * 0.94;
    }
    const ar = this.hooks.attractRect();
    if (ar && ar.width) {
      this.attract.position.copy(this.toWorld(ar.left + ar.width / 2, ar.top + ar.height / 2, 0));
      this.attract.scale.setScalar(ar.width * 0.5 * w0);
    }
  }

  setMode(mode) {
    this.mode = mode;
    const play = mode === 'play';
    this.tube.visible = play;
    this.slotsVisible = play;
    this.attract.visible = mode === 'attract' && (!this.hooks.attractOn || this.hooks.attractOn());
    if (mode !== 'play') this.cancelDrag();
    this.layout();
  }

  setLevel(l) { this.level = l; }

  // stop rendering while the admin panel covers the app (its live preview has its own copy)
  pause() { this.renderer.setAnimationLoop(null); }
  resume() { this.clock.getDelta(); this.renderer.setAnimationLoop(() => this.frame()); }

  setHover(on) {
    if (on !== this.hover) { this.hover = on; this.hooks.onHover && this.hooks.onHover(on); }
  }

  // ---------------------------------------------------------------- build
  buildTube() {
    const g = (this.tube = new THREE.Group());
    g.rotation.x = 0.09; // tip towards the viewer so the mouth reads as an opening
    this.scene.add(g);

    const prof = (R, y0, f) => {
      const p = [new THREE.Vector2(0.001, y0), new THREE.Vector2(R - f, y0)];
      for (let i = 1; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * (Math.PI / 2); p.push(new THREE.Vector2(R - f + Math.cos(a) * f, y0 + f + Math.sin(a) * f)); }
      p.push(new THREE.Vector2(R, T.H));
      return p;
    };
    const outerGeo = new THREE.LatheGeometry(prof(T.Ro, 0, T.fillet), 128);
    const innerGeo = new THREE.LatheGeometry(prof(T.Ri, T.base, T.fillet * 0.6), 128);
    const refl = (int, side) => addBlend(new THREE.MeshPhysicalMaterial({
      color: 0x000000, roughness: 0.035, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: int, side,
    }));

    const add = (mesh, order) => { mesh.renderOrder = order; g.add(mesh); return mesh; };
    add(new THREE.Mesh(outerGeo, refl(FX.glassBack, THREE.BackSide)), 1);
    add(new THREE.Mesh(innerGeo, refl(FX.glassBack * 0.56, THREE.BackSide)), 1);
    add(new THREE.Mesh(outerGeo, new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: FX.glassTint, depthWrite: false })), 5);
    add(new THREE.Mesh(outerGeo, refl(FX.glassFront, THREE.FrontSide)), 6);
    this.fresMat = fresnelMat(FX.rimColor, 2.3, FX.rimStrength);
    add(new THREE.Mesh(outerGeo, this.fresMat), 7);
    add(new THREE.Mesh(innerGeo, fresnelMat('#CFF6FF', 3.2, 0.45, THREE.DoubleSide)), 7);

    // thick glass base
    const baseGeo = new THREE.CylinderGeometry(T.Ri, T.Ri, T.base, 96);
    const baseM = add(new THREE.Mesh(baseGeo, new THREE.MeshBasicMaterial({ color: 0xd6f3ff, transparent: true, opacity: 0.18, depthWrite: false })), 5);
    baseM.position.y = T.base / 2;
    const baseF = add(new THREE.Mesh(baseGeo, fresnelMat('#bff4ff', 1.6, 0.6)), 7);
    baseF.position.y = T.base / 2;

    // rolled lip
    const lipGeo = new THREE.TorusGeometry((T.Ri + T.Ro) / 2 + 0.02, 0.075, 20, 128);
    lipGeo.rotateX(Math.PI / 2);
    const lip = add(new THREE.Mesh(lipGeo, refl(2.6, THREE.FrontSide)), 6);
    lip.position.y = T.H;
    const lipF = add(new THREE.Mesh(lipGeo, fresnelMat('#E6FBFF', 1.4, 1.2)), 7);
    lipF.position.y = T.H;

    // graduation ticks
    const tickH = T.H - 0.9;
    const ticks = add(new THREE.Mesh(
      new THREE.CylinderGeometry(T.Ro + 0.006, T.Ro + 0.006, tickH, 96, 1, true),
      new THREE.MeshBasicMaterial({ map: ticksTex(), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
    ), 8);
    ticks.position.y = 0.45 + tickH / 2;
    ticks.rotation.y = Math.PI + 0.55;

    // specular strips
    const strip = stripTex();
    const hl = (w, x, z, op) => {
      const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, T.H * 0.84), addBlend(new THREE.MeshBasicMaterial({ map: strip, opacity: op, toneMapped: false }))), 9);
      m.position.set(x, T.H * 0.52, z);
      return m;
    };
    hl(0.16, -T.Ro * 0.56, T.Ro * 0.84, 0.55);
    hl(0.05, -T.Ro * 0.34, T.Ro * 0.95, 0.4);
    hl(0.07, T.Ro * 0.7, T.Ro * 0.72, 0.28);

    // liquid
    this.liqMat = new THREE.MeshPhysicalMaterial({
      color: FX.liquidColor, emissive: '#2a8ea0', emissiveIntensity: 0.35, roughness: 0.12, metalness: 0,
      transparent: true, opacity: FX.liquidOpacity, depthWrite: false, clearcoat: 0.6,
    });
    const liqGeo = new THREE.CylinderGeometry(T.Ri - 0.02, T.Ri - 0.02, 1, 96, 1, true);
    liqGeo.translate(0, 0.5, 0);
    this.liquid = add(new THREE.Mesh(liqGeo, this.liqMat), 2);
    this.liquid.position.y = T.base;
    this.surfMat = new THREE.MeshPhysicalMaterial({
      color: '#bff0f7', emissive: '#4fc3d6', emissiveIntensity: 0.4, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide,
    });
    const surfGeo = new THREE.CircleGeometry(T.Ri - 0.02, 96);
    surfGeo.rotateX(-Math.PI / 2);
    this.surface = add(new THREE.Mesh(surfGeo, this.surfMat), 3);
    const menGeo = new THREE.TorusGeometry(T.Ri - 0.03, 0.03, 10, 128);
    menGeo.rotateX(Math.PI / 2);
    this.meniscus = add(new THREE.Mesh(menGeo, addBlend(new THREE.MeshBasicMaterial({ color: '#e8fbff', opacity: 0.55, toneMapped: false }))), 4);

    // pedestal
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.78, PED_H, 96),
      new THREE.MeshPhysicalMaterial({ color: FX.pedestalColor || '#0f2d66', metalness: 0.65, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1 }),
    );
    body.position.y = -PED_H / 2;
    g.add(body);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.46, 1.46, 0.04, 96),
      new THREE.MeshPhysicalMaterial({ color: '#dfe9f5', metalness: 0.9, roughness: 0.18 }),
    );
    plate.position.y = -0.015;
    g.add(plate);
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#6FE3D3', toneMapped: false });
    const ringGeo = new THREE.TorusGeometry(1.64, 0.032, 12, 160);
    ringGeo.rotateX(Math.PI / 2);
    const ring1 = new THREE.Mesh(ringGeo, this.ringMat);
    ring1.position.y = -0.03;
    g.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.018, 8, 160).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: FX.ring2Color || '#2E6CE0', toneMapped: false }));
    ring2.position.y = -PED_H + 0.03;
    g.add(ring2);

    // back-light glow + floor pool
    this.glowMat = addBlend(new THREE.MeshBasicMaterial({ map: this.radial, color: '#6FE3D3', opacity: 0.5, toneMapped: false }));
    const back = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.glowMat), 0);
    back.scale.set(6.5, 7.5, 1);
    back.position.set(0, T.H * 0.45, -2.2);
    this.poolMat = addBlend(new THREE.MeshBasicMaterial({ map: this.radial, color: '#6FE3D3', opacity: 0.7, toneMapped: false }));
    const pool = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.poolMat), 0);
    pool.scale.set(4.6, 1, 4.6);
    pool.position.y = 0.012;

    // bubbles (0..39 ambient, 40..59 splash bursts)
    this.bubbleMesh = new THREE.InstancedMesh(this.smallSphere, new THREE.MeshPhysicalMaterial({
      color: '#ffffff', transparent: true, opacity: 0.5, roughness: 0, metalness: 0, envMapIntensity: 2.5, depthWrite: false,
    }), 60);
    this.bubbleMesh.frustumCulled = false;
    this.bubbleMesh.renderOrder = 4;
    g.add(this.bubbleMesh);
    this.bubbles = Array.from({ length: 60 }, () => ({ x: 0, y: 0, z: 0, s: 0, sp: 0, ph: Math.random() * 6.28, alive: false }));

    // cytokine "chemistry" suspended in the liquid
    const R = rng(77);
    this.medMesh = new THREE.InstancedMesh(this.smallSphere, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.15 }), 30);
    this.medMesh.frustumCulled = false;
    g.add(this.medMesh);
    this.meds = Array.from({ length: 30 }, (_, i) => {
      const a = R() * Math.PI * 2;
      const rr = Math.sqrt(R()) * (T.Ri - 0.2);
      this.medMesh.setColorAt(i, new THREE.Color(MEDIATORS[i % MEDIATORS.length].color));
      return { x: Math.cos(a) * rr, z: Math.sin(a) * rr * 0.7, f: R(), size: 0.075 + R() * 0.045, cur: 0, ph: R() * 6.28, sp: 0.4 + R() * 0.8 };
    });
    this.medMesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new V3();
    this._p = new V3();
  }

  buildSlots() {
    this.slots = {};
    BIOMARKERS.forEach((bm, i) => {
      const m = new THREE.Mesh(this.sphereGeo, this.materials[bm.key]);
      this.scene.add(m);
      this.slots[bm.key] = { mesh: m, pos: new V3(), radius: 0.5, k: 1, i, shake: 0 };
    });
  }

  buildVeil() {
    this.veilMat = new THREE.MeshBasicMaterial({ map: veilTex(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(140, 80), this.veilMat);
    this.veil.position.z = 1.5;
    this.veil.renderOrder = 20;
    this.veil.visible = false;
    this.scene.add(this.veil);
  }

  makeSwarm(count, rMin, rMax, size) {
    const mesh = new THREE.InstancedMesh(this.smallSphere, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.2 }), count);
    mesh.frustumCulled = false;
    const R = rng(count * 13 + 5);
    const items = Array.from({ length: count }, (_, i) => {
      mesh.setColorAt(i, new THREE.Color(MEDIATORS[i % MEDIATORS.length].color));
      const axis = new V3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
      const perp = new V3().crossVectors(axis, new V3(0.3, 1, 0.2)).normalize().multiplyScalar(rMin + R() * (rMax - rMin));
      return { axis, perp, sp: 0.15 + R() * 0.35, ph: R() * 6.28, s: size * (0.7 + R() * 0.6) };
    });
    mesh.instanceColor.needsUpdate = true;
    const q = new THREE.Quaternion();
    const p = new V3();
    const m = new THREE.Matrix4();
    const sv = new V3();
    const update = (t, k = 1) => {
      items.forEach((it, i) => {
        q.setFromAxisAngle(it.axis, t * it.sp + it.ph);
        p.copy(it.perp).applyQuaternion(q);
        sv.setScalar(it.s * k);
        m.compose(p, q, sv);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    return { mesh, update };
  }

  buildAttract() {
    const g = (this.attract = new THREE.Group());
    this.scene.add(g);
    const core = new THREE.Mesh(this.sphereGeo, new THREE.MeshPhysicalMaterial({
      color: '#0d3a7a', emissive: '#1b6fd0', emissiveIntensity: 0.55, roughness: 0.1, clearcoat: 1, metalness: 0.25,
    }));
    core.scale.setScalar(0.2);
    g.add(core);
    this.attractCore = core;
    const halo = new THREE.Sprite(addBlend(new THREE.SpriteMaterial({ map: this.radial, color: '#6FE3D3', opacity: 0.9, toneMapped: false })));
    halo.scale.setScalar(1.3);
    g.add(halo);
    const ringM = addBlend(new THREE.MeshBasicMaterial({ color: '#6FE3D3', opacity: 0.55, toneMapped: false }));
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.006, 8, 200), ringM);
    r1.rotation.set(1.25, 0.2, 0);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.004, 8, 200), addBlend(new THREE.MeshBasicMaterial({ color: '#5B8CFF', opacity: 0.6, toneMapped: false })));
    r2.rotation.set(-0.9, 0.6, 0.3);
    g.add(r1, r2);
    this.attractRings = [r1, r2];
    this.attractOrb = BIOMARKERS.map((bm, i) => {
      const piv = new THREE.Group();
      piv.rotation.set(0.42 * (i - 2), 0, i % 2 ? 0.45 : -0.45);
      const m = new THREE.Mesh(this.sphereGeo, this.materials[bm.key]);
      m.scale.setScalar(0.155);
      piv.add(m);
      g.add(piv);
      return { piv, m, r: 0.56 + (i % 3) * 0.12, sp: 0.32 + i * 0.05, ph: i * 1.26 };
    });
    this.attractLinePos = new Float32Array(5 * 2 * 3);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.attractLinePos, 3));
    this.attractLines = new THREE.LineSegments(lg, addBlend(new THREE.LineBasicMaterial({ color: '#6FE3D3', opacity: 0.7, toneMapped: false })));
    this.attractLines.frustumCulled = false;
    g.add(this.attractLines);
    this.attractSwarm = this.makeSwarm(42, 0.82, 1.12, 0.032);
    g.add(this.attractSwarm.mesh);
  }

  // ---------------------------------------------------------------- interaction
  counts() {
    const c = Object.fromEntries(KEYS.map((k) => [k, 0]));
    for (const b of this.balls) if (b.state === 'incoming' || b.state === 'phys' || b.state === 'fail') c[b.key]++;
    return c;
  }

  emit() { this.hooks.onCounts(this.counts()); }

  makeBall(key) {
    const m = new THREE.Mesh(this.sphereGeo, this.materials[key]);
    this.scene.add(m);
    return m;
  }

  beginSlotDrag(key, x, y) {
    if (this.mode !== 'play' || this.drag) return false;
    const slot = this.slots[key];
    if (!this.hooks.canAdd(key)) { this.hooks.onFull(key); slot.shake = 1; sfx.error(); return false; }
    const m = this.makeBall(key);
    m.position.copy(slot.pos);
    m.scale.setScalar(slot.radius);
    m.quaternion.copy(slot.mesh.quaternion);
    const b = { key, mesh: m, p: new V3(), prev: new V3(), v: new V3(), state: 'drag' };
    this.drag = { ball: b, source: 'slot', x0: x, y0: y, t0: performance.now(), moved: 0, target: slot.pos.clone(), scaleTarget: slot.radius * 1.15 };
    slot.k = 0.45;
    sfx.pick();
    return true;
  }

  tryPickTubeBall(x, y) {
    if (this.mode !== 'play' || this.drag) return false;
    if (this.hooks.canTapRemove && !this.hooks.canTapRemove()) return false;
    const cands = this.balls.filter((b) => b.state === 'phys');
    if (!cands.length) return false;
    this.raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), this.camera);
    const hits = this.raycaster.intersectObjects(cands.map((b) => b.mesh), false);
    if (!hits.length) return false;
    const b = cands.find((c) => c.mesh === hits[0].object);
    this.balls.splice(this.balls.indexOf(b), 1);
    b.state = 'drag';
    this.scene.attach(b.mesh);
    this.emit();
    this.drag = { ball: b, source: 'tube', x0: x, y0: y, t0: performance.now(), moved: 0, target: b.mesh.position.clone(), scaleTarget: this.tubeScale * BR * 1.15 };
    sfx.pick();
    return true;
  }

  dragMove(x, y) {
    const d = this.drag;
    if (!d) return;
    d.moved = Math.max(d.moved, Math.hypot(x - d.x0, y - d.y0));
    if (d.moved > 6) {
      d.target = this.toWorld(x, y, DRAG_Z);
      d.scaleTarget = this.tubeScale * BR * 1.15;
    }
    this.setHover(d.moved > 6 && this.hooks.overTube(x, y));
  }

  dragEnd(x, y) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.setHover(false);
    const tap = d.moved < 14 && performance.now() - d.t0 < 450;
    const b = d.ball;
    if (d.source === 'slot') {
      if ((tap && (!this.hooks.canTap || this.hooks.canTap())) || (!tap && this.hooks.overTube(x, y))) {
        if (this.hooks.canAdd(b.key)) this.sendToTube(b, tap);
        else { this.hooks.onFull(b.key); sfx.error(); this.flyToSlot(b); }
      } else this.flyToSlot(b);
    } else if (!tap && this.hooks.overTube(x, y)) this.sendToTube(b, false);
    else this.flyToSlot(b);
  }

  cancelDrag() {
    if (!this.drag) return;
    const b = this.drag.ball;
    this.drag = null;
    this.setHover(false);
    this.scene.remove(b.mesh);
  }

  sendToTube(b, arc) {
    b.state = 'incoming';
    if (!this.balls.includes(b)) this.balls.push(b);
    this.emit();
    const m = b.mesh;
    const start = m.position.clone();
    const s0 = m.scale.x;
    const mouth = new V3((Math.random() - 0.5) * 0.5, T.H + 0.85, (Math.random() - 0.5) * 0.2);
    const end = this.tube.localToWorld(mouth.clone());
    const ctrl = start.clone().lerp(end, 0.5);
    ctrl.y += arc ? 3.2 : 0.8;
    ctrl.z += 1.6;
    const s1 = this.tubeScale * BR;
    const spin = (Math.random() - 0.5) * 0.3;
    this.tween({
      dur: arc ? 0.6 : 0.32,
      ease: E.inOutCubic,
      update: (k) => { bezier(start, ctrl, end, k, m.position); m.scale.setScalar(s0 + (s1 - s0) * k); m.rotation.z += spin; },
      done: () => {
        if (b.state !== 'incoming') return;
        this.tube.attach(m);
        b.p.copy(m.position);
        b.prev.copy(b.p);
        b.v.set(0, -4.5, 0);
        b.state = 'phys';
        sfx.drop();
      },
    });
  }

  flyToSlot(b) {
    const i = this.balls.indexOf(b);
    if (i >= 0) { this.balls.splice(i, 1); this.emit(); }
    b.state = 'out';
    const m = b.mesh;
    if (m.parent !== this.scene) this.scene.attach(m);
    const slot = this.slots[b.key];
    const start = m.position.clone();
    const s0 = m.scale.x;
    const ctrl = start.clone().lerp(slot.pos, 0.5);
    ctrl.y += 1.6;
    ctrl.z += 1.5;
    sfx.back();
    this.tween({
      dur: 0.5,
      ease: E.inOutCubic,
      update: (k) => { bezier(start, ctrl, slot.pos, k, m.position); m.scale.setScalar(s0 + (slot.radius - s0) * k); },
      done: () => { this.scene.remove(m); slot.k = 1.25; },
    });
  }

  // programmatic add (demo / attract loops): fly a ball from its slot into the tube
  autoAdd(key) {
    if (this.mode !== 'play' || !this.hooks.canAdd(key)) return false;
    const slot = this.slots[key];
    const m = this.makeBall(key);
    m.position.copy(slot.pos);
    m.scale.setScalar(slot.radius);
    this.sendToTube({ key, mesh: m, p: new V3(), prev: new V3(), v: new V3(), state: 'new' }, true);
    return true;
  }

  removeOne(key) {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.key === key && b.state === 'phys') { this.flyToSlot(b); return true; }
    }
    return false;
  }

  // every ball in the tube flies back to its own row (staggered), leaving the tube empty
  returnAll() {
    this.cancelDrag();
    const balls = this.balls.filter((b) => b.state === 'phys' || b.state === 'incoming');
    balls.forEach((b, i) => this.tween({ dur: 0.01, delay: i * 0.08, done: () => { if (this.balls.includes(b)) this.flyToSlot(b); } }));
  }

  clearTube() {
    for (const b of this.balls) {
      const m = b.mesh;
      const s0 = m.scale.x;
      b.state = 'out';
      this.tween({ dur: 0.35, ease: E.inCubic, update: (k) => m.scale.setScalar(s0 * (1 - k)), done: () => m.parent && m.parent.remove(m) });
    }
    this.balls = [];
    this.emit();
  }

  splash(p) {
    this.ripple = 1;
    let n = 0;
    for (let i = 40; i < 60 && n < 7; i++) {
      const b = this.bubbles[i];
      if (b.alive) continue;
      b.alive = true;
      b.x = p.x + (Math.random() - 0.5) * 0.5;
      b.z = p.z + (Math.random() - 0.5) * 0.3;
      b.y = this.liquidLevel - 0.15 - Math.random() * 0.35;
      b.s = 0.03 + Math.random() * 0.05;
      b.sp = 0.9 + Math.random() * 1.2;
      n++;
    }
    sfx.plop();
  }

  // ---------------------------------------------------------------- simulation
  stepPhysics(dt) {
    const phys = this.balls.filter((b) => b.state === 'phys');
    if (!phys.length) return;
    const floorY = T.base + BR;
    const lim = T.Ri - BR - 0.005;
    const zl = 0.42;
    const lvl = this.liquidLevel;
    for (const b of phys) {
      b.prev.copy(b.p);
      b.above = b.p.y > lvl;
      b.v.y -= FX.gravity * dt;
      b.v.multiplyScalar(b.p.y < lvl ? 0.985 : 0.999);
      b.p.addScaledVector(b.v, dt);
    }
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < phys.length; i++) {
        for (let j = i + 1; j < phys.length; j++) {
          const a = phys[i].p;
          const c = phys[j].p;
          const dx = a.x - c.x, dy = a.y - c.y, dz = a.z - c.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const min = BR * 2;
          if (d2 < min * min && d2 > 1e-9) {
            const d = Math.sqrt(d2);
            const k = ((min - d) / d) * 0.5;
            a.x += dx * k; a.y += dy * k; a.z += dz * k;
            c.x -= dx * k; c.y -= dy * k; c.z -= dz * k;
          }
        }
      }
      for (const b of phys) {
        const p = b.p;
        if (p.y < T.H + 0.3) {
          const r = Math.hypot(p.x, p.z);
          if (r > lim) { const s = lim / r; p.x *= s; p.z *= s; }
          if (p.z > zl) p.z = zl;
          if (p.z < -zl) p.z = -zl;
        }
        if (p.y < floorY) p.y = floorY;
      }
    }
    for (const b of phys) {
      b.v.subVectors(b.p, b.prev).divideScalar(dt);
      if (b.p.y <= floorY + 1e-3) { b.v.x *= 0.9; b.v.z *= 0.9; }
      if (b.above && b.p.y <= lvl && b.v.y < -1.2) this.splash(b.p);
      const dx = b.p.x - b.prev.x;
      const dz = b.p.z - b.prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-5) {
        this._q.setFromAxisAngle(this._p.set(dz / dist, 0, -dx / dist), (dist / BR) * 0.8);
        b.mesh.quaternion.premultiply(this._q);
      }
      b.mesh.position.copy(b.p);
    }
  }

  updateLiquid(dt, t) {
    const submerged = this.balls.filter((b) => b.state === 'phys' && b.p.y < this.liquidLevel + BR * 0.5).length;
    const target = LIQ_BASE + submerged * FX.liquidRise;
    this.liquidLevel += (target - this.liquidLevel) * Math.min(1, dt * 4);
    this.ripple *= Math.exp(-dt * 3);
    const lvl = this.liquidLevel + Math.sin(t * 9) * 0.018 * this.ripple;
    this.liquid.scale.y = Math.max(0.001, lvl - T.base);
    this.surface.position.y = lvl;
    this.meniscus.position.y = lvl;
    const s = 1 + Math.sin(t * 11) * 0.012 * this.ripple;
    this.surface.scale.set(s, 1, s);
    const c = levelColor(this.levelSmooth, this._c || (this._c = new THREE.Color()));
    const tint = (this._c2 || (this._c2 = new THREE.Color())).set(FX.liquidColor).lerp(c, Math.min(1, this.levelSmooth * 0.8));
    this.liqMat.color.copy(tint);
    this.liqMat.emissive.copy(tint).multiplyScalar(0.22);
    this.surfMat.color.copy(tint).lerp(new THREE.Color('#ffffff'), 0.45);
    this.surfMat.emissive.copy(tint).multiplyScalar(0.4);
  }

  updateBubbles(dt, t) {
    const ambient = Math.min(40, Math.round((4 + this.levelSmooth * 6 + this.boil * 30) * FX.bubbles));
    const lvl = this.liquidLevel;
    for (let i = 0; i < 60; i++) {
      const b = this.bubbles[i];
      if (i < 40) {
        if (i < ambient && !b.alive) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * (T.Ri - 0.14);
          b.x = Math.cos(a) * r; b.z = Math.sin(a) * r * 0.8;
          b.y = T.base + 0.05 + Math.random() * 0.2;
          b.s = 0.022 + Math.random() * 0.04;
          b.sp = (0.45 + Math.random() * 0.6) * (1 + this.boil * 1.5);
          b.alive = true;
        }
      }
      if (b.alive) {
        b.y += b.sp * dt;
        if (b.y > lvl - 0.03) b.alive = false;
      }
      this._p.set(b.x + Math.sin(t * 3 + b.ph) * 0.03, b.y, b.z);
      this._s.setScalar(b.alive ? b.s : 0);
      this._m.compose(this._p, this._q.identity(), this._s);
      this.bubbleMesh.setMatrixAt(i, this._m);
    }
    this.bubbleMesh.instanceMatrix.needsUpdate = true;
  }

  updateMediators(dt, t) {
    const per = [0, 6, 12, 19, 28];
    const active = FX.mediators ? Math.min(30, Math.round((per[Math.round(this.levelSmooth)] || 0) * FX.mediatorDensity)) : 0;
    const top = this.liquidLevel - 0.16;
    const bot = T.base + 0.14;
    this.meds.forEach((m, i) => {
      const tgt = i < active ? m.size : 0;
      m.cur += (tgt - m.cur) * Math.min(1, dt * 3);
      const y = bot + ((m.f + Math.sin(t * 0.3 * m.sp + m.ph) * 0.08 + 1) % 1) * Math.max(0.05, top - bot);
      this._p.set(m.x + Math.sin(t * m.sp + m.ph) * 0.09, y, m.z + Math.cos(t * m.sp * 0.8 + m.ph) * 0.06);
      this._s.setScalar(m.cur);
      this._m.compose(this._p, this._q.identity(), this._s);
      this.medMesh.setMatrixAt(i, this._m);
    });
    this.medMesh.instanceMatrix.needsUpdate = true;
  }

  updateGlow(dt, t) {
    this.hoverK += ((this.hover ? 1 : 0) - this.hoverK) * Math.min(1, dt * 8);
    const c = levelColor(this.levelSmooth, this._c3 || (this._c3 = new THREE.Color()));
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    this.failFlash *= Math.exp(-dt * 1.6);
    const ff = Math.min(1, this.failFlash) * (0.6 + 0.4 * Math.sin(t * 22));
    c.lerp(this.failCol, Math.min(1, this.failFlash));
    this.ringMat.color.copy(c).lerp(new THREE.Color('#ffffff'), this.hoverK * (0.4 + pulse * 0.4));
    this.glowMat.color.copy(c);
    this.glowMat.opacity = (0.38 + this.levelSmooth * 0.06 + this.hoverK * (0.35 + pulse * 0.25) + this.boil * 0.5 + ff * 0.6) * FX.glow;
    this.poolMat.color.copy(c);
    this.poolMat.opacity = (0.6 + this.hoverK * 0.4) * FX.glow;
    this.fresMat.uniforms.uColor.value.set(FX.rimColor).lerp(new THREE.Color('#ffffff'), this.hoverK * 0.6).lerp(this.failCol, Math.min(1, this.failFlash));
    this.fresMat.uniforms.uStrength.value = FX.rimStrength + this.hoverK * 0.8 + this.boil + ff;
  }

  // ---------------------------------------------------------------- cluster formation
  formCluster(cluster, anchorRect, onReveal) {
    this.cancelDrag();
    this.mode = 'forming';
    const col = new THREE.Color(cluster.glow);
    const center = this.toWorld(anchorRect.left + anchorRect.width / 2, anchorRect.top + anchorRect.height / 2, MOL_Z);
    const R = anchorRect.width * 0.5 * this.wpp(MOL_Z) * 0.6;
    const mol = (this.mol = new THREE.Group());
    mol.position.copy(center);
    this.scene.add(mol);
    this.molSpin = 0;

    // boil + veil
    this.tween({ dur: 0.6, update: (k) => { this.boil = k; } });
    this.veil.visible = true;
    this.tween({ dur: 0.9, delay: 0.2, ease: E.inOutCubic, update: (k) => { this.veilMat.opacity = k; }, done: () => { this.tube.visible = false; this.slotsVisible = false; this.boil = 0; } });

    const balls = this.balls.filter((b) => b.state === 'phys' || b.state === 'incoming');
    this.balls = [];
    this.molBalls = balls; // kept so "Form Another Cluster" can send them back into the jar
    const order = ['irf', 'srf', 'elm', 'ez', 'ihrf'];
    balls.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    const n = balls.length;
    const pts = fib(n).map((p) => p.multiplyScalar(R));
    const ballR = R * (n <= 4 ? 0.3 : n <= 7 ? 0.26 : 0.22);
    let arrived = 0;

    balls.forEach((b, i) => {
      b.state = 'form';
      const m = b.mesh;
      let start, s0, ctrl;
      const end = center.clone().add(pts[i]);
      this.tween({
        dur: 1.15,
        delay: 0.45 + i * 0.1,
        ease: E.inOutCubic,
        start: () => {
          this.scene.attach(m);
          start = m.position.clone();
          s0 = m.scale.x;
          ctrl = start.clone().lerp(end, 0.4);
          ctrl.y += R * 1.6;
          ctrl.z += 3;
        },
        update: (k) => { bezier(start, ctrl, end, k, m.position); m.scale.setScalar(s0 + (ballR - s0) * k); m.rotation.y += 0.08; },
        done: () => {
          mol.attach(m);
          m.position.copy(pts[i]);
          m.lookAt(this.camera.position);
          sfx.node(i);
          arrived++;
          if (arrived === n) this.bond(pts, R, ballR, col, onReveal);
        },
      });
    });
    sfx.submit();
  }

  bond(pts, R, ballR, col, onReveal) {
    const mol = this.mol;
    sfx.form();
    const coreMat = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.12, clearcoat: 1, metalness: 0.15 });
    const core = new THREE.Mesh(this.sphereGeo, coreMat);
    core.scale.setScalar(0.0001);
    mol.add(core);
    this.molCore = core;
    this.tween({ dur: 0.9, ease: E.outElastic, update: (k) => core.scale.setScalar(Math.max(0.0001, R * 0.3 * k)) });

    const halo = new THREE.Sprite(addBlend(new THREE.SpriteMaterial({ map: this.radial, color: col, opacity: 0, toneMapped: false })));
    halo.scale.setScalar(R * 3.2);
    halo.renderOrder = 25;
    mol.add(halo);
    this.molHalo = halo;
    this.tween({ dur: 0.8, update: (k) => { halo.material.opacity = k * 0.95; } });

    const bondGeo = new THREE.CylinderGeometry(1, 1, 1, 18, 1);
    bondGeo.translate(0, 0.5, 0);
    const bondMat = new THREE.MeshPhysicalMaterial({ color: '#e9f7ff', emissive: col, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.3, clearcoat: 1 });
    const addBond = (from, to, thick, delay) => {
      const dir = to.clone().sub(from);
      const len = dir.length();
      const cyl = new THREE.Mesh(bondGeo, bondMat);
      cyl.position.copy(from);
      cyl.quaternion.setFromUnitVectors(UP, dir.normalize());
      cyl.scale.set(thick, 0.0001, thick);
      mol.add(cyl);
      this.tween({ dur: 0.45, delay, ease: E.outCubic, update: (k) => { cyl.scale.y = Math.max(0.0001, len * k); } });
    };
    pts.forEach((p, i) => addBond(new V3(), p, R * 0.04, 0.25 + i * 0.06));
    let nb = 0;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if (pts[i].distanceTo(pts[j]) < R * 1.3) addBond(pts[i], pts[j], R * 0.018, 0.6 + nb++ * 0.03);
      }
    }

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(R * 1.55, R * 0.01, 8, 220), addBlend(new THREE.MeshBasicMaterial({ color: col, opacity: 0.9, toneMapped: false })));
    ringA.rotation.set(1.2, 0.15, 0);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(R * 1.35, R * 0.006, 8, 220), addBlend(new THREE.MeshBasicMaterial({ color: '#9EEBFF', opacity: 0.6, toneMapped: false })));
    ringB.rotation.set(-0.8, 0.7, 0.3);
    ringA.scale.setScalar(0.0001);
    ringB.scale.setScalar(0.0001);
    mol.add(ringA, ringB);
    this.tween({ dur: 0.9, delay: 0.4, ease: E.outBack, update: (k) => { ringA.scale.setScalar(Math.max(0.0001, k)); ringB.scale.setScalar(Math.max(0.0001, k)); } });

    if (FX.holo) this.buildPlatform(R, col);

    const swarm = this.makeSwarm(28, R * 1.2, R * 1.75, R * 0.05);
    mol.add(swarm.mesh);
    this.molSwarm = swarm;
    this.molSwarmK = 0;
    this.tween({ dur: 1, delay: 0.5, update: (k) => { this.molSwarmK = k; } });
    this.molSpin = 1;

    // shockwave
    const shock = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 160), addBlend(new THREE.MeshBasicMaterial({ color: col, opacity: 1, toneMapped: false, side: THREE.DoubleSide })));
    shock.position.copy(mol.position);
    shock.renderOrder = 26;
    shock.scale.setScalar(0.0001);
    this.scene.add(shock);
    this.tween({
      dur: 1.3,
      delay: 0.75,
      ease: E.outCubic,
      start: () => { sfx.reveal(); onReveal && onReveal(); },
      update: (k) => { shock.scale.setScalar(Math.max(0.0001, R * 4.5 * k)); shock.material.opacity = 1 - k; },
      done: () => { this.scene.remove(shock); },
    });
    this.tween({ dur: 0.5, delay: 0.75, update: (k) => { halo.scale.setScalar(R * (3.2 + Math.sin(k * Math.PI) * 1.6)); } });
    this.mode = 'result';
  }

  // 3D light platform under the result cluster (client reference): a dark podium with glowing edge rings,
  // a turning HUD ring on the floor and soft light rising from it. One small group, two rotations per frame.
  buildPlatform(R, col) {
    if (!this.hudTexture) { this.hudTexture = hudTex(); this.beamTexture = beamTex(); }
    const c1 = new THREE.Color(FX.holoColor || '#9fd8ff');
    const c2 = new THREE.Color(cfg.theme.pink || '#e5578b').lerp(new THREE.Color(cfg.theme.violet2 || '#a25cf7'), 0.35);
    const op = FX.holoOpacity;
    const g = new THREE.Group();
    g.position.copy(this.mol.position);
    g.position.y -= R * 1.4;
    g.rotation.x = 0.36; // tilt the top towards the visitor
    this.scene.add(g);
    const PR = R * 0.95;
    const PH = R * 0.17;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR * 1.04, PH, 72, 1), new THREE.MeshStandardMaterial({ color: FX.pedestalColor || '#1c1d74', metalness: 0.7, roughness: 0.3, emissive: '#120c3a', emissiveIntensity: 0.6 }));
    body.position.y = -PH / 2;
    g.add(body);
    const edgeMat = new THREE.MeshBasicMaterial({ color: c1, toneMapped: false, transparent: true, opacity: 0 });
    const edgeTop = new THREE.Mesh(new THREE.TorusGeometry(PR, R * 0.018, 8, 120).rotateX(Math.PI / 2), edgeMat);
    const edgeBot = new THREE.Mesh(new THREE.TorusGeometry(PR * 1.04, R * 0.012, 8, 120).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: c2, toneMapped: false, transparent: true, opacity: 0 }));
    edgeBot.position.y = -PH;
    g.add(edgeTop, edgeBot);
    const disk = (size, tint, y) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), addBlend(new THREE.MeshBasicMaterial({ map: this.hudTexture, color: tint, opacity: 0, toneMapped: false })));
      m.position.y = y;
      m.renderOrder = 22;
      g.add(m);
      return m;
    };
    const top = disk(PR * 1.9, c1, 0.002);
    const floorA = disk(PR * 2.7, c2, -PH - 0.01);
    const floorB = disk(PR * 2.1, c1, -PH - 0.005);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(PR * 3.6, PR * 3.6).rotateX(-Math.PI / 2), addBlend(new THREE.MeshBasicMaterial({ map: this.radial, color: c1.clone().lerp(c2, 0.5), opacity: 0, toneMapped: false })));
    glow.position.y = -PH - 0.02;
    g.add(glow);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(PR * 0.9, PR * 0.97, R * 1.5, 48, 1, true), addBlend(new THREE.MeshBasicMaterial({ map: this.beamTexture, color: c1, opacity: 0, toneMapped: false, side: THREE.DoubleSide })));
    beam.position.y = R * 0.75;
    beam.renderOrder = 21;
    g.add(beam);
    this.platform = { g, top, floorA, floorB, beam, glow, edgeMat, edgeBot, k: 0, op };
    this.tween({ dur: 1.0, delay: 0.3, ease: E.outCubic, update: (k) => { this.platform.k = k; g.scale.setScalar(0.85 + 0.15 * k); } });
  }

  updatePlatform(t) {
    const P = this.platform;
    const sp = FX.holoSpeed;
    const k = P.k * P.op;
    P.top.rotation.y = t * 0.25 * sp;
    P.floorA.rotation.y = -t * 0.12 * sp;
    P.floorB.rotation.y = t * 0.18 * sp;
    const pulse = 0.85 + Math.sin(t * 2.2) * 0.15;
    P.top.material.opacity = k * 0.9;
    P.floorA.material.opacity = k * 0.75;
    P.floorB.material.opacity = k * 0.6;
    P.glow.material.opacity = k * 0.55 * pulse;
    P.beam.material.opacity = k * 0.28 * pulse;
    P.edgeMat.opacity = Math.min(1, k * 1.2);
    P.edgeBot.material.opacity = Math.min(1, k);
  }

  // ---------------------------------------------------------------- failed formation
  // Balls lift out of the tube and try to bond, the cluster destabilises (shake + red flash),
  // then breaks apart and every ball falls back into the tube so the visitor can adjust the mix.
  failCluster(onDone) {
    this.cancelDrag();
    const balls = this.balls.filter((b) => b.state === 'phys' || b.state === 'incoming');
    if (!balls.length) { onDone && onDone(); return; }
    this.mode = 'failing';
    const s = this.tubeScale;
    const center = this.tube.localToWorld(new V3(0, T.H * 0.62, 0));
    center.z += 3;
    const R = s * (0.9 + Math.min(balls.length, 10) * 0.05);
    const pts = fib(balls.length).map((p) => p.multiplyScalar(R));
    let arrived = 0;
    this.tween({ dur: 0.5, update: (k) => { this.boil = k * 0.8; } });
    sfx.submit();

    const fallBack = () => {
      sfx.scatter();
      this.boil = 0;
      let back = 0;
      balls.forEach((b, i) => {
        const from = b.mesh.position.clone();
        const out = center.clone().add(pts[i].clone().normalize().multiplyScalar(R * 2.4));
        this.tween({
          dur: 0.32,
          ease: E.outCubic,
          update: (k) => b.mesh.position.lerpVectors(from, out, k),
          done: () => this.tween({
            dur: 0.01,
            delay: i * 0.07,
            done: () => {
              this.sendToTube(b, true);
              if (++back === balls.length) this.tween({ dur: 0.9, done: () => { this.mode = 'play'; onDone && onDone(); } });
            },
          }),
        });
      });
    };

    const destabilise = () => {
      sfx.fail();
      this.failFlash = 1.6;
      const halo = new THREE.Sprite(addBlend(new THREE.SpriteMaterial({ map: this.radial, color: this.failCol, opacity: 0, toneMapped: false })));
      halo.position.copy(center);
      halo.renderOrder = 25;
      this.scene.add(halo);
      this.tween({ dur: 1.1, ease: E.linear, update: (k) => { halo.material.opacity = Math.sin(k * Math.PI) * 0.9; halo.scale.setScalar(R * (2.4 + k * 1.6)); }, done: () => this.scene.remove(halo) });
      this.tween({
        dur: 0.95,
        ease: E.linear,
        update: (k) => {
          const a = R * 0.22 * k;
          balls.forEach((b, i) => {
            b.mesh.position.copy(center).add(pts[i]);
            b.mesh.position.x += (Math.random() - 0.5) * a;
            b.mesh.position.y += (Math.random() - 0.5) * a;
            b.mesh.position.z += (Math.random() - 0.5) * a;
          });
        },
        done: fallBack,
      });
    };

    balls.forEach((b, i) => {
      b.state = 'fail';
      const m = b.mesh;
      let start, ctrl;
      const end = center.clone().add(pts[i]);
      this.tween({
        dur: 0.85,
        delay: 0.15 + i * 0.06,
        ease: E.inOutCubic,
        start: () => {
          this.scene.attach(m);
          start = m.position.clone();
          ctrl = start.clone().lerp(end, 0.5);
          ctrl.y += R * 1.2;
          ctrl.z += 1.5;
        },
        update: (k) => { bezier(start, ctrl, end, k, m.position); m.rotation.y += 0.06; },
        done: () => { if (++arrived === balls.length) destabilise(); },
      });
    });
  }

  // "Form Another Cluster", keeping the visitor's mix: the balls leave the cluster and drop back into the jar
  // Each ball glides straight to its own resting spot inside the jar (packed from the floor up, no overlaps),
  // so nothing collides, bounces or splashes, and it plays silently.
  returnClusterToTube() {
    const balls = this.molBalls || [];
    balls.forEach((b) => this.scene.attach(b.mesh));
    this.resetToPlay();
    if (!balls.length) return;

    // resting spots in tube space: rows from the floor up, spaced so no two balls touch
    const lim = T.Ri - BR - 0.02;
    const gap = BR * 2.06;
    const perRow = Math.max(1, Math.floor((2 * lim) / gap) + 1);
    const spots = balls.map((_, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const n = Math.min(perRow, balls.length - row * perRow);
      const x = n === 1 ? 0 : -lim + (2 * lim * col) / (n - 1);
      return new V3(n === 1 ? 0 : x * (Math.min(1, ((n - 1) * gap) / (2 * lim))), T.base + BR + row * gap, row % 2 ? 0.12 : -0.12);
    });
    // settle the spots offline with the same rules as the jar physics (gravity, ball contact, walls, floor),
    // so the balls land exactly where they will rest and nothing moves once physics takes over
    {
      const floorY = T.base + BR;
      const wl = T.Ri - BR - 0.005;
      const P = spots.map((s) => ({ p: s.clone(), q: s.clone() }));
      const dt = 1 / 120;
      for (let step = 0; step < 360; step++) {
        for (const o of P) { const vy = (o.p.y - o.q.y) * 0.9; const vx = (o.p.x - o.q.x) * 0.9; const vz = (o.p.z - o.q.z) * 0.9; o.q.copy(o.p); o.p.x += vx; o.p.z += vz; o.p.y += vy - FX.gravity * dt * dt; }
        for (let it = 0; it < 5; it++) {
          for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
            const a = P[i].p, c = P[j].p;
            const dx = a.x - c.x, dy = a.y - c.y, dz = a.z - c.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            const min = BR * 2;
            if (d2 < min * min && d2 > 1e-9) { const d = Math.sqrt(d2); const k = ((min - d) / d) * 0.5; a.x += dx * k; a.y += dy * k; a.z += dz * k; c.x -= dx * k; c.y -= dy * k; c.z -= dz * k; }
          }
          for (const o of P) {
            const p = o.p; const r = Math.hypot(p.x, p.z);
            if (r > wl) { p.x *= wl / r; p.z *= wl / r; }
            p.z = Math.max(-0.42, Math.min(0.42, p.z));
            if (p.y < floorY) p.y = floorY;
          }
        }
      }
      P.forEach((o, i) => spots[i].copy(o.p));
      spots.sort((a, c) => a.y - c.y);
    }
    // lowest balls of the cluster take the lowest spots, left ones the left spots — paths barely cross
    const order = balls.map((b, i) => i).sort((a, c) => balls[a].mesh.position.y - balls[c].mesh.position.y);
    const rows = [];
    order.forEach((bi, k) => { const r = Math.floor(k / perRow); (rows[r] = rows[r] || []).push(bi); });
    const assign = new Array(balls.length);
    let si = 0;
    rows.forEach((r) => r.sort((a, c) => balls[a].mesh.position.x - balls[c].mesh.position.x).forEach((bi) => { assign[bi] = spots[si++]; }));

    const s1 = this.tubeScale * BR;
    // physics takes over only once every ball sits in its spot — a ball settling early would fall into a spot
    // that another ball is still flying to, and the overlap would launch them out of the jar
    let landed = 0;
    const settle = () => {
      if (++landed < balls.length) return;
      for (const b of balls) {
        if (b.state !== 'incoming') continue;
        b.p.copy(b.mesh.position);
        b.prev.copy(b.p);
        b.v.set(0, 0, 0);
        b.above = false;
        b.state = 'phys';
      }
    };
    balls.forEach((b, i) => {
      b.state = 'incoming';
      this.balls.push(b);
      const m = b.mesh;
      const local = assign[i];
      const start = m.position.clone();
      const s0 = m.scale.x;
      const c1 = new V3();
      const c2 = new V3();
      const end = new V3();
      this.tween({
        dur: 1.1,
        delay: 0.15 + spots.indexOf(local) * 0.06, // bottom spots fill first
        ease: E.inOutCubic,
        start: () => { start.copy(m.position); },
        update: (k) => {
          // recomputed every frame so the path follows the jar even if the layout shifts
          this.tube.localToWorld(end.copy(local));
          this.tube.localToWorld(c2.set(local.x, T.H + 1.4, local.z)); // straight down through the mouth
          c1.copy(start).lerp(c2, 0.35); c1.y = Math.max(start.y, c2.y) + 0.6;
          const u = 1 - k;
          m.position.set(0, 0, 0)
            .addScaledVector(start, u * u * u).addScaledVector(c1, 3 * u * u * k)
            .addScaledVector(c2, 3 * u * k * k).addScaledVector(end, k * k * k);
          m.scale.setScalar(s0 + (s1 - s0) * k);
        },
        done: () => {
          if (b.state === 'incoming') { this.tube.attach(m); m.position.copy(local); }
          settle();
        },
      });
    });
    this.emit();
  }

  // "Form Another Cluster", starting over: the cluster breaks apart, the balls fall away, then the jar is empty
  dropCluster(onDone) {
    const mol = this.mol;
    if (!mol) { this.resetToPlay(); if (onDone) onDone(); return; }
    this.mode = 'forming';
    this.molSpin = 0;
    sfx.scatter();
    const balls = this.molBalls || [];
    this.molBalls = null;
    const c = mol.position.clone();
    balls.forEach((b, i) => {
      const m = b.mesh;
      this.scene.attach(m);
      const p0 = m.position.clone();
      const v = p0.clone().sub(c).normalize().multiplyScalar(5 + Math.random() * 3);
      v.y += 3;
      const s0 = m.scale.x;
      const spin = (Math.random() - 0.5) * 0.4;
      this.tween({
        dur: 1.05,
        delay: i * 0.03,
        ease: E.linear,
        update: (k) => { m.position.set(p0.x + v.x * k, p0.y + v.y * k - 14 * k * k, p0.z + v.z * k); m.scale.setScalar(Math.max(0.0001, s0 * (1 - k * 0.6))); m.rotation.z += spin; },
        done: () => this.scene.remove(m),
      });
    });
    this.failFlash = 0.6;
    this.tween({ dur: 0.5, ease: E.inCubic, update: (k) => mol.scale.setScalar(Math.max(0.0001, 1 - k)) });
    if (this.platform) { const P = this.platform; const k0 = P.k; this.tween({ dur: 0.7, ease: E.inCubic, update: (k) => { P.k = k0 * (1 - k); P.g.scale.setScalar(Math.max(0.0001, 1 - k)); } }); }
    this.tween({ dur: 1.2, done: () => { this.resetToPlay(); if (onDone) onDone(); } });
  }

  resetToPlay() {
    this.molBalls = null;
    if (this.mol) {
      this.scene.remove(this.mol);
      this.mol = null;
    }
    this.molSwarm = null;
    if (this.platform) { this.scene.remove(this.platform.g); this.platform = null; }
    this.balls = [];
    this.tube.visible = true;
    this.slotsVisible = true;
    this.liquidLevel = LIQ_BASE;
    this.level = 0;
    const o = this.veilMat.opacity;
    this.tween({ dur: 0.6, update: (k) => { this.veilMat.opacity = o * (1 - k); }, done: () => { this.veil.visible = false; } });
    this.mode = 'play';
    this.layout();
    this.emit();
  }

  // ---------------------------------------------------------------- frame
  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    this.stepTweens(dt);
    if ((this._frameN = (this._frameN || 0) + 1) % 45 === 0 && this.mode !== 'forming' && this.mode !== 'result') this.layout();
    this.levelSmooth += (this.level - this.levelSmooth) * Math.min(1, dt * 2.5);

    if (this.tube.visible) {
      for (let i = 0; i < 3; i++) this.stepPhysics(dt / 3);
      this.updateLiquid(dt, t);
      this.updateBubbles(dt, t);
      this.updateMediators(dt, t);
      this.updateGlow(dt, t);
    }

    for (const key in this.slots) {
      const s = this.slots[key];
      const m = s.mesh;
      m.visible = this.slotsVisible && s.radius > 0;
      s.k += (1 - s.k) * Math.min(1, dt * 5);
      s.shake *= Math.exp(-dt * 6);
      m.position.copy(s.pos);
      m.position.x += Math.sin(t * 55) * s.shake * s.radius * 0.25;
      m.scale.setScalar(s.radius * s.k * (1 + Math.sin(t * 2.2 + s.i) * 0.025));
      m.rotation.set(Math.sin(t * 0.7 + s.i) * 0.14, Math.sin(t * 0.9 + s.i) * 0.5, 0);
    }

    if (this.drag) {
      const m = this.drag.ball.mesh;
      const k = 1 - Math.exp(-dt * 22);
      m.position.lerp(this.drag.target, k);
      m.scale.setScalar(m.scale.x + (this.drag.scaleTarget - m.scale.x) * k);
      m.rotation.y += dt * 1.2;
    }

    if (this.mol) {
      this.mol.rotation.y += dt * FX.moleculeSpin * this.molSpin;
      this.mol.rotation.x = Math.sin(t * 0.45) * 0.22 * this.molSpin;
      if (this.molCore) this.molCore.material.emissiveIntensity = 0.45 + Math.sin(t * 3) * 0.2;
      if (this.molSwarm) this.molSwarm.update(t, this.molSwarmK);
      if (this.platform) this.updatePlatform(t);
    }

    if (this.attract.visible) {
      const g = this.attract;
      g.rotation.y = Math.sin(t * 0.25) * 0.35;
      this.attractCore.scale.setScalar(0.2 * (1 + Math.sin(t * 2.4) * 0.04));
      this.attractRings[0].rotation.z = t * 0.3;
      this.attractRings[1].rotation.z = -t * 0.22;
      const lp = this.attractLinePos;
      this.attractOrb.forEach((o, i) => {
        o.piv.rotation.y = t * o.sp + o.ph;
        o.m.position.set(o.r, Math.sin(t * 1.2 + i) * 0.05, 0);
        o.m.rotation.y = -o.piv.rotation.y - g.rotation.y;
        o.m.getWorldPosition(this._p);
        g.worldToLocal(this._p);
        lp[i * 6 + 3] = this._p.x; lp[i * 6 + 4] = this._p.y; lp[i * 6 + 5] = this._p.z;
      });
      this.attractLines.geometry.attributes.position.needsUpdate = true;
      this.attractSwarm.update(t, 1);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
