// Central settings store. Defaults come from data.js (science content) plus the UI defaults below.
// The admin panel saves overrides to localStorage; on load they are deep-merged over the defaults.
// Every other module reads from `cfg` (or the re-exported aliases), never from data.js directly.
import * as D from './data.js';

export const STORE_KEY = 'dme-decoder-config-v1';
export const STATS_KEY = 'dme-decoder-stats-v1';

const clone = (o) => JSON.parse(JSON.stringify(o));

// Every switchable piece of the UI. `sel` is what gets hidden (and outlined in the admin live preview).
export const COMPONENTS = [
  // start screen
  { key: 'att.kicker', screen: 'start', label: 'Kicker', sel: '#attractStage .kicker' },
  { key: 'att.headline', screen: 'start', label: 'Headline', sel: '#attractStage .kv' },
  { key: 'att.line', screen: 'start', label: 'Intro line', sel: '.att-line' },
  { key: 'att.cta', screen: 'start', label: 'Start button', sel: '#btnStart' },
  { key: 'att.molecule', screen: 'start', label: 'Molecule panel', sel: '.att-bay' },
  { key: 'att.legend', screen: 'start', label: 'Ball legend', sel: '.att-legend' },
  { key: 'att.foot', screen: 'start', label: 'Footnote', sel: '#attFoot', def: false },
  { key: 'att.wave', screen: 'start', label: 'Bottom wave (old style)', sel: '.att-wave', def: false },
  { key: 'att.logo', screen: 'start', label: 'AbbVie logo', sel: '.att-logo' },
  { key: 'att.logo2', screen: 'start', label: 'Ozurdex logo', sel: '.att-logo2' },
  // play screen — header
  { key: 'top.kicker', screen: 'play', group: 'header', label: 'Kicker', sel: '.top .kicker' },
  { key: 'top.title', screen: 'play', group: 'header', label: 'Title', sel: '.top h1' },
  { key: 'top.goal', screen: 'play', group: 'header', label: 'Goal line', sel: '.goal' },
  { key: 'top.sound', screen: 'play', group: 'header', label: 'Sound button', sel: '#btnSound' },
  { key: 'top.restart', screen: 'play', group: 'header', label: 'Restart button', sel: '#btnRestart' },
  { key: 'top.logo', screen: 'play', group: 'header', label: 'AbbVie logo', sel: '.top .logo' },
  { key: 'top.logo2', screen: 'play', group: 'header', label: 'Ozurdex logo', sel: '.top .logo2' },
  // matrix
  { key: 'matrix', screen: 'play', group: 'matrix', label: 'Whole matrix panel', sel: '.matrix-panel' },
  { key: 'matrix.title', screen: 'play', group: 'matrix', label: 'Title', sel: '.matrix-panel .panel-head' },
  { key: 'matrix.you', screen: 'play', group: 'matrix', label: '“You” column', sel: '#matrix .you', def: false },
  { key: 'matrix.legend', screen: 'play', group: 'matrix', label: 'Legend', sel: '#legend' },
  { key: 'matrix.match', screen: 'play', group: 'matrix', label: 'Match line', sel: '#matchPill' },
  // drop zone
  { key: 'drop.title', screen: 'play', group: 'drop', label: 'Title', sel: '.drop-panel .panel-head' },
  { key: 'drop.name', screen: 'play', group: 'drop', label: 'Full biomarker names', sel: '.row-full' },
  { key: 'drop.info', screen: 'play', group: 'drop', label: 'Info (i) buttons', sel: '.info-btn', def: false },
  { key: 'drop.pips', screen: 'play', group: 'drop', label: 'Level dots', sel: '.pips' },
  { key: 'drop.minus', screen: 'play', group: 'drop', label: 'Minus buttons', sel: '.minus-btn' },
  { key: 'drop.here', screen: 'play', group: 'drop', label: '“Drop here” label', sel: '.bay-empty' },
  { key: 'drop.corners', screen: 'play', group: 'drop', label: 'Tube corner brackets', sel: '.bay .br' },
  { key: 'drop.hint', screen: 'play', group: 'drop', label: 'Animated drag hint', sel: '.drag-hint' },
  // meter
  { key: 'meter', screen: 'play', group: 'meter', label: 'Whole meter panel', sel: '.meter-panel' },
  { key: 'meter.title', screen: 'play', group: 'meter', label: 'Title', sel: '.meter-panel .panel-head' },
  { key: 'meter.labels', screen: 'play', group: 'meter', label: 'Level labels', sel: '.meter-labels' },
  // footer
  { key: 'foot', screen: 'play', group: 'foot', label: 'Whole footer bar', sel: '.foot' },
  { key: 'foot.precision', screen: 'play', group: 'foot', label: 'Footer line', sel: '.precision' },
  { key: 'foot.tags', screen: 'play', group: 'foot', label: 'Category tags', sel: '.foot-tags' },
  { key: 'foot.refs', screen: 'play', group: 'foot', label: 'References button', sel: '#btnRefs', def: false },
  // feedback
  { key: 'fb.bar', screen: 'fail', group: 'feedback', label: '“No cluster formed” pop-up', sel: '.fp-card' },
  { key: 'fb.hint', screen: 'fail', group: 'feedback', label: 'Closest-cluster hint in the pop-up', sel: '#fpHint', def: false },
  { key: 'fb.badges', screen: 'fail', group: 'feedback', label: '+1 / −1 badges (when Try again keeps the balls)', sel: '.fix', def: false },
  { key: 'fb.toast', screen: 'play', group: 'feedback', label: 'Pop-up messages', sel: '#toast' },
  // result screen
  { key: 'res.kicker', screen: 'result', label: 'Kicker', sel: '.res-kicker' },
  { key: 'res.level', screen: 'result', label: 'Level chip', sel: '#resLevel' },
  { key: 'res.used', screen: 'result', label: 'Balls used', sel: '#resUsed' },
  { key: 'res.headline', screen: 'result', label: 'Headline', sel: '.rc-headline', def: false },
  { key: 'res.oct', screen: 'result', label: 'Simulated OCT scan', sel: '.rc-oct', def: false },
  { key: 'res.insights', screen: 'result', label: 'Insights', sel: '.rc-insights', def: false },
  { key: 'res.finish', screen: 'result', label: 'Finish button', sel: '#btnFinish' },
  { key: 'res.foot', screen: 'result', label: 'Footnote', sel: '.rc-foot', def: false },
  { key: 'res.logos', screen: 'result', label: 'Logos (top right)', sel: '.res-logos' },
  // background (every screen)
  { key: 'bg.eye', screen: 'play', group: 'background', label: 'Eye (top left)', sel: '#bgEye' },
  { key: 'bg.wave', screen: 'play', group: 'background', label: 'Particle wave (bottom right)', sel: '#bgWave' },
  { key: 'bg.glow', screen: 'play', group: 'background', label: 'Colour glows', sel: '#bgGlow' },
];

