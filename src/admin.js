// Admin panel: PIN gate + every setting of the activity, grouped by category, with a live preview
// (the real app running in an iframe at the chosen screen size, reloaded with the draft settings).
// "Save & apply" stores only the differences from the defaults in localStorage and reloads the kiosk.
import { cfg, DEFAULTS, COMPONENTS, THEME_PRESETS, merge, saveConfig, resetConfig, getStats, resetStats, KEYS, SERVER } from './config.js';
import { sfx } from './audio.js';
import defaultLogo2 from './assets/ozurdex-logo.png';

let enteredPin = ''; // sent with every save to the server
import defaultLogo from './assets/abbvie-logo.png';

let isOpen = false;
let hooks = {};
let draft = null;
let tab = 'play';
let query = '';
let errors = [];
const root = () => document.getElementById('admin');

export const adminOpen = () => isOpen;
export function initAdmin(h) { hooks = h || {}; }
export function openAdmin() { if (!isOpen) showPin(); }

// ---------------------------------------------------------------- helpers
const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function set(o, p, v) {
  const ks = p.split('.');
  const last = ks.pop();
  ks.reduce((a, k) => a[k], o)[last] = v;
}
// "show.att.kicker" → the key contains dots, so show.* paths are handled separately
const getP = (o, p) => (p.startsWith('show.') ? o.show[p.slice(5)] : get(o, p));
const setP = (o, p, v) => (p.startsWith('show.') ? (o.show[p.slice(5)] = v) : set(o, p, v));
const hex6 = (c) => {
  const s = String(c || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s.slice(1).split('').map((x) => x + x).join('')).toLowerCase();
  return '#000000';
};

function diff(def, cur) {
  if (JSON.stringify(def) === JSON.stringify(cur)) return undefined;
  if (Array.isArray(def) && def.length && isObj(def[0]) && Array.isArray(cur)) return cur.map((c, i) => diff(def[i], c) ?? {});
  if (isObj(def) && isObj(cur)) {
    const o = {};
    for (const k of Object.keys(def)) { const d = diff(def[k], cur[k]); if (d !== undefined) o[k] = d; }
    return o;
  }
  return cur;
}
const dirty = () => JSON.stringify(draft) !== JSON.stringify(cfg);

function confirmTap(btn, label, fn) {
  if (btn.dataset.armed) { delete btn.dataset.armed; fn(); return; }
  const old = btn.innerHTML;
  btn.dataset.armed = '1';
  btn.classList.add('armed');
  btn.innerHTML = label;
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.innerHTML = old; } }, 3000);
}