// Colour profiles. Picking one in the admin copies its values; any later edit makes the theme "custom".
const P = (theme, look, fx) => ({ theme, look, fx });
export const THEME_PRESETS = {
  vibrant: { name: 'Vibrant Violet', ...P(
    { navy: '#14184f', 'navy-2': '#1e2366', ink: '#1a1d4d', royal: '#4b3fe0', blue: '#3d6bff', teal: '#6c4cf1', 'teal-2': '#5338d6', mint: '#b9a8ff', pink: '#e5578b',
      violet: '#6c4cf1', violet2: '#a25cf7', bg1: '#f2f1ff', bg2: '#e6e2fb', bg3: '#efe3fb', panel: '#ffffff', line: '#e3e0f5', muted: '#62668e', plus: '#2f55d4', minus: '#f4a52a',
      bay1: '#0b1660', bay2: '#3b28b3', hl: '#fbe1ec' },
    { glow1: '#b7a6ff', glow2: '#ffc4e2', glow3: '#a9c8ff', eye1: '#ff8a2a', eye2: '#d8264f', eye3: '#5a46d8', wave1: '#3f6bff', wave2: '#b06bff' },
    { veil1: '#4b2fc4', veil2: '#241878', veil3: '#0c0a33', rimColor: '#C9B8FF', liquidColor: '#a9b8ff', pedestalColor: '#1c1d74', ring2Color: '#8B5CF6', holoColor: '#9fd8ff' }) },
  clinical: { name: 'Clinical Blue', ...P(
    { navy: '#071d49', 'navy-2': '#0a1638', ink: '#0b1a3f', royal: '#2e4fd8', blue: '#2d7dd2', teal: '#12968a', 'teal-2': '#0f7f76', mint: '#6fe3d3', pink: '#e5578b',
      violet: '#12968a', violet2: '#17a597', bg1: '#e7f0f5', bg2: '#dce8ef', bg3: '#e4eef4', panel: '#ffffff', line: '#d6e2ea', muted: '#5b7083', plus: '#1f6fd0', minus: '#f4a52a',
      bay1: '#0a1d4a', bay2: '#071436', hl: '#e6f4f1' },
    { glow1: '#bfe8e1', glow2: '#cfe0f5', glow3: '#d7f1ec', eye1: '#ff9a3c', eye2: '#c8323c', eye3: '#2d6fb8', wave1: '#2d7dd2', wave2: '#12968a' },
    { veil1: '#163E7E', veil2: '#0A2155', veil3: '#040D26', rimColor: '#9EEBFF', liquidColor: '#7fd6e6', pedestalColor: '#0f2d66', ring2Color: '#2E6CE0', holoColor: '#8fe9ff' }) },
  ocean: { name: 'Ocean Teal', ...P(
    { navy: '#082f45', 'navy-2': '#0b3a52', ink: '#0d2b3c', royal: '#0b7fa8', blue: '#1597c9', teal: '#0aa3a8', 'teal-2': '#078a90', mint: '#7ee8e0', pink: '#ef5d8d',
      violet: '#0aa3a8', violet2: '#2ec4e6', bg1: '#ecfbfb', bg2: '#dcf0f6', bg3: '#e2f6f1', panel: '#ffffff', line: '#d2e7ec', muted: '#4f6f7c', plus: '#1478c8', minus: '#f4a52a',
      bay1: '#052c49', bay2: '#0a6b86', hl: '#dff6f3' },
    { glow1: '#9fe8e0', glow2: '#a9dcff', glow3: '#c9f3e1', eye1: '#ffb347', eye2: '#d8452f', eye3: '#0b7fa8', wave1: '#1597c9', wave2: '#2ee6c4' },
    { veil1: '#0d6f8f', veil2: '#06405c', veil3: '#021726', rimColor: '#A6F4FF', liquidColor: '#8ee6ee', pedestalColor: '#073a55', ring2Color: '#16C2D6', holoColor: '#a6f4ff' }) },
  sunrise: { name: 'Coral Sunrise', ...P(
    { navy: '#3a1040', 'navy-2': '#4a1550', ink: '#341a3a', royal: '#c2386b', blue: '#e2556f', teal: '#e2556f', 'teal-2': '#c43c5c', mint: '#ffc2a8', pink: '#e5578b',
      violet: '#e2556f', violet2: '#ff8a5b', bg1: '#fff4f1', bg2: '#fbe4ea', bg3: '#fdeee2', panel: '#ffffff', line: '#f1dde3', muted: '#7a5a6e', plus: '#c2386b', minus: '#f4a52a',
      bay1: '#2a0f4f', bay2: '#8a2470', hl: '#fde6dc' },
    { glow1: '#ffc2d4', glow2: '#ffd8b8', glow3: '#e3c4ff', eye1: '#ffb13b', eye2: '#d8264f', eye3: '#8a2470', wave1: '#ff6f91', wave2: '#ffb36b' },
    { veil1: '#8a2470', veil2: '#4a1550', veil3: '#1a0620', rimColor: '#FFD0C2', liquidColor: '#ffb8c6', pedestalColor: '#3a1040', ring2Color: '#FF6F91', holoColor: '#ffd4c2' }) },
  aurora: { name: 'Aurora', ...P(
    { navy: '#0d1f4a', 'navy-2': '#12285c', ink: '#10224a', royal: '#2f6bff', blue: '#2f6bff', teal: '#13b38b', 'teal-2': '#0e9575', mint: '#8ff0cf', pink: '#e5578b',
      violet: '#2f6bff', violet2: '#16c79a', bg1: '#eef6ff', bg2: '#e1f0f6', bg3: '#e6f7ef', panel: '#ffffff', line: '#d9e6f2', muted: '#566a86', plus: '#2f55d4', minus: '#f4a52a',
      bay1: '#071a4f', bay2: '#0f5b74', hl: '#e2f5ee' },
    { glow1: '#a9c8ff', glow2: '#a6f0d8', glow3: '#d4c6ff', eye1: '#ffa23c', eye2: '#d8264f', eye3: '#2f6bff', wave1: '#2f6bff', wave2: '#16e0a0' },
    { veil1: '#1f4fb8', veil2: '#0d2a6e', veil3: '#040f2c', rimColor: '#B5F5E6', liquidColor: '#9fe6dd', pedestalColor: '#0d2458', ring2Color: '#16C79A', holoColor: '#b5f5e6' }) },
};
const LOOK_OPTIONS = {
  panelAlpha: 0.72, // panel glass opacity (1 = solid white)
  titleGradient: true, // header title in a dark → violet gradient with an underline
  eyeSize: 430, eyeX: -200, eyeY: 80, eyeOpacity: 1, eyeSpin: 0, // design px (1920×1080 space)
  waveDensity: 0.85, waveSpeed: 1, waveOpacity: 0.9, waveHeight: 0.34, waveWidth: 0.6, // height / width as part of the screen
  glowStrength: 1,
  fps: 24, // frame rate of the background animation (lower = lighter)
  perf: 'auto', // auto = switch to light effects when the screen runs slow · high · lite
};

export const DEFAULTS = {
  text: {
    kicker: 'INFLAMMATION ZONE',
    title: 'DME Phenotype Decoder',
    goal: 'Match a cluster column · drop its <b>+</b> balls in the tube',
    matrixTitle: 'BIOMARKER MATRIX',
    matrixMarkerHead: '',
    clusterWord: 'Cluster',
    yourMixHead: 'You',
    legendPlus: 'Present',
    legendMinus: 'Absent',
    meterTitle: 'INFLAMMATION',
    dropTitle: 'DROP ZONE',
    dropHere: 'DROP HERE',
    releaseHint: 'RELEASE',
    submit: 'FORM CLUSTER',
    precision: 'Precision from the Start',
    refsBtn: 'Footnotes & references',
    footNotes: '<p>{detect}</p><p>{key}</p><p>Matrix adapted from Midena E, et al. J Clin Med. 2025;14:7893 — a cross-sectional, exploratory AI-assisted analysis of OCT scans (N=2,355 eyes with DME). {rwe}</p><p>{treat}</p><p>Mediators: Urias GA, et al. Vis Res. 2017; Bahrami B, et al. Diabetologia. 2016; Scholl S, et al. Eur J Ophthalmol. 2011; Vujosevic S, et al. Surv Ophthalmol. 2024. OCT colour convention: Midena E, et al. J Clin Med. 2023;12:2134.</p><p>{abbr}</p>',

    pillIdleTitle: 'Drag a biomarker into the tube',
    pillReadyTitle: 'Cluster {n} matched · tap Form Cluster',
    pillNoTitle: 'No match yet',
    pillHint: 'Closest: Cluster {n} · {d} change{s}',

    kv1: 'DETECT INFLAMMATION.',
    kv2: 'PROTECT VISION.<sup>*</sup>',
    attLine: 'Match the OCT biomarkers. Decode the DME phenotype.',
    cta: 'TOUCH TO START',
    attFoot: '{detect}',

    resKicker: 'CLUSTER FORMED',
    resLevelSuffix: ' inflammation',
    octCaption: 'Simulated OCT · illustrative',
    btnAgain: 'Form Another Cluster',
    btnFinish: 'FINISH',
    resFoot: 'Midena E, et al. J Clin Med. 2025;14:7893. {treat}',

    failTitle: 'No Cluster Formed',
    failNoHint: 'Match one column exactly',
    failClosest: 'Closest: Cluster {n}',
    tryAgain: 'TRY AGAIN',

    toastEmpty: 'Drag a biomarker into the tube first',
    toastMax: '<b>{bm}</b> is at its maximum ({max})',
    infoShown: 'On OCT: <b>{shown}</b><sup>31</sup>',
  },

  categories: { inflammatory: { label: D.CATEGORIES.inflammatory.label }, fluid: { label: D.CATEGORIES.fluid.label }, structural: { label: D.CATEGORIES.structural.label } },
  biomarkers: D.BIOMARKERS.map((b) => ({ dot: '', note: '', ...clone(b) })),
  // again: what "Form Another Cluster" does — keep = balls go back into the jar (adjust the same mix) · clear = break the cluster, empty jar
  clusters: clone(D.CLUSTERS).map((c) => ({ ...c, again: c.id === 4 ? 'clear' : 'keep' })),
  levels: D.LEVELS.map((l, i) => ({ ...clone(l), fill: [3, 14, 39, 64, 100][i], ...(i === 0 ? { color: '#8B6CFF' } : {}) })),
  mediators: clone(D.MEDIATORS),
  footnotes: clone(D.FOOTNOTES),
  jobCode: D.JOB_CODE,

  rules: {
    showHint: true, // highlight the closest cluster column while building
    showFailCompare: true, // after a fail, show what to add/remove
  },

  behaviour: {
    idleSec: 90,
    resultReturnSec: 0, // 0 = stay on result until tapped
    soundOn: true,
    volume: 1,
    tapToAdd: true,
    tapToRemove: true,
    resultInsights: 1, // bullets shown on the result card
    fullscreenKey: true,
    tryAgain: 'return', // after "not formed" → return: balls fly back · clear: tube empties · keep: balls stay (+1/−1 badges) · start: start screen
  },

  themePreset: 'vibrant', // which preset the colours came from ('custom' once edited)
  customThemes: '', // JSON list of themes saved from the admin ([{ name, ...preset }])
  theme: { ...clone(THEME_PRESETS.vibrant.theme) },
  look: { ...clone(THEME_PRESETS.vibrant.look), ...LOOK_OPTIONS },

  fx: {
    ballSize: 0.43,
    gravity: 16,
    animSpeed: 1,
    glassFront: 1.25,
    glassBack: 0.32,
    glassTint: 0.04,
    rimStrength: 1.15,
    liquidOpacity: 0.26,
    liquidBase: 1.25,
    liquidRise: 0.075,
    bubbles: 1,
    mediators: true,
    mediatorDensity: 1,
    glow: 1,
    moleculeSpin: 0.42,
    ...clone(THEME_PRESETS.vibrant.fx),
    failColor: '#E5578B',
    holo: true, // glowing 3D light platform under the result cluster
    holoSpeed: 1, // turning speed of its rings
    holoOpacity: 1, // brightness
    meterWave: true, // liquid surface wave on the inflammation meter
    pixelRatio: 1.5,
    antialias: true,
  },

  show: Object.fromEntries(COMPONENTS.map((c) => [c.key, c.def !== false])),

  display: {
    mode: 'fill', // fill = layout grows to any landscape screen (wider or taller than 16:9) · fit = 16:9 with bars · stretch = scale to fill
    width: 1920, // screen size used by the admin live preview
    height: 1080,
    maxWidth: 0, // cap for the play-screen content width on ultra-wide screens (0 = no cap)
    barColor: '', // colour of the bars in "fit" mode ('' = page background)
  },

  fonts: {
    title: { family: 'Barlow Condensed', data: '', file: '', size: 1 },
    head: { family: 'Barlow Condensed', data: '', file: '', size: 1 },
    body: { family: 'Inter', data: '', file: '', size: 1 },
  },

  sound: {
    style: 'bio', // bio = soft organic lab sounds · classic = the original beeps
    ui: 0.8, add: 1, remove: 1, form: 1, fail: 1, restart: 1, finish: 1, // 0 = off
  },

  logo: '', // data URL; empty = built-in AbbVie logo
  logo2: '', // data URL; empty = built-in Ozurdex logo
  brand: { logoScale: 1, logo2Scale: 1 },
  admin: { pin: '2026' },
};