// ---------------------------------------------------------------- PIN gate
function showPin() {
  isOpen = true;
  const r = root();
  r.className = 'open a-pin';
  let code = '';
  r.innerHTML = `
    <div class="pin-box">
      <div class="pin-title">Admin access</div>
      <div class="pin-sub">Enter the admin PIN</div>
      <div class="pin-dots"></div>
      <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-d="${n}">${n}</button>`).join('')}<button data-act="clr">C</button><button data-d="0">0</button><button data-act="ok" class="ok">OK</button></div>
      <button class="pin-cancel" data-act="cancel">Cancel</button>
    </div>`;
  const dots = r.querySelector('.pin-dots');
  const paint = () => { dots.innerHTML = Array.from({ length: Math.max(4, code.length) }, (_, i) => `<i class="${i < code.length ? 'on' : ''}"></i>`).join(''); };
  const check = () => {
    if (code === String(cfg.admin.pin)) { enteredPin = code; document.removeEventListener('keydown', onKey, true); showPanel(); return; }
    r.querySelector('.pin-box').classList.remove('shake');
    void r.offsetWidth;
    r.querySelector('.pin-box').classList.add('shake');
    code = '';
    paint();
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); closeAdmin(); };
  const press = (d) => { if (code.length < 8) code += d; paint(); if (code.length === String(cfg.admin.pin).length) setTimeout(check, 120); };
  const onKey = (e) => {
    if (!isOpen || !r.classList.contains('a-pin')) return;
    e.stopPropagation();
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { code = code.slice(0, -1); paint(); }
    else if (e.key === 'Enter') check();
    else if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey, true);
  r.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.d) press(b.dataset.d);
    else if (b.dataset.act === 'clr') { code = ''; paint(); }
    else if (b.dataset.act === 'ok') check();
    else if (b.dataset.act === 'cancel') close();
  };
  paint();
}

function closeAdmin() {
  const wasPanel = root().classList.contains('a-panel');
  isOpen = false;
  removeEventListener('message', onPreviewMsg);
  if (prev.ro) prev.ro.disconnect();
  prev.frame = null;
  const r = root();
  r.className = '';
  r.innerHTML = '';
  r.onclick = r.oninput = r.onchange = null;
  r.removeEventListener('focusin', onFocus);
  if (wasPanel && hooks.resume) hooks.resume();
}

// ---------------------------------------------------------------- schema
// Field: { path, label, type, hint, sel (preview highlight), screen (preview screen), options, min, max, step }
const F = (path, label, type = 'text', o = {}) => ({ path, label, type, ...o });
const T = (key, label, sel, o = {}) => F(`text.${key}`, label, o.type || 'text', { sel, ...o });
const PH = 'Placeholders: ';
const toggles = (pred) => COMPONENTS.filter(pred).map((c) => F(`show.${c.key}`, c.label, 'bool', { sel: c.sel, screen: c.screen }));

const TABS = [
  { cat: 'Game' },
  { id: 'rules', label: 'Rules & matrix', icon: '▦', screen: 'play' },
  { id: 'biomarkers', label: 'Biomarker balls', icon: '●', screen: 'play' },
  { id: 'clusters', label: 'Cluster results', icon: '✦', screen: 'result' },
  { id: 'meter', label: 'Inflammation meter', icon: '▮', screen: 'play' },
  { id: 'mediators', label: 'Mediators', icon: '⁂', screen: 'play' },
  { cat: 'Screens' },
  { id: 'start', label: 'Start screen', icon: '▶', screen: 'start' },
  { id: 'play', label: 'Play screen', icon: '◧', screen: 'play' },
  { id: 'feedback', label: 'Not formed & messages', icon: '✕', screen: 'fail' },
  { id: 'result', label: 'Result screen', icon: '★', screen: 'result' },
  { cat: 'Content' },
  { id: 'notes', label: 'Footnotes & job code', icon: '§', screen: 'play' },
  { cat: 'Look & feel' },
  { id: 'themes', label: 'Theme presets', icon: '◈', screen: 'play' },
  { id: 'theme', label: 'Colours', icon: '◐', screen: 'play' },
  { id: 'background', label: 'Background & effects', icon: '◉', screen: 'play' },
  { id: 'fonts', label: 'Fonts & text sizes', icon: 'Aa', screen: 'play' },
  { id: 'brand', label: 'Logos', icon: '⬡', screen: 'start' },
  { cat: 'Motion & 3D' },
  { id: 'fx', label: 'Tube & balls', icon: '◎', screen: 'play' },
  { id: 'cluster', label: 'Cluster animation', icon: '✺', screen: 'result' },
  { cat: 'Sound' },
  { id: 'sound', label: 'Sound effects', icon: '♪', screen: 'play' },
  { cat: 'Display' },
  { id: 'display', label: 'Screen size & fit', icon: '▭', screen: 'play' },
  { cat: 'System' },
  { id: 'behaviour', label: 'Behaviour & touch', icon: '⚙', screen: 'play' },
  { id: 'stats', label: 'Booth stats', icon: '∑' },
  { id: 'system', label: 'PIN & backup', icon: '⛭' },
];
const TAB = (id) => TABS.find((t) => t.id === id);

function sectionFields(id) {
  switch (id) {
    case 'biomarkers':
      return draft.biomarkers.map((b, i) => [`${b.short} · ${b.name}`, [
        F(`biomarkers.${i}.short`, 'Short name (on the ball)'),
        F(`biomarkers.${i}.name`, 'Full name'),
        F(`biomarkers.${i}.matrixLabel`, 'Matrix row label'),
        F(`biomarkers.${i}.color`, 'Ball colour', 'color'),
        F(`biomarkers.${i}.text`, 'Label colour on the ball', 'color'),
        ...(b.key === 'ihrf' ? [F(`biomarkers.${i}.dot`, 'Foci dot colour', 'color')] : []),
        F(`biomarkers.${i}.shownAs`, 'OCT colour wording', 'text', { hint: 'Used in the info pop-up' }),
        F(`biomarkers.${i}.category`, 'Category', 'select', { options: [['inflammatory', 'Inflammatory'], ['fluid', 'Fluid'], ['structural', 'Structural damage']] }),
        F(`biomarkers.${i}.max`, 'Max balls a visitor can add', 'num', { min: 1, max: 6, step: 1 }),
        F(`biomarkers.${i}.facts`, 'Info pop-up facts', 'lines', { hint: 'One fact per line · HTML allowed (e.g. <sup>7</sup>)' }),
        F(`biomarkers.${i}.note`, 'Info pop-up note', 'html'),
      ], b.color, `.row[data-key="${b.key}"]`]);
    case 'clusters':
      return draft.clusters.map((c, i) => [`Cluster ${c.id}`, [
        F(`clusters.${i}.header`, 'Column / header colour', 'color'),
        F(`clusters.${i}.distLabel`, 'IRF distribution label'),
        F(`clusters.${i}.dist`, 'IRF distribution on the OCT scan', 'select', { options: [['central', 'Central'], ['peripheral', 'Peripheral'], ['both', 'Central & peripheral']] }),
        F(`clusters.${i}.headline`, 'Result headline', 'html', { sel: '.rc-headline' }),
        F(`clusters.${i}.insights`, 'Result insights', 'lines', { hint: 'One bullet per line · HTML allowed', sel: '.rc-insights' }),
        F(`clusters.${i}.again`, '“Form Another Cluster” button', 'select', { sel: '#btnAgain', options: [['keep', 'Keep the mix: balls go back into the jar'], ['clear', 'Break the cluster, then start with an empty jar']] }),
      ].map((f) => ({ ...f, cluster: c.id, screen: 'result' })), c.header, '.res-card']);
    case 'meter':
      return [['Animation', [F('fx.meterWave', 'Liquid surface wave', 'bool', { sel: '.meter-tube', hint: 'Cluster 4 fills the meter to the top (Level 4 fill = 100 %).' })], null, '.meter-panel']].concat(draft.levels.map((l, i) => [i === 0 ? 'Empty tube' : `Level ${i} → Cluster ${i}`, [
        F(`levels.${i}.name`, i ? 'Level name' : 'Name (internal)'),
        F(`levels.${i}.color`, i ? 'Colour (meter, liquid, glow)' : 'Idle glow colour of the tube', 'color'),
        F(`levels.${i}.text`, 'Label text colour', 'color'),
        F(`levels.${i}.fill`, 'Meter fill at this level (%)', 'range', { min: 0, max: 100, step: 1 }),
      ], l.color, '.meter-panel']));
    case 'mediators':
      return [
        ['In the tube', [
          F('fx.mediators', 'Show mediator particles in the tube', 'bool'),
          F('fx.mediatorDensity', 'Particle amount', 'range', { min: 0.2, max: 2, step: 0.1 }),
        ], null, '#tubeStage'],
        ...draft.mediators.map((m, i) => [`${m.name}`, [
          F(`mediators.${i}.name`, 'Name'),
          F(`mediators.${i}.color`, 'Colour', 'color'),
          F(`mediators.${i}.group`, 'Group'),
        ], m.color, '#tubeStage']),
        ['Category chips (info pop-up, footer)', [
          F('categories.inflammatory.label', 'Inflammatory', 'text', { sel: '.foot-tags' }),
          F('categories.fluid.label', 'Fluid', 'text', { sel: '.foot-tags' }),
          F('categories.structural.label', 'Structural damage', 'text', { sel: '.foot-tags' }),
        ]],
      ];
    case 'start':
      return [
        ['Show / hide', toggles((c) => c.screen === 'start')],
        ['Texts', [
          T('kicker', 'Kicker (also on the play screen)', '#attractStage .kicker'),
          T('kv1', 'Headline line 1', '.kv1', { type: 'html' }),
          T('kv2', 'Headline line 2', '.kv2', { type: 'html' }),
          T('attLine', 'Intro line', '.att-line', { type: 'html' }),
          T('cta', 'Start button', '#btnStart'),
          T('attFoot', 'Footnote', '#attFoot', { type: 'html', hint: PH + '{detect} {rwe} {treat} {key} {abbr}' }),
        ].map((f) => ({ ...f, screen: 'start' }))],
      ];
    case 'play':
      return [
        ['Header', [...toggles((c) => c.group === 'header'),
          T('title', 'Title', '.top h1', { type: 'html' }),
          T('goal', 'Goal line', '.goal', { type: 'html' })], null, '.top'],
        ['Biomarker matrix', [...toggles((c) => c.group === 'matrix'),
          T('matrixTitle', 'Title', '.matrix-panel .panel-head'),
          T('clusterWord', 'Word for “Cluster”', '#matrix thead'),
          T('matrixMarkerHead', 'First column head', '#matrix thead'),
          T('yourMixHead', '“You” column head', '#matrix .you'),
          T('legendPlus', 'Legend: +', '#legend'),
          T('legendMinus', 'Legend: –', '#legend'),
          T('pillIdleTitle', 'Match line · empty tube', '#matchPill'),
          T('pillReadyTitle', 'Match line · exact match', '#matchPill', { hint: PH + '{n} cluster, {level} level' }),
          T('pillHint', 'Match line · closest', '#matchPill', { hint: PH + '{n} cluster, {d} changes, {s} plural “s”' }),
          T('pillNoTitle', 'Match line · no match (hints off)', '#matchPill')], null, '.matrix-panel'],
        ['Drop zone', [...toggles((c) => c.group === 'drop'),
          T('dropTitle', 'Title', '.drop-panel .panel-head'),
          T('dropHere', 'Empty tube label', '.bay-empty'),
          T('releaseHint', 'Label while dragging over the tube', '#tubeStage'),
          T('submit', 'Form button', '#btnSubmit')], null, '.drop-panel'],
        ['Inflammation meter', [...toggles((c) => c.group === 'meter'),
          T('meterTitle', 'Title', '.meter-panel .panel-head')], null, '.meter-panel'],
        ['Footer', [...toggles((c) => c.group === 'foot'),
          T('precision', 'Footer line', '.precision'),
          T('refsBtn', 'References button', '#btnRefs')], null, '.foot'],
      ].map(([t, fs, sw, sel]) => [t, fs.map((f) => ({ screen: 'play', ...f })), sw, sel]);
    case 'feedback':
      return [
        ['When no cluster forms', [...toggles((c) => c.group === 'feedback'),
          F('behaviour.tryAgain', 'When “Try again” is tapped', 'select', { sel: '#btnTryAgain', options: TRY_AGAIN, hint: 'Also used when the pop-up is switched off.' }),
          F('rules.showFailCompare', 'Show which balls to add / remove', 'bool', { sel: '#fpHint' }),
          T('failTitle', 'Pop-up title', '.fp-title'),
          T('failClosest', 'Closest cluster line', '#fpHint', { hint: PH + '{n}' }),
          T('failNoHint', 'Line when the add/remove hint is off', '#fpHint'),
          T('tryAgain', 'Try again button', '#btnTryAgain')].map((f) => ({ screen: 'fail', ...f }))],
        ['Pop-up messages', [
          T('toastEmpty', 'Form with an empty tube'),
          T('toastMax', 'Biomarker at its maximum', null, { type: 'html', hint: PH + '{bm} name, {max} pluses' }),
          T('infoShown', 'Info pop-up “shown as” line', null, { type: 'html', hint: PH + '{shown} {max}' }),
        ]],
      ];
    case 'result':
      return [
        ['Show / hide', toggles((c) => c.screen === 'result')],
        ['Texts', [
          T('resKicker', 'Kicker', '.res-kicker'),
          T('resLevelSuffix', 'Text after the level name', '#resLevel'),
          T('octCaption', 'OCT caption', '.rc-oct'),
          T('btnAgain', 'Play again button', '#btnAgain'),
          T('btnFinish', 'Finish button', '#btnFinish'),
          T('resFoot', 'Footnote', '.rc-foot', { type: 'html', hint: PH + '{detect} {rwe} {treat} {key} {abbr}' }),
        ].map((f) => ({ ...f, screen: 'result' }))],
        ['Behaviour', [
          F('behaviour.resultInsights', 'Insight bullets shown', 'num', { min: 0, max: 4, step: 1, sel: '.rc-insights', screen: 'result' }),
          F('behaviour.resultReturnSec', 'Back to the start screen after (s)', 'num', { min: 0, max: 600, step: 5, hint: '0 = stay until tapped' }),
        ]],
      ];
    case 'notes':
      return [['Footnotes — use them in texts as {detect} {rwe} {treat} {key} {abbr}', [
        F('footnotes.detect', '{detect} · “Detect inflammation”', 'html'),
        F('footnotes.rwe', '{rwe} · Real-world evidence', 'html'),
        F('footnotes.treat', '{treat} · Treatment', 'html'),
        F('footnotes.key', '{key} · Matrix key', 'html'),
        F('footnotes.abbr', '{abbr} · Abbreviations', 'html'),
      ], null, '#btnRefs'], ['References sheet (footer button)', [
        T('footNotes', 'Sheet content', '#btnRefs', { type: 'html', hint: PH + '{detect} {rwe} {treat} {key} {abbr}' }),
      ]], ['Job code', [F('jobCode', 'Approved job code', 'text', { hint: 'Shown on the start screen and in the references sheet. Empty = hidden.', sel: '#attFoot', screen: 'start' })]]];
    case 'theme':
      return [['Main colours', [
        ['violet', 'Primary (buttons, highlights)', '#btnSubmit'], ['violet2', 'Primary light (gradients, glows)', '#btnSubmit'], ['navy', 'Titles & dark text', '.top h1'],
        ['ink', 'Body text'], ['muted', 'Secondary text'], ['pink', 'Warnings', '.fp-ic'], ['mint', 'Result kicker', '.res-kicker'],
      ].map(([k, l, sel]) => F(`theme.${k}`, l, 'color', { sel }))], ['Page & panels', [
        ['bg1', 'Page background 1'], ['bg2', 'Page background 2'], ['bg3', 'Page background 3'], ['panel', 'Panel colour', '.panel'], ['line', 'Borders'],
        ['bay1', 'Tube bay top', '#tubeStage'], ['bay2', 'Tube bay bottom', '#tubeStage'], ['hl', 'Matrix active column', '#matrix'],
      ].map(([k, l, sel]) => F(`theme.${k}`, l, 'color', { sel }))], ['Accents', [
        ['royal', 'Royal blue'], ['blue', 'Blue accents'], ['teal', 'Teal (legacy)'], ['teal-2', 'Teal dark (legacy)'], ['navy-2', 'Navy dark (footer text)', '.foot'],
      ].map(([k, l, sel]) => F(`theme.${k}`, l, 'color', { sel }))], ['Matrix icons', [
        F('theme.plus', '“+” colour', 'color', { sel: '#matrix' }),
        F('theme.minus', '“–” colour', 'color', { sel: '#matrix' }),
      ]]];
    case 'background':
      return [
        ['Show / hide', toggles((c) => c.group === 'background')],
        ['Panels & title', [
          F('look.panelAlpha', 'Panel glass (1 = solid)', 'range', { min: 0.3, max: 1, step: 0.02, sel: '.panel' }),
          F('look.titleGradient', 'Gradient title with underline', 'bool', { sel: '.top h1' }),
        ]],
        ['Eye (top left)', [
          F('look.eyeSize', 'Size (px)', 'range', { min: 200, max: 900, step: 10, sel: '#bgEye' }),
          F('look.eyeX', 'Left position (px)', 'range', { min: -600, max: 400, step: 10, sel: '#bgEye' }),
          F('look.eyeY', 'Top position (px)', 'range', { min: -400, max: 700, step: 10, sel: '#bgEye' }),
          F('look.eyeOpacity', 'Opacity', 'range', { min: 0, max: 1, step: 0.05, sel: '#bgEye' }),
          F('look.eye1', 'Iris colour', 'color', { sel: '#bgEye' }),
          F('look.eye2', 'Vessels colour', 'color', { sel: '#bgEye' }),
          F('look.eye3', 'Outer colour', 'color', { sel: '#bgEye' }),
        ]],
        ['Particle wave (bottom right)', [
          F('look.waveDensity', 'Particle amount', 'range', { min: 0.3, max: 2, step: 0.1, sel: '#bgWave' }),
          F('look.waveSpeed', 'Speed', 'range', { min: 0, max: 3, step: 0.1, sel: '#bgWave' }),
          F('look.waveOpacity', 'Opacity', 'range', { min: 0, max: 1, step: 0.05, sel: '#bgWave' }),
          F('look.waveWidth', 'Width (part of the screen)', 'range', { min: 0.2, max: 1, step: 0.05, sel: '#bgWave' }),
          F('look.waveHeight', 'Height (part of the screen)', 'range', { min: 0.1, max: 0.7, step: 0.02, sel: '#bgWave' }),
          F('look.wave1', 'Colour 1', 'color', { sel: '#bgWave' }),
          F('look.wave2', 'Colour 2', 'color', { sel: '#bgWave' }),
        ]],
        ['Colour glows', [
          F('look.glowStrength', 'Strength', 'range', { min: 0, max: 2, step: 0.05, sel: '#bgGlow' }),
          F('look.glow1', 'Top glow', 'color', { sel: '#bgGlow' }),
          F('look.glow2', 'Right glow', 'color', { sel: '#bgGlow' }),
          F('look.glow3', 'Bottom-left glow', 'color', { sel: '#bgGlow' }),
        ]],
        ['Performance', [
          F('look.perf', 'Quality', 'select', { options: [['auto', 'Auto: lighter effects if the screen is slow'], ['high', 'Always full effects'], ['lite', 'Always light (slow PCs)']] }),
          F('look.fps', 'Background animation frame rate', 'range', { min: 10, max: 60, step: 5, hint: 'Lower = lighter' }),
        ]],
      ];
    case 'fx':
      return [
        ['Balls & physics', [
          F('fx.ballSize', 'Ball size in the tube', 'range', { min: 0.3, max: 0.55, step: 0.01 }),
          F('fx.gravity', 'Gravity', 'range', { min: 4, max: 30, step: 1 }),
        ], null, '#tubeStage'],
        ['Glass tube', [
          F('fx.glassFront', 'Front reflections', 'range', { min: 0, max: 3, step: 0.05 }),
          F('fx.glassBack', 'Back reflections', 'range', { min: 0, max: 1.5, step: 0.02 }),
          F('fx.glassTint', 'Glass tint', 'range', { min: 0, max: 0.3, step: 0.01 }),
          F('fx.rimColor', 'Edge glow colour', 'color'),
          F('fx.rimStrength', 'Edge glow strength', 'range', { min: 0, max: 3, step: 0.05 }),
          F('fx.glow', 'Back-light & floor glow', 'range', { min: 0, max: 2, step: 0.05 }),
        ], null, '#tubeStage'],
        ['Pedestal', [
          F('fx.pedestalColor', 'Pedestal colour', 'color'),
          F('fx.ring2Color', 'Lower ring colour', 'color'),
          F('levels.0.color', 'Upper ring & idle glow colour', 'color'),
        ], null, '#tubeStage'],
        ['Liquid', [
          F('fx.liquidColor', 'Liquid colour (empty tube)', 'color'),
          F('fx.liquidOpacity', 'Liquid opacity', 'range', { min: 0.05, max: 0.8, step: 0.01 }),
          F('fx.liquidBase', 'Starting liquid level', 'range', { min: 0.5, max: 3, step: 0.05 }),
          F('fx.liquidRise', 'Rise per ball', 'range', { min: 0, max: 0.2, step: 0.005 }),
          F('fx.bubbles', 'Bubbles', 'range', { min: 0, max: 3, step: 0.1 }),
        ], null, '#tubeStage'],
        ['Rendering quality', [
          F('fx.pixelRatio', 'Max pixel ratio (lower = faster)', 'range', { min: 0.75, max: 2, step: 0.25 }),
          F('fx.antialias', 'Antialiasing', 'bool'),
        ]],
      ];
    case 'cluster':
      return [
        ['Movement', [
          F('fx.animSpeed', 'Animation speed', 'range', { min: 0.5, max: 2, step: 0.05, hint: '1 = normal, 2 = twice as fast' }),
          F('fx.moleculeSpin', 'Spin speed', 'range', { min: 0, max: 1.5, step: 0.02 }),
        ]],
        ['Light platform under the cluster', [
          F('fx.holo', 'Show the platform', 'bool'),
          F('fx.holoSpeed', 'Ring turning speed', 'range', { min: 0, max: 3, step: 0.1 }),
          F('fx.holoOpacity', 'Brightness', 'range', { min: 0.2, max: 1.5, step: 0.05 }),
          F('fx.holoColor', 'Light colour', 'color'),
          F('fx.pedestalColor', 'Podium colour', 'color'),
        ]],
        ['Result background', [
          F('fx.veil1', 'Centre', 'color'),
          F('fx.veil2', 'Middle', 'color'),
          F('fx.veil3', 'Edge', 'color'),
          F('fx.failColor', '“Not formed” flash colour', 'color', { screen: 'fail' }),
        ]],
      ].map(([t, fs]) => [t, fs.map((f) => ({ screen: 'result', ...f }))]);
    case 'behaviour':
      return [
        ['Timing', [
          F('behaviour.idleSec', 'Back to the start screen after no touch for (s)', 'num', { min: 0, max: 900, step: 5, hint: '0 = never' }),
        ]],
        ['Touch & keys', [
          F('behaviour.tapToAdd', 'Tap a biomarker row to add a ball (besides dragging)', 'bool', { sel: '#rows' }),
          F('behaviour.tapToRemove', 'Touch a ball in the tube to take it out', 'bool', { sel: '#tubeStage' }),
          F('rules.showHint', 'Outline the closest cluster column while building', 'bool', { sel: '#matrix' }),
          F('behaviour.fullscreenKey', '“F” key toggles fullscreen', 'bool'),
        ]],
      ];
    default:
      return [];
  }
}

const TRY_AGAIN = [
  ['return', 'Empty the tube · balls fly back to their rows'],
  ['clear', 'Empty the tube · balls fade out'],
  ['keep', 'Keep the balls · show +1 / −1 badges'],
  ['start', 'Go back to the start screen'],
];

const CUSTOM = { rules: rulesHtml, fonts: fontsHtml, brand: brandHtml, display: displayHtml, stats: statsHtml, system: systemHtml, themes: themesHtml, sound: soundHtml };

// ---------------------------------------------------------------- theme presets
const PRESET_LOOK = ['glow1', 'glow2', 'glow3', 'eye1', 'eye2', 'eye3', 'wave1', 'wave2'];
const customThemes = () => { try { const a = JSON.parse(draft.customThemes || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const currentTheme = () => ({ theme: clone(draft.theme), look: Object.fromEntries(PRESET_LOOK.map((k) => [k, draft.look[k]])), fx: Object.fromEntries(Object.keys(THEME_PRESETS.vibrant.fx).map((k) => [k, draft.fx[k]])) });
function applyTheme(p, id) {
  Object.assign(draft.theme, clone(p.theme || {}));
  for (const k of PRESET_LOOK) if (p.look && p.look[k]) draft.look[k] = p.look[k];
  for (const [k, v] of Object.entries(p.fx || {})) draft.fx[k] = v;
  draft.themePreset = id;
}
const swatches = (p) => ['violet', 'violet2', 'bg1', 'bg3', 'bay1', 'bay2'].map((k) => p.theme[k]).concat([p.look.eye1, p.look.wave2]).map((c) => `<i style="background:${esc(c)}"></i>`).join('');
function themesHtml() {
  const card = (id, p, del) => `<div class="th-card ${draft.themePreset === id ? 'on' : ''}">
      <button class="th-pick" data-theme="${esc(id)}"><span class="th-prev" style="background:linear-gradient(135deg, ${esc(p.theme.bg1)}, ${esc(p.theme.bg2)} 55%, ${esc(p.theme.bg3)})">
        <span class="th-bay" style="background:linear-gradient(180deg, ${esc(p.theme.bay1)}, ${esc(p.theme.bay2)})"></span>
        <span class="th-btn" style="background:linear-gradient(90deg, ${esc(p.theme.violet)}, ${esc(p.theme.violet2)})"></span>
        <span class="th-eye" style="background:radial-gradient(circle, ${esc(p.look.eye1)}, ${esc(p.look.eye2)} 45%, ${esc(p.look.eye3)})"></span></span>
        <b>${esc(p.name)}</b><span class="th-sw">${swatches(p)}</span></button>
      ${del ? `<button class="a-btn ghost sm" data-themedel="${esc(id)}">Delete</button>` : ''}
    </div>`;
  const mine = customThemes();
  return `<section class="ag"><h3>Pick a look</h3>
      <p class="ag-p">One tap sets every colour of the app (page, panels, tube, eye, wave, result screen). Fine-tune afterwards under <b>Colours</b> and <b>Background & effects</b>, and the theme becomes “Custom”.</p>
      <div class="th-grid">${Object.entries(THEME_PRESETS).map(([id, p]) => card(id, p, false)).join('')}</div>
      <p class="ag-p dim">Current: <b>${esc(draft.themePreset === 'custom' ? 'Custom' : (THEME_PRESETS[draft.themePreset] || mine.find((m) => m.id === draft.themePreset) || { name: 'Custom' }).name)}</b></p>
    </section>
    <section class="ag"><h3>My themes</h3>
      ${mine.length ? `<div class="th-grid">${mine.map((m) => card(m.id, m, true)).join('')}</div>` : '<p class="ag-p dim">No saved themes yet.</p>'}
      <div class="a-row th-save"><input type="text" id="aThemeName" placeholder="Name, e.g. Booth night" maxlength="40" /><button class="a-btn" data-act="themeSave">Save current colours as a theme</button></div>
    </section>`;
}

// ---------------------------------------------------------------- sound
const SOUNDS = [
  ['add', 'Ball added to the tube', 'drop'], ['remove', 'Ball taken out', 'back'], ['form', 'Cluster created', 'reveal'], ['fail', 'Cluster not created', 'fail'],
  ['restart', 'Restart / try again', 'restart'], ['finish', 'Finish', 'finish'], ['ui', 'Buttons & messages', 'tap'],
];
function soundHtml() {
  return `${groupHtml(['General', [
      F('behaviour.soundOn', 'Sound on at start', 'bool'),
      F('behaviour.volume', 'Master volume', 'range', { min: 0, max: 1, step: 0.05 }),
      F('sound.style', 'Sound style', 'select', { options: [['bio', 'Bio-lab (soft, organic)'], ['classic', 'Classic beeps']] }),
    ]])}
    <section class="ag"><h3>Each effect</h3><p class="ag-p">0 = off · 1 = normal · 1.5 = louder. ▶ plays it with the current settings.</p>
      ${SOUNDS.map(([k, l, fn]) => `<div class="snd-row">${field(F(`sound.${k}`, l, 'range', { min: 0, max: 1.5, step: 0.05 }))}<button class="a-btn ghost sm snd-play" data-sound="${fn}" aria-label="Play">▶</button></div>`).join('')}
    </section>`;
}

// ---------------------------------------------------------------- field rendering
function field(f) {
  const v = getP(draft, f.path);
  const p = `data-path="${f.path}"`;
  let ctl;
  switch (f.type) {
    case 'html': ctl = `<textarea ${p} data-type="text" rows="${String(v).length > 140 ? 4 : 2}">${esc(v)}</textarea>`; break;
    case 'lines': ctl = `<textarea ${p} data-type="lines" rows="${Math.max(3, v.length + 1)}">${esc(v.join('\n'))}</textarea>`; break;
    case 'color': ctl = `<div class="af-color"><input type="color" ${p} data-type="color" value="${hex6(v)}" /><input type="text" ${p} data-type="color" value="${esc(v)}" spellcheck="false" /></div>`; break;
    case 'num': ctl = `<input type="number" ${p} data-type="num" value="${v}" min="${f.min}" max="${f.max}" step="${f.step}" />`; break;
    case 'range': ctl = `<div class="af-range"><input type="range" ${p} data-type="num" ${f.pct ? 'data-pct="1"' : ''} value="${v}" min="${f.min}" max="${f.max}" step="${f.step}" /><output>${f.pct ? `${Math.round(v * 100)} %` : v}</output></div>`; break;
    case 'bool': ctl = `<label class="af-switch"><input type="checkbox" ${p} data-type="bool" ${v ? 'checked' : ''} /><span></span></label>`; break;
    case 'select': ctl = `<select ${p} data-type="text">${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`; break;
    default: ctl = `<input type="text" ${p} data-type="text" value="${esc(v)}" />`;
  }
  const changed = JSON.stringify(v) !== JSON.stringify(getP(DEFAULTS, f.path));
  const ps = `${f.sel ? ` data-sel="${esc(f.sel)}"` : ''}${f.screen ? ` data-screen="${f.screen}"` : ''}${f.cluster ? ` data-cluster="${f.cluster}"` : ''}`;
  return `<div class="af af--${f.type || 'text'} ${changed ? 'changed' : ''} ${f.type === 'bool' && !v ? 'off' : ''}"${ps}>
    <div class="af-l">${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>
    <div class="af-c">${ctl}${changed ? `<button class="af-reset" data-reset="${f.path}" title="Back to default">↺</button>` : ''}</div>
  </div>`;
}

function groupHtml([title, fields, swatch, sel]) {
  const bools = fields.filter((f) => f.type === 'bool' && f.path.startsWith('show.'));
  const rest = fields.filter((f) => !(f.type === 'bool' && f.path.startsWith('show.')));
  const chips = bools.length ? `<div class="sw-grid">${bools.map((f) => {
    const on = getP(draft, f.path) !== false;
    return `<button class="sw-chip ${on ? 'on' : ''}" data-toggle="${f.path}" data-sel="${esc(f.sel)}" data-screen="${f.screen || ''}"><i></i>${esc(f.label)}</button>`;
  }).join('')}</div>` : '';
  return `<section class="ag"${sel ? ` data-sel="${esc(sel)}"` : ''}><h3>${swatch ? `<i class="ag-sw" style="background:${esc(swatch)}"></i>` : ''}${esc(title)}</h3>${chips}${rest.map(field).join('')}</section>`;
}

// ---------------------------------------------------------------- custom sections
function validate(d) {
  const out = [];
  const keyName = Object.fromEntries(d.biomarkers.map((b) => [b.key, b.short]));
  d.clusters.forEach((c, i) => {
    const sum = KEYS.reduce((a, k) => a + (c.profile[k] || 0), 0);
    if (!sum) out.push(`Cluster ${c.id} has no + balls, so it can never be formed.`);
    KEYS.forEach((k) => {
      const mx = d.biomarkers.find((b) => b.key === k).max;
      if ((c.profile[k] || 0) > mx) out.push(`Cluster ${c.id} needs ${keyName[k]} ${'+'.repeat(c.profile[k])}, but ${keyName[k]} max is ${mx}, so it can never be formed.`);
    });
    for (let j = 0; j < i; j++) {
      if (KEYS.every((k) => (d.clusters[j].profile[k] || 0) === (c.profile[k] || 0))) out.push(`Cluster ${c.id} has the same combination as Cluster ${d.clusters[j].id}; each column must be unique.`);
    }
  });
  if (!/^\d{4,8}$/.test(String(d.admin.pin))) out.push('The admin PIN must be 4–8 digits.');
  if (!(d.display.width >= 320 && d.display.height >= 240)) out.push('The preview screen size is too small.');
  return out;
}

function rulesHtml() {
  const cell = (ci, k) => {
    const n = draft.clusters[ci].profile[k] || 0;
    const ic = n ? '<span class="ic plus"></span>'.repeat(n) : '<span class="ic minus"></span>';
    return `<td><div class="mx-cell"><button data-step="-1" data-ci="${ci}" data-k="${k}">−</button><span class="icons">${ic}</span><button data-step="1" data-ci="${ci}" data-k="${k}">+</button></div></td>`;
  };
  const v = validate(draft).filter((x) => x.startsWith('Cluster'));
  return `
    <section class="ag" data-sel="#matrix">
      <h3>The 4 valid combinations</h3>
      <p class="ag-p">A cluster forms <b>only</b> when the tube holds exactly one column: each <span class="ic plus sm"></span> is one ball, each <span class="ic minus sm"></span> means none.</p>
      <div class="mx-wrap"><table class="mx">
        <thead><tr><th></th>${draft.clusters.map((c) => `<th style="--cc:${esc(c.header)}">Cluster ${c.id}</th>`).join('')}<th class="mx-max">Max</th></tr></thead>
        <tbody>${draft.biomarkers.map((b, bi) => `<tr><th><i style="background:${esc(b.color)}"></i>${esc(b.short)}</th>${draft.clusters.map((c, ci) => cell(ci, b.key)).join('')}
          <td class="mx-max"><div class="mx-cell"><button data-max="-1" data-bi="${bi}">−</button><b>${b.max}</b><button data-max="1" data-bi="${bi}">+</button></div></td></tr>`).join('')}</tbody>
      </table></div>
      ${v.length ? `<div class="a-warn">${v.map((x) => `<div>⚠ ${esc(x)}</div>`).join('')}</div>` : '<div class="a-ok">✓ All four combinations are unique and can be built.</div>'}
    </section>
    ${groupHtml(['Hints', [
      F('rules.showHint', 'Outline the closest cluster column while building', 'bool', { sel: '#matrix', screen: 'play' }),
      F('rules.showFailCompare', 'When no cluster forms, show which balls to add / remove', 'bool', { sel: '#fpHint', screen: 'fail' }),
      F('behaviour.tryAgain', 'When “Try again” is tapped', 'select', { sel: '#btnTryAgain', screen: 'fail', options: TRY_AGAIN }),
    ]])}
    <section class="ag">
      <h3>Try it on the real screen</h3>
      <p class="ag-p">Closes the admin and plays the combination with the <b>saved</b> settings.</p>
      <div class="a-row">${cfg.clusters.map((c) => `<button class="a-btn" data-try="${c.id}">Form Cluster ${c.id}</button>`).join('')}<button class="a-btn ghost" data-trymix="fail">Try a wrong mix</button></div>
    </section>`;
}

const FONT_ROLES = [
  ['title', 'Titles', 'Header title, start headline, result “Cluster N”, footer line', 'DETECT INFLAMMATION.', '#attractStage .kv, .top h1, .precision'],
  ['head', 'Headings & buttons', 'Panel titles, buttons, labels, matrix heads, ball names', 'FORM CLUSTER · Cluster 3 · IRF', '.panel h2, .cta, .submit, .row-name'],
  ['body', 'Body text', 'Sentences, descriptions, info pop-ups, footnotes', 'Mainly central IRF, no SRF and an intact outer retina.', '.att-line, .goal, .row-full'],
];
const BUILTIN_FONTS = ['Barlow Condensed', 'Inter', 'Arial', 'Arial Narrow', 'Arial Black', 'Segoe UI', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Impact'];
const adminFaces = {};
function adminFace(role) {
  const f = draft.fonts[role];
  if (!f.data) return `'${f.family}'`;
  const key = f.data.length + f.file;
  if (!adminFaces[role] || adminFaces[role].key !== key) {
    const name = `DMEA ${role} ${Object.keys(adminFaces).length}${Math.random().toString(36).slice(2, 6)}`;
    try { const face = new FontFace(name, `url(${f.data})`, { weight: '100 900' }); document.fonts.add(face); face.load().catch(() => {}); } catch { /* invalid file */ }
    adminFaces[role] = { key, name };
  }
  return `'${adminFaces[role].name}', '${f.family}'`;
}

function fontsHtml() {
  return `<section class="ag"><h3>Three kinds of text</h3><p class="ag-p">For each kind: pick a built-in font or upload your own file (.woff2, .woff, .ttf or .otf), then set its <b>size</b> with the slider (100 % = normal). One uploaded file is used for all weights. Keep files small (woff2 is best).</p></section>` +
    FONT_ROLES.map(([role, label, desc, sample, sel]) => {
      const f = draft.fonts[role];
      return `<section class="ag" data-sel="${esc(sel)}" data-screen="${role === 'body' ? 'play' : 'start'}"><h3>${label}</h3>
        <p class="ag-p">${desc}</p>
        <div class="ft-sample" style="font-family:${esc(adminFace(role))}, sans-serif; font-size:${Math.round(28 * (f.size || 1))}px">${esc(sample)}</div>
        ${field(F(`fonts.${role}.size`, 'Text size', 'range', { min: 0.7, max: 1.5, step: 0.05, pct: true, sel, hint: 'Scales every text of this kind' }))}
        <div class="af"><div class="af-l">Built-in font${f.data ? '<small>Used as fallback while an uploaded file is set</small>' : ''}</div><div class="af-c">
          <select data-path="fonts.${role}.family" data-type="text">${BUILTIN_FONTS.map((n) => `<option ${n === f.family ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
        <div class="af"><div class="af-l">Uploaded file</div><div class="af-c ft-file">
          ${f.data ? `<span class="ft-name">📄 ${esc(f.file || 'font file')}</span><button class="a-btn ghost sm" data-act="fontRemove" data-role="${role}">Remove</button>` : '<span class="ft-name none">None</span>'}
          <label class="a-btn sm">${f.data ? 'Replace…' : 'Upload font…'}<input type="file" accept=".woff2,.woff,.ttf,.otf,font/*" data-font="${role}" hidden /></label>
        </div></div>
      </section>`;
    }).join('');
}

const PRESETS = [[3840, 2160, '65″ 4K TV'], [1920, 1080, 'Full HD 16:9'], [1366, 768, 'Laptop 1366'], [1536, 864, 'Laptop 1536'], [1440, 900, 'Laptop 16:10'], [2560, 1600, 'Laptop 16:10 HiDPI'], [2560, 1080, 'Ultra-wide 21:9'], [3840, 1080, 'Super-wide 32:9'], [5760, 1080, '3 × Full HD'], [1024, 768, 'Old 4:3']];
function displayHtml() {
  const d = draft.display;
  const ratio = (d.width / d.height).toFixed(2);
  return `
    <section class="ag"><h3>Screen size</h3>
      <p class="ag-p">The live preview shows the app at exactly this size. The kiosk itself always uses the real screen it runs on.</p>
      <div class="pre-grid">${PRESETS.map(([w, h, n]) => `<button class="pre ${d.width === w && d.height === h ? 'on' : ''}" data-preset="${w}x${h}"><b>${w} × ${h}</b><span>${n}</span><i style="aspect-ratio:${w}/${h}"></i></button>`).join('')}</div>
      ${field(F('display.width', 'Custom width (px)', 'num', { min: 320, max: 15360, step: 10 }))}
      ${field(F('display.height', 'Custom height (px)', 'num', { min: 240, max: 8640, step: 10 }))}
      <p class="ag-p dim">Aspect ratio ${ratio} : 1 ${ratio > 1.8 ? '· wide screen' : ''}</p>
    </section>
    <section class="ag"><h3>How the app fits the screen</h3>
      <div class="fit-grid">${[['fill', 'Fill screen', 'Recommended. Works on any landscape screen (65″ TV, laptop, ultra-wide): everything scales to the screen and the layout grows to use its full width and height. Start & result stay centred.'], ['fit', 'Fit 16:9', 'Keeps the exact 1920×1080 design and adds bars on wider screens.'], ['stretch', 'Stretch', 'Fills every pixel by stretching. Shapes get distorted on wide screens.']]
        .map(([m, n, t]) => `<button class="fit ${d.mode === m ? 'on' : ''}" data-mode="${m}"><i class="fit-ic fit-${m}"><span></span></i><b>${n}</b><span>${t}</span></button>`).join('')}</div>
      ${d.mode === 'fill' ? field(F('display.maxWidth', 'Max width of the play area (px)', 'num', { min: 0, max: 15360, step: 20, hint: '0 = use the full width. On very wide screens e.g. 3200 keeps the panels readable.', sel: '.grid' })) : ''}
      ${d.mode === 'fit' ? field(F('display.barColor', 'Colour of the bars', 'text', { hint: 'e.g. #071d49 · empty = page background' })) : ''}
    </section>`;
}

function brandHtml() {
  const logo = (title, key, def, inputId, resetAct, sel, scale) => `<section class="ag" data-sel="${sel}"><h3>${title}</h3>
    <div class="a-logo"><img src="${draft[key] || def}" alt="" /></div>
    <div class="a-row">
      <label class="a-btn">Upload image<input type="file" accept="image/*" id="${inputId}" hidden /></label>
      ${draft[key] ? `<button class="a-btn ghost" data-act="${resetAct}">Use the built-in logo</button>` : ''}
    </div>
    ${field(F(scale, 'Size', 'range', { min: 0.5, max: 2, step: 0.05, pct: true, sel }))}
  </section>`;
  return logo('AbbVie logo (header, start, result)', 'logo', defaultLogo, 'aLogoFile', 'logoReset', '.top .logo, .att-logo, .res-logos', 'brand.logoScale') +
    logo('Ozurdex logo (header, start, result)', 'logo2', defaultLogo2, 'aLogo2File', 'logo2Reset', '.top .logo2, .att-logo2, .res-logos', 'brand.logo2Scale') +
    groupHtml(['Where they show', [...toggles((c) => /logo/.test(c.key))]]) +
    `<p class="ag-p dim">PNG or SVG with a transparent background, under ~1 MB. Hold either logo for 3 seconds on the touchscreen to open this panel.</p>`;
}

function statsHtml() {
  const s = getStats();
  const ok = [1, 2, 3, 4].reduce((a, i) => a + (s.success[i] || 0), 0);
  const tile = (n, l) => `<div class="st"><b>${n}</b><span>${l}</span></div>`;
  return `<section class="ag"><h3>Booth stats (this kiosk)</h3>
    <div class="st-grid">
      ${tile(s.sessions, 'Sessions')}${tile(s.submits, 'Combinations tried')}${tile(ok, 'Clusters formed')}${tile(s.fails, 'Not formed')}
      ${tile(s.submits ? Math.round((ok / s.submits) * 100) + '%' : '–', 'Success rate')}
      ${[1, 2, 3, 4].map((i) => tile(s.success[i] || 0, `Cluster ${i}`)).join('')}
    </div>
    <div class="a-row"><button class="a-btn ghost" data-act="statsReset">Reset stats</button></div>
  </section>`;
}

function systemHtml() {
  return `<section class="ag"><h3>Where settings are saved</h3><p class="ag-p">${SERVER
    ? '<b>On the server, shared by every screen.</b> Save &amp; apply updates the live link everywhere; other open screens reload by themselves the next time they are on the start screen.'
    : '<b>On this device only</b> (the app is opened as a file, not from the live link). Use Export / Import to copy them to another screen.'}</p></section>
    ${groupHtml(['Admin PIN', [F('admin.pin', 'PIN (4–8 digits)', 'text', { hint: 'Default 2026. Takes effect after Save & apply.' })]])}
    <section class="ag"><h3>Opening the admin</h3>
      <p class="ag-p">Hold the logo for 3 seconds · Ctrl + Shift + A · add <code>?admin</code> to the address</p></section>
    <section class="ag"><h3>Backup & copy to another screen</h3>
      <div class="a-row">
        <button class="a-btn" data-act="export">Export settings (.json)</button>
        <label class="a-btn">Import settings…<input type="file" accept="application/json,.json" id="aImport" hidden /></label>
      </div></section>
    <section class="ag"><h3>Reset</h3>
      <div class="a-row">
        <button class="a-btn ghost" data-act="resetDraft">Undo all unsaved changes</button>
        <button class="a-btn danger" data-act="resetAll">Factory reset</button>
      </div></section>
    <section class="ag"><h3>Screen</h3>
      <div class="a-row"><button class="a-btn ghost" data-act="fullscreen">Toggle fullscreen</button><button class="a-btn ghost" data-act="reload">Reload the activity</button></div></section>`;
}

// search across every regular field
function searchHtml() {
  const q = query.toLowerCase();
  const out = [];
  for (const t of TABS) {
    if (!t.id || CUSTOM[t.id]) continue;
    for (const [title, fields, sw, sel] of sectionFields(t.id)) {
      const hit = fields.filter((f) => `${f.label} ${title} ${t.label} ${f.path.startsWith('text.') ? getP(draft, f.path) : ''}`.toLowerCase().includes(q));
      if (hit.length) out.push(groupHtml([`${t.label} › ${title}`, hit.map((f) => ({ screen: t.screen, ...f })), sw, sel]));
    }
  }
  return out.length ? out.join('') : `<section class="ag"><p class="ag-p">Nothing found for “${esc(query)}”.</p></section>`;
}

// ---------------------------------------------------------------- live preview
const prev = { on: true, screen: 'play', cluster: 3, n: 0, ready: false, frame: null, hl: null, timer: null, ro: null, full: false };
const SCREENS = [['start', 'Start'], ['play', 'Play'], ['fail', 'Not formed'], ['result', 'Result']];
const baseUrl = () => location.href.split(/[?#]/)[0];

function previewHtml() {
  return `<div class="ap-bar">
      <b class="ap-t">Live preview</b>
      <div class="ap-seg">${SCREENS.map(([s, l]) => `<button data-screen-btn="${s}" class="${prev.screen === s ? 'on' : ''}">${l}</button>`).join('')}</div>
      <select id="apCluster" title="Cluster used in the preview">${[1, 2, 3, 4].map((i) => `<option value="${i}" ${prev.cluster === i ? 'selected' : ''}>Cluster ${i}</option>`).join('')}</select>
      <span class="ap-size" id="apSize"></span>
      <button class="ap-ic" data-act="prevReload" title="Replay">↻</button>
      <button class="ap-ic" data-act="prevFull" title="Bigger">⤢</button>
    </div>
    <div class="ap-view" id="apView"><div class="ap-frame" id="apFrame"></div><div class="ap-load" id="apLoad">Updating…</div></div>`;
}

function loadPreview() {
  clearTimeout(prev.timer);
  const box = document.getElementById('apFrame');
  if (!box || !prev.on) return;
  prev.ready = false;
  document.getElementById('apLoad').classList.add('on');
  const old = box.querySelector('iframe');
  const f = document.createElement('iframe');
  f.setAttribute('title', 'Live preview');
  if (prev.url) URL.revokeObjectURL(prev.url);
  prev.url = URL.createObjectURL(new Blob([previewDoc()], { type: 'text/html' }));
  prev.hl = null;
  f.src = prev.url;
  box.appendChild(f);
  prev.frame = f;
  if (old) setTimeout(() => old.remove(), 50);
  scalePreview();
}

// The preview is a copy of this very page with the draft settings baked in before any script runs.
function previewDoc() {
  const styles = [...document.head.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('');
  const mod = [...document.querySelectorAll('script[type="module"]')].find((s) => !s.src || /\/src\/main/.test(s.src));
  const js = mod.src ? `<script type="module" src="${mod.src}"></script>` : `<script type="module">${mod.textContent}</script>`;
  const data = JSON.stringify({ cfg: draft, screen: prev.screen, cluster: prev.cluster, hl: prev.hl }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><base href="${baseUrl()}" />${styles}<script>window.__DME_PREVIEW = ${data};</script>${js}</head><body>${window.__DME_BODY || ''}</body></html>`;
}
const schedulePreview = () => { clearTimeout(prev.timer); prev.timer = setTimeout(loadPreview, 650); };

function scalePreview() {
  const view = document.getElementById('apView');
  const box = document.getElementById('apFrame');
  if (!view || !box) return;
  const W = Math.max(320, draft.display.width || 1920);
  const H = Math.max(240, draft.display.height || 1080);
  const r = view.getBoundingClientRect();
  const s = Math.min((r.width - 20) / W, (r.height - 20) / H);
  box.style.width = `${W}px`;
  box.style.height = `${H}px`;
  box.style.transform = `translate(-50%, -50%) scale(${s})`;
  const lbl = document.getElementById('apSize');
  if (lbl) lbl.textContent = `${W} × ${H} · ${{ fill: 'Fill', fit: 'Fit', stretch: 'Stretch' }[draft.display.mode]} · ${Math.round(s * 100)}%`;
}

function onPreviewMsg(e) {
  if (!prev.frame || e.source !== prev.frame.contentWindow || !e.data) return;
  if (e.data.type === 'dme-ready') {
    prev.ready = true;
    const l = document.getElementById('apLoad');
    if (l) l.classList.remove('on');
  }
}

function setPreviewScreen(screen, cluster) {
  let change = false;
  if (screen && screen !== prev.screen) { prev.screen = screen; change = true; }
  if (cluster && cluster !== prev.cluster) { prev.cluster = cluster; change = true; }
  root().querySelectorAll('[data-screen-btn]').forEach((b) => b.classList.toggle('on', b.dataset.screenBtn === prev.screen));
  const sel = document.getElementById('apCluster');
  if (sel) sel.value = prev.cluster;
  if (change) loadPreview();
  return change;
}

// outline the part of the page a field controls (switching the preview screen first if needed)
function highlight(sel, screen, cluster) {
  if (!prev.on) return;
  if (setPreviewScreen(screen, cluster)) { prev.hl = sel; return; }
  if (!sel) return;
  if (prev.ready && prev.frame) prev.frame.contentWindow.postMessage({ type: 'dme-hl', sel }, '*');
  else prev.hl = sel;
}

// ---------------------------------------------------------------- panel
function showPanel() {
  draft = clone(cfg);
  errors = [];
  query = '';
  if (hooks.pause) hooks.pause();
  const r = root();
  r.className = 'open a-panel';
  r.innerHTML = `
    <aside class="a-side">
      <div class="a-brand"><b>Admin</b><span>DME Phenotype Decoder</span></div>
      <div class="a-search"><input type="search" id="aSearch" placeholder="Search settings…" /></div>
      <nav>${TABS.map((t) => (t.cat ? `<div class="a-cat">${t.cat}</div>` : `<button data-tab="${t.id}"><i>${t.icon}</i>${t.label}</button>`)).join('')}</nav>
    </aside>
    <div class="a-main">
      <header class="a-head">
        <h2 id="aTitle"></h2>
        <span class="a-dirty" id="aDirty">Unsaved changes</span>
        <button class="a-btn ghost" data-act="togglePrev" id="aPrevBtn">Hide preview</button>
        <button class="a-btn ghost" data-act="close">Close</button>
        <button class="a-btn" data-act="save">Save & apply</button>
      </header>
      <div class="a-err" id="aErr"></div>
      <div class="a-split">
        <div class="a-body" id="aBody"></div>
        <div class="a-prev" id="aPrev">${previewHtml()}</div>
      </div>
    </div>`;
  r.onclick = onClick;
  r.oninput = onInput;
  r.onchange = onChange;
  r.addEventListener('focusin', onFocus);
  addEventListener('message', onPreviewMsg);
  prev.ro = new ResizeObserver(scalePreview);
  prev.ro.observe(document.getElementById('apView'));
  prev.screen = TAB(tab).screen || prev.screen;
  renderTab();
  loadPreview();
}

function renderTab(keepScroll = false) {
  const body = document.getElementById('aBody');
  const st = keepScroll ? body.scrollTop : 0;
  const t = TAB(tab);
  document.getElementById('aTitle').textContent = query ? `Search: “${query}”` : `${t.label}`;
  root().querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', !query && b.dataset.tab === tab));
  body.innerHTML = query ? searchHtml() : CUSTOM[tab] ? CUSTOM[tab]() : sectionFields(tab).map(groupHtml).join('');
  body.scrollTop = st;
  markDirty();
}

function markDirty() {
  const d = document.getElementById('aDirty');
  if (d) d.classList.toggle('on', dirty());
  const e = document.getElementById('aErr');
  if (e) { e.innerHTML = errors.map((x) => `<div>⚠ ${esc(x)}</div>`).join(''); e.classList.toggle('on', errors.length > 0); }
}

function changed() {
  markDirty();
  schedulePreview();
}

function readValue(el) {
  const t = el.dataset.type;
  if (t === 'bool') return el.checked;
  if (t === 'num') { const n = parseFloat(el.value); return Number.isFinite(n) ? n : getP(draft, el.dataset.path); }
  if (t === 'lines') return el.value.split('\n').map((s) => s.trim()).filter(Boolean);
  return el.value;
}

function onFocus(e) {
  const a = e.target.closest('[data-sel], [data-screen]');
  if (a) highlight(a.dataset.sel, a.dataset.screen, a.dataset.cluster ? +a.dataset.cluster : null);
}

function onInput(e) {
  const el = e.target;
  if (el.id === 'aSearch') { query = el.value.trim(); renderTab(); return; }
  if (!el.dataset || !el.dataset.path) return;
  const path = el.dataset.path;
  const v = readValue(el);
  if (el.dataset.type === 'color') {
    if (el.type === 'text' && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v.trim())) return;
    setP(draft, path, v.trim());
    el.closest('.af-color').querySelectorAll('input').forEach((o) => { if (o !== el) o.value = o.type === 'color' ? hex6(v) : v.trim(); });
  } else setP(draft, path, v);
  const out = el.parentElement.querySelector('output');
  if (out) out.textContent = el.dataset.pct ? `${Math.round(v * 100)} %` : v;
  if (/^fonts\.\w+\.size$/.test(path)) { const smp = el.closest('section') && el.closest('section').querySelector('.ft-sample'); if (smp) smp.style.fontSize = `${Math.round(28 * v)}px`; }
  if (/^(theme\.|look\.(glow|eye|wave)\d$|fx\.(veil\d|rimColor|liquidColor|pedestalColor|ring2Color|holoColor)$)/.test(path) && el.dataset.type === 'color') draft.themePreset = 'custom';
  if (path.startsWith('display.')) scalePreview();
  changed();
}

function readFile(file, asText, fn) {
  const fr = new FileReader();
  fr.onload = () => fn(fr.result);
  if (asText) fr.readAsText(file); else fr.readAsDataURL(file);
}

function onChange(e) {
  const el = e.target;
  if (el.id === 'apCluster') { setPreviewScreen(null, +el.value); return; }
  if (el.dataset && el.dataset.font && el.files[0]) {
    const role = el.dataset.font;
    const file = el.files[0];
    readFile(file, false, (url) => {
      if (url.length > 3_000_000) { errors = [`“${file.name}” is too large to store on the kiosk. Use a .woff2 file under ~2 MB.`]; markDirty(); return; }
      draft.fonts[role].data = url;
      draft.fonts[role].file = file.name;
      errors = [];
      renderTab(true);
      changed();
    });
    return;
  }
  if ((el.id === 'aLogoFile' || el.id === 'aLogo2File') && el.files[0]) {
    const key = el.id === 'aLogoFile' ? 'logo' : 'logo2';
    readFile(el.files[0], false, (url) => {
      if (url.length > 2_500_000) { errors = ['That image is too large to store on the kiosk (keep it under ~1.5 MB).']; markDirty(); return; }
      draft[key] = url;
      errors = [];
      renderTab(true);
      changed();
    });
    return;
  }
  if (el.id === 'aImport' && el.files[0]) {
    readFile(el.files[0], true, (txt) => {
      try {
        const j = JSON.parse(txt);
        draft = merge(DEFAULTS, j && j.settings ? j.settings : j);
        errors = [];
        renderTab();
        changed();
      } catch {
        errors = ['That file is not a valid settings export.'];
        markDirty();
      }
    });
    return;
  }
  // re-render after discrete changes so the ↺ markers stay current
  if (el.dataset && el.dataset.path && (el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'color' || el.type === 'number')) renderTab(true);
}

function onClick(e) {
  const b = e.target.closest('button, [data-tab]');
  if (!b) return;
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    query = '';
    const s = document.getElementById('aSearch');
    if (s) s.value = '';
    errors = [];
    renderTab();
    const t = TAB(tab);
    if (t.screen) setPreviewScreen(t.screen);
    return;
  }
  if (b.dataset.screenBtn) { setPreviewScreen(b.dataset.screenBtn); return; }
  if (b.dataset.toggle) {
    const p = b.dataset.toggle;
    setP(draft, p, getP(draft, p) === false);
    b.classList.toggle('on', getP(draft, p) !== false);
    prev.hl = b.dataset.sel;
    if (!setPreviewScreen(b.dataset.screen)) changed(); else markDirty();
    return;
  }
  if (b.dataset.reset) { setP(draft, b.dataset.reset, clone(getP(DEFAULTS, b.dataset.reset))); renderTab(true); changed(); return; }
  if (b.dataset.preset) {
    const [w, h] = b.dataset.preset.split('x').map(Number);
    draft.display.width = w;
    draft.display.height = h;
    renderTab(true);
    scalePreview();
    changed();
    return;
  }
  if (b.dataset.mode) { draft.display.mode = b.dataset.mode; renderTab(true); scalePreview(); changed(); return; }
  if (b.dataset.step) {
    const p = draft.clusters[+b.dataset.ci].profile;
    p[b.dataset.k] = Math.max(0, Math.min(6, (p[b.dataset.k] || 0) + +b.dataset.step));
    renderTab(true);
    changed();
    return;
  }
  if (b.dataset.max) {
    const bm = draft.biomarkers[+b.dataset.bi];
    bm.max = Math.max(1, Math.min(6, bm.max + +b.dataset.max));
    renderTab(true);
    changed();
    return;
  }
  if (b.dataset.try) { const id = +b.dataset.try; closeAdmin(); hooks.tryCluster && hooks.tryCluster(id); return; }
  if (b.dataset.trymix) {
    const p = cfg.clusters[0].profile;
    const keys = KEYS.flatMap((k) => Array(p[k] || 0).fill(k));
    keys.push(KEYS.find((k) => k !== keys[0]) || KEYS[0]);
    closeAdmin();
    hooks.tryMix && hooks.tryMix(keys);
    return;
  }
  if (b.dataset.theme) {
    const id = b.dataset.theme;
    const p = THEME_PRESETS[id] || customThemes().find((m) => m.id === id);
    if (p) { applyTheme(p, id); renderTab(true); changed(); }
    return;
  }
  if (b.dataset.themedel) {
    confirmTap(b, 'Tap again to delete', () => {
      draft.customThemes = JSON.stringify(customThemes().filter((m) => m.id !== b.dataset.themedel));
      if (draft.themePreset === b.dataset.themedel) draft.themePreset = 'custom';
      renderTab(true); changed();
    });
    return;
  }
  if (b.dataset.sound) {
    sfx.unlock();
    sfx.setMuted(false);
    sfx.setVolume(draft.behaviour.volume);
    sfx.configure(draft.sound);
    if (sfx[b.dataset.sound]) sfx[b.dataset.sound]();
    return;
  }
  switch (b.dataset.act) {
    case 'themeSave': {
      const name = (document.getElementById('aThemeName').value || '').trim() || `My theme ${customThemes().length + 1}`;
      const id = `my-${Date.now().toString(36)}`;
      draft.customThemes = JSON.stringify([...customThemes(), { id, name, ...currentTheme() }]);
      draft.themePreset = id;
      renderTab(true); changed();
      break;
    }
    case 'logo2Reset':
      draft.logo2 = '';
      renderTab(true);
      changed();
      break;
    case 'save': {
      errors = validate(draft);
      if (errors.length) { markDirty(); return; }
      const label = b.textContent;
      b.disabled = true;
      b.textContent = SERVER ? 'Saving for all screens…' : 'Saving…';
      saveConfig(diff(DEFAULTS, draft) || {}, enteredPin)
        .then(() => location.reload())
        .catch((err) => {
          b.disabled = false;
          b.textContent = label;
          errors = [SERVER ? err.message : 'The kiosk storage is full. Use smaller font / logo files (woff2 fonts, compressed images) and try again.'];
          markDirty();
        });
      break;
    }
    case 'close':
      if (dirty()) confirmTap(b, 'Discard changes?', closeAdmin);
      else closeAdmin();
      break;
    case 'togglePrev':
      prev.on = !prev.on;
      root().classList.toggle('no-prev', !prev.on);
      b.textContent = prev.on ? 'Hide preview' : 'Show preview';
      if (prev.on) loadPreview(); else { const f = document.querySelector('#apFrame iframe'); if (f) f.remove(); prev.frame = null; }
      break;
    case 'prevReload': loadPreview(); break;
    case 'prevFull':
      prev.full = !prev.full;
      root().classList.toggle('prev-full', prev.full);
      setTimeout(scalePreview, 30);
      break;
    case 'fontRemove':
      draft.fonts[b.dataset.role].data = '';
      draft.fonts[b.dataset.role].file = '';
      renderTab(true);
      changed();
      break;
    case 'export': {
      const blob = new Blob([JSON.stringify({ app: 'dme-phenotype-decoder', version: 2, exported: new Date().toISOString(), settings: diff(DEFAULTS, draft) || {} }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dme-decoder-settings.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      break;
    }
    case 'resetDraft':
      draft = clone(cfg);
      errors = [];
      renderTab(true);
      changed();
      break;
    case 'resetAll':
      confirmTap(b, 'Tap again to reset everything', () => { resetConfig(enteredPin).then(() => location.reload()).catch((err) => { errors = [err.message]; markDirty(); }); });
      break;
    case 'logoReset':
      draft.logo = '';
      renderTab(true);
      changed();
      break;
    case 'statsReset':
      confirmTap(b, 'Tap again to reset stats', () => { resetStats(); renderTab(true); });
      break;
    case 'fullscreen':
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
      break;
    case 'reload':
      location.reload();
      break;
    default:
  }
}