// ---------------------------------------------------------------- merge + load
function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

export function merge(def, ov) {
  if (ov === undefined || ov === null) return clone(def);
  if (Array.isArray(def)) {
    if (!Array.isArray(ov)) return clone(def);
    if (def.length && isObj(def[0])) return def.map((d, i) => merge(d, ov[i]));
    return ov.filter((x) => typeof x === 'string');
  }
  if (isObj(def)) {
    if (!isObj(ov)) return clone(def);
    const out = {};
    for (const k of Object.keys(def)) out[k] = merge(def[k], ov[k]);
    return out;
  }
  if (typeof def === 'number') { const n = Number(ov); return Number.isFinite(n) ? n : def; }
  return typeof ov === typeof def ? ov : def;
}

// Where the settings live:
//  · admin live preview → the draft handed in by the admin (window.__DME_PREVIEW)
//  · served by server.js (the live link) → the shared server settings, written into the page as
//    window.__DME_SERVER, so every screen shows the same setup
//  · opened as a plain file (offline kiosk) → this browser's localStorage
export const SERVER = typeof window !== 'undefined' && !window.__DME_PREVIEW && !!window.__DME_SERVER;
export const SERVER_VERSION = SERVER ? window.__DME_SERVER.v || 0 : 0;

function load() {
  // admin live preview: the parent window hands the draft settings to this (iframe) copy of the app
  if (typeof window !== 'undefined' && window.__DME_PREVIEW) return merge(DEFAULTS, window.__DME_PREVIEW.cfg);
  if (SERVER) return merge(DEFAULTS, window.__DME_SERVER.settings || {});
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? merge(DEFAULTS, JSON.parse(raw)) : clone(DEFAULTS);
  } catch {
    return clone(DEFAULTS);
  }
}

export const cfg = load();

export const PREVIEW = typeof window !== 'undefined' && !!window.__DME_PREVIEW;

/** Save the settings (diff vs defaults). On the live link they go to the server for every screen. */
export async function saveConfig(next, pin) {
  if (!SERVER) { localStorage.setItem(STORE_KEY, JSON.stringify(next)); return; } // throws when the kiosk storage is full
  await serverCall('PUT', { pin, settings: next });
}
async function serverCall(method, body) {
  let r;
  try {
    r = await fetch('/api/config', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Could not reach the server. Check the internet connection and try again.');
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(r.status === 403 ? 'The server rejected the PIN. Reload the page and log in again.' : r.status === 413 ? 'The settings are too large. Use smaller font / logo files.' : j.error || `Server error (${r.status})`);
  }
}
export const shown = (key) => cfg.show[key] !== false;
export async function resetConfig(pin) {
  if (SERVER) await serverCall('DELETE', { pin });
  else localStorage.removeItem(STORE_KEY);
}

// ---------------------------------------------------------------- aliases used by the app
export const BIOMARKERS = cfg.biomarkers;
export const BM = Object.fromEntries(BIOMARKERS.map((b) => [b.key, b]));
export const CLUSTERS = cfg.clusters;
export const LEVELS = cfg.levels;
export const MEDIATORS = cfg.mediators;
export const FOOTNOTES = cfg.footnotes;
export const TXT = cfg.text;
export const CATEGORIES = Object.fromEntries(Object.keys(D.CATEGORIES).map((k) => [k, { icon: D.CATEGORIES[k].icon, label: cfg.categories[k].label }]));
export const KEYS = BIOMARKERS.map((b) => b.key);
export const { rng } = D;
export const zeroCounts = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
export const total = (c) => KEYS.reduce((a, k) => a + (c[k] || 0), 0);

/** Fill {placeholders} from vars (and the footnotes, so texts can embed {detect}, {rwe}, …). */
export function fmt(str, vars = {}) {
  return String(str ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : k in FOOTNOTES ? FOOTNOTES[k] : m));
}

// ---------------------------------------------------------------- the decoder rule
// A cluster forms ONLY when the + balls in the tube equal that cluster's column in the matrix
// exactly: every "+" count matches and every "–" is zero. Anything else fails.
const same = (prof, c) => KEYS.every((k) => (prof[k] || 0) === (c[k] || 0));

export function classify(c) {
  if (total(c) === 0) return null;
  const cluster = CLUSTERS.find((cl) => same(cl.profile, c));
  return cluster ? { cluster, level: LEVELS[cluster.id] } : null;
}

/** Nearest cluster column (fewest balls to add/remove) with a per-biomarker difference. */
export function closest(c) {
  let best = null;
  for (const cl of CLUSTERS) {
    const diff = Object.fromEntries(KEYS.map((k) => [k, (cl.profile[k] || 0) - (c[k] || 0)]));
    const d = KEYS.reduce((a, k) => a + Math.abs(diff[k]), 0);
    if (!best || d < best.d) best = { cluster: cl, diff, d };
  }
  return best;
}

/** Continuous 0–4 inflammation level from the number of + balls, anchored on the cluster totals. */
export function levelFromCounts(c) {
  const n = total(c);
  const pts = [[0, 0], ...CLUSTERS.map((cl) => [total(cl.profile), cl.id])].sort((a, b) => a[0] - b[0]);
  if (n <= 0) return 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (n <= x1) return x1 === x0 ? y1 : y0 + ((n - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 4;
}

// ---------------------------------------------------------------- booth stats
export function getStats() {
  try { return { sessions: 0, submits: 0, fails: 0, success: { 1: 0, 2: 0, 3: 0, 4: 0 }, ...JSON.parse(localStorage.getItem(STATS_KEY) || '{}') }; } catch { return { sessions: 0, submits: 0, fails: 0, success: { 1: 0, 2: 0, 3: 0, 4: 0 } }; }
}
export function bumpStat(fn) {
  if (PREVIEW) return;
  const s = getStats();
  fn(s);
  try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch { /* storage full / blocked */ }
}
export function resetStats() { try { localStorage.removeItem(STATS_KEY); } catch { /* ignore */ } }
