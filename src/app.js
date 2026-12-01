import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/greek-400.css';
import '@fontsource/inter/greek-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import './admin.css';
import defaultLogo from './assets/abbvie-logo.png';
import defaultLogo2 from './assets/ozurdex-logo.png';
import { bgfx } from './bgfx.js';
import { cfg, BIOMARKERS, BM, CATEGORIES, CLUSTERS, LEVELS, TXT, KEYS, COMPONENTS, PREVIEW, SERVER, SERVER_VERSION, shown, fmt, classify, closest, levelFromCounts, total, zeroCounts, bumpStat } from './config.js';
import { Lab } from './lab.js';
import { drawOCT } from './oct.js';
import { sfx } from './audio.js';
import { initAdmin, openAdmin, adminOpen } from './admin.js';

const B = cfg.behaviour;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const state = { mode: 'attract', counts: zeroCounts(), match: null, last: performance.now(), pointer: null, failKey: null, dropped: false };

const ICON = {
  soundOn: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.1-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M5 4v4h4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m7 12.5 3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M12 6.5v7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.4" fill="#fff"/></svg>',
  cross: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="m8 8 8 8m0-8-8 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M9 11V4.8a1.6 1.6 0 0 1 3.2 0V10l.1-1.2a1.6 1.6 0 0 1 3.1.2v1.4a1.6 1.6 0 0 1 3.1.3V16a6 6 0 0 1-6 6h-.8a6 6 0 0 1-4.6-2.2L4 16.5a1.7 1.7 0 0 1 2.5-2.3L9 16z" fill="#fff" stroke="#071d49" stroke-width="1.4" stroke-linejoin="round"/></svg>',
};

const icons = (n) => (n === 0 ? '<span class="ic minus"></span>' : '<span class="ic plus"></span>'.repeat(n));
const clusterName = (id) => `${TXT.clusterWord} ${id}`;
const catChip = (c) => `<span class="cat cat-${c}">${CATEGORIES[c].icon}${CATEGORIES[c].label}</span>`;

// ------------------------------------------------------------------ stage scaling + theme
// Display modes: fill (default) = the 1920×1080 design is scaled to the screen and the layout grows
// to cover it, wider (ultra-wide) or taller (16:10 / 4:3 laptops), so any landscape screen is used
// edge to edge with the same proportions · fit = 16:9 with bars · stretch = scaled non-uniformly.
function fit() {
  const D = cfg.display;
  const w = innerWidth;
  const h = innerHeight;
  let W = 1920;
  let H = 1080;
  let sx;
  let sy;
  if (D.mode === 'stretch') { sx = w / 1920; sy = h / 1080; } else {
    sx = sy = Math.min(w / 1920, h / 1080);
    if (D.mode === 'fill') { W = Math.max(1920, Math.round(w / sx)); H = Math.max(1080, Math.round(h / sy)); }
  }
  document.documentElement.style.setProperty('--H', `${H}px`);
  document.documentElement.style.setProperty('--oy', `${(H - 1080) / 2}px`);
  const st = document.documentElement.style;
  st.setProperty('--s', Math.min(sx, sy));
  st.setProperty('--sx', sx);
  st.setProperty('--sy', sy);
  st.setProperty('--W', `${W}px`);
  st.setProperty('--ox', `${(W - 1920) / 2}px`);
  // play-area width cap: admin value, or by default 2.2 × the height so panels never run edge to edge on wide screens
  st.setProperty('--gmax', `${D.maxWidth > 0 ? D.maxWidth : Math.round(H * 2.2)}px`);
  document.body.style.background = D.mode === 'fit' && D.barColor ? D.barColor : '';
  requestAnimationFrame(layoutHint);
}

// panels that are switched off give their room to the others
function layoutGrid() {
  const cols = [];
  if (shown('matrix')) cols.push('680fr');
  cols.push('820fr');
  if (shown('meter')) cols.push('300fr');
  $('.grid').style.gridTemplateColumns = cols.join(' ');
  document.body.classList.toggle('no-foot', !shown('foot'));
}

function applyShow() {
  for (const c of COMPONENTS) $$(c.sel).forEach((el) => el.classList.toggle('is-off', !shown(c.key)));
}

// drag-hint end point = centre of the tube bay, whatever the screen width
function layoutHint() {
  const db = $('#dropBody');
  const bay = $('#tubeStage');
  if (!db || !bay) return;
  const sx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sx')) || 1;
  const sy = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sy')) || 1;
  const a = db.getBoundingClientRect();
  const b = bay.getBoundingClientRect();
  db.style.setProperty('--hx', `${(b.left + b.width / 2 - a.left) / sx - 54}px`);
  db.style.setProperty('--hy', `${(b.top + b.height * 0.55 - a.top) / sy - 62}px`);
}

// fonts: a built-in family, or an uploaded file registered as "DME <role>"
const FALLBACK = { title: "'Arial Narrow', 'Segoe UI', sans-serif", head: "'Arial Narrow', 'Segoe UI', sans-serif", body: "'Segoe UI', Arial, sans-serif" };
async function applyFonts() {
  const st = document.documentElement.style;
  const jobs = [];
  for (const role of ['title', 'head', 'body']) {
    const f = cfg.fonts[role];
    let fam = `'${f.family}', ${FALLBACK[role]}`;
    if (f.data) {
      try {
        const face = new FontFace(`DME ${role}`, `url(${f.data})`, { weight: '100 900', style: 'normal' });
        document.fonts.add(face);
        jobs.push(face.load().catch(() => {}));
        fam = `'DME ${role}', ${fam}`;
      } catch { /* bad font file: keep the built-in family */ }
    }
    st.setProperty(`--${role}`, fam);
    st.setProperty(`--fs-${role}`, Math.max(0.5, Math.min(2, Number(f.size) || 1)));
  }
  await Promise.all(jobs);
}

function applyTheme() {
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(cfg.theme)) root.setProperty(`--${k}`, v);
  const Lk = cfg.look;
  for (const k of ['glow1', 'glow2', 'glow3', 'eye1', 'eye2', 'eye3', 'wave1', 'wave2']) root.setProperty(`--${k}`, Lk[k]);
  const pa = Math.max(0.2, Math.min(1, Lk.panelAlpha));
  const pn = parseInt(String(cfg.theme.panel || '#ffffff').replace('#', '').slice(0, 6), 16) || 0xffffff;
  root.setProperty('--panel-glass', `rgba(${(pn >> 16) & 255}, ${(pn >> 8) & 255}, ${pn & 255}, ${pa})`);
  root.setProperty('--logoS', cfg.brand.logoScale);
  root.setProperty('--logo2S', cfg.brand.logo2Scale);
  document.body.classList.toggle('title-grad', !!Lk.titleGradient);
  CLUSTERS.forEach((c) => root.setProperty(`--c${c.id}`, c.header));
  document.title = TXT.title.replace(/<[^>]+>/g, '');
}

// ------------------------------------------------------------------ build static UI
function build() {
  $$('[data-t]').forEach((el) => { el.innerHTML = fmt(TXT[el.dataset.t]); });
  $$('img.logo').forEach((i) => { i.src = cfg.logo || defaultLogo; });
  $$('img.logo2').forEach((i) => { i.src = cfg.logo2 || defaultLogo2; });
  $('#btnRestart').innerHTML = ICON.restart;
  $('#btnSound').innerHTML = sfx.muted ? ICON.soundOff : ICON.soundOn;
  $('.goal-ic').innerHTML = ICON.hand;
  $('.dh-hand').innerHTML = ICON.hand;

  // matrix: + per count, – for 0, straight from the cluster profiles
  let h = `<thead><tr><th class="mk">${TXT.matrixMarkerHead}</th>`;
  for (const c of CLUSTERS) h += `<th class="col col-${c.id}" style="--cc:${c.header}">${clusterName(c.id)}</th>`;
  h += `<th class="you">${TXT.yourMixHead}</th></tr></thead><tbody>`;
  for (const bm of BIOMARKERS) {
    h += `<tr data-key="${bm.key}"><th class="rowh"><span class="sw" style="--c:${bm.color}"></span>${bm.short}</th>`;
    for (const c of CLUSTERS) h += `<td class="col col-${c.id}" style="--cc:${c.header}" data-v="${c.profile[bm.key]}"><div class="icons">${icons(c.profile[bm.key])}</div></td>`;
    h += `<td class="you" id="you-${bm.key}"></td></tr>`;
  }
  $('#matrix').innerHTML = h + '</tbody>';
  $('#legend').innerHTML = `<span><span class="ic plus"></span>${TXT.legendPlus}</span><span><span class="ic minus"></span>${TXT.legendMinus}</span>`;

  // meter labels (top → bottom)
  $('#meterLabels').innerHTML = [4, 3, 2, 1].map((id) => `
    <div class="ml" data-id="${id}" style="--lc:${LEVELS[id].color};--lt:${LEVELS[id].text}">
      <span class="ml-arrow"></span>
      <div><b>${LEVELS[id].name}</b><small>${clusterName(id)}</small></div>
    </div>`).join('');

  // drop rows: ball, short name + full name, level pips, minus
  $('#rows').innerHTML = BIOMARKERS.map((bm) => `
    <div class="row" data-key="${bm.key}" style="--c:${bm.color};--pc:${bm.dot || bm.color}">
      <div class="slot" data-key="${bm.key}"><span class="fix" id="fix-${bm.key}"></span></div>
      <div class="row-text">
        <div class="row-name">${bm.short}<button class="info-btn" data-key="${bm.key}" aria-label="About ${bm.short}">i</button></div>
        <div class="row-full">${bm.name}</div>
      </div>
      <div class="pips" id="pips-${bm.key}">${'<i></i>'.repeat(bm.max)}</div>
      <button class="minus-btn" data-key="${bm.key}" aria-label="Remove one ${bm.short}">−</button>
    </div>`).join('');

  const cats = ['inflammatory', 'fluid', 'structural'];
  $('#footTags').innerHTML = cats.map((c) => `<span class="tag">${CATEGORIES[c].icon}${CATEGORIES[c].label}</span>`).join('');
  $('#attLegend').innerHTML = BIOMARKERS.map((bm) => `<span class="leg"><i style="--c:${bm.color}"></i>${bm.short}</span>`).join('');
  $('#attFoot').innerHTML = fmt(TXT.attFoot) + (cfg.jobCode ? ` &nbsp;·&nbsp; ${cfg.jobCode}` : '');
  applyShow();
  layoutGrid();
  $('#refs').innerHTML = `<div class="refs-card"><button class="refs-x" aria-label="Close">×</button><h3>${TXT.refsBtn}</h3>${fmt(TXT.footNotes)}${cfg.jobCode ? `<p class="job">${cfg.jobCode}</p>` : ''}</div>`;
}

// ------------------------------------------------------------------ live UI updates
function update(counts) {
  const changed = KEYS.some((k) => counts[k] !== state.counts[k]);
  state.counts = counts;
  const m = (state.match = classify(counts));
  const n = total(counts);
  if (n) state.dropped = true;
  if (changed && state.failKey) clearFail();
  const near = n && !m && cfg.rules.showHint ? closest(counts) : null;

  for (const bm of BIOMARKERS) {
    const c = counts[bm.key];
    const row = $(`.row[data-key="${bm.key}"]`);
    row.classList.toggle('has', c > 0);
    row.classList.toggle('full', c >= bm.max);
    $$(`#pips-${bm.key} i`).forEach((p, i) => p.classList.toggle('on', i < c));
    $(`#you-${bm.key}`).innerHTML = `<div class="icons">${icons(c)}</div>`;
  }

  // matrix: exact match lights its column; otherwise the closest column is outlined, cells marked ok / off
  const table = $('#matrix');
  const col = m ? m.cluster.id : near ? near.cluster.id : '';
  table.dataset.active = col;
  table.classList.toggle('near', !m && !!near);
  table.classList.toggle('exact', !!m);
  $$('#matrix td.col').forEach((td) => td.classList.remove('hit', 'miss'));
  if (col) {
    for (const bm of BIOMARKERS) {
      const td = table.querySelector(`tr[data-key="${bm.key}"] td.col-${col}`);
      td.classList.add(+td.dataset.v === counts[bm.key] ? 'hit' : 'miss');
    }
  }

  const pill = $('#matchPill');
  if (!n) {
    pill.className = 'match idle';
    pill.innerHTML = `<span class="mdot"></span><b>${TXT.pillIdleTitle}</b>`;
  } else if (m) {
    pill.className = 'match on';
    pill.innerHTML = `${ICON.check}<b>${fmt(TXT.pillReadyTitle, { n: m.cluster.id, level: m.level.name })}</b>`;
  } else {
    pill.className = 'match no';
    pill.innerHTML = `${ICON.warn}<b>${near ? fmt(TXT.pillHint, { n: near.cluster.id, d: near.d, s: near.d === 1 ? '' : 's' }) : TXT.pillNoTitle}</b>`;
  }

  // meter rises with the + balls; the cluster label lights only on an exact match
  const lv = m ? m.cluster.id : levelFromCounts(counts);
  const fills = LEVELS.map((l) => l.fill);
  const i0 = Math.floor(lv);
  const fill = i0 >= 4 ? fills[4] : fills[i0] + (fills[i0 + 1] - fills[i0]) * (lv - i0);
  const mf = $('#meterFill');
  if (mf.style.height !== `${fill}%`) {
    mf.style.height = `${fill}%`;
    mf.classList.remove('slosh'); void mf.offsetWidth; mf.classList.add('slosh');
    clearTimeout(update.slosh);
    update.slosh = setTimeout(() => mf.classList.remove('slosh'), 1400);
  }
  // the gradient spans the whole tube (not the fill), so the colour at the surface goes yellow → red as it rises
  mf.style.backgroundSize = `100% ${Math.max(40, mf.parentElement.clientHeight - 14)}px`;
  mf.classList.toggle('full', fill >= 99.5);
  mf.classList.toggle('waves', !!cfg.fx.meterWave);
  $$('#meterLabels .ml').forEach((el) => {
    el.classList.toggle('active', !!m && +el.dataset.id === m.cluster.id);
    el.classList.toggle('reach', !m && n > 0 && +el.dataset.id === Math.round(lv));
  });

  $('#dropBody').classList.toggle('empty', !n);
  $('#dropBody').classList.toggle('hinting', !n && !state.dropped && shown('drop.hint'));
  $('#btnSubmit').classList.toggle('ready', n > 0);
  $('#btnSubmit').classList.toggle('match', !!m);
  lab && lab.setLevel(lv);
}

// ------------------------------------------------------------------ toast / info / references
let toastTimer;
function toast(msg) {
  if (!shown('fb.toast')) return;
  const t = $('#toast');
  t.innerHTML = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function openInfo(key) {
  const bm = BM[key];
  const pop = $('#infoPop');
  const row = $(`.row[data-key="${key}"]`);
  const s = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sy')) || 1;
  const top = (row.getBoundingClientRect().top - $('#dropPanel').getBoundingClientRect().top) / s;
  pop.style.setProperty('--c', bm.color);
  pop.style.top = `${Math.min(top - 20, 380)}px`;
  pop.innerHTML = `
    <button class="close" aria-label="Close">×</button>
    <div class="ip-head"><span class="ip-ball"></span><div><h3>${bm.short} <small>${bm.name}</small></h3>${catChip(bm.category)}</div></div>
    <ul>${bm.facts.map((f) => `<li>${f}</li>`).join('')}</ul>
    <p class="ip-shown">${fmt(TXT.infoShown, { shown: bm.shownAs, max: '+'.repeat(bm.max) })}</p>
    ${bm.note ? `<p class="ip-note">${bm.note}</p>` : ''}`;
  pop.classList.add('show');
  sfx.tap();
}
const closeInfo = () => $('#infoPop').classList.remove('show');
const openRefs = () => { sfx.tap(); $('#refs').classList.add('show'); };
const closeRefs = () => $('#refs').classList.remove('show');

// ------------------------------------------------------------------ result
let resultTimer;
function showResult(m, counts) {
  const c = m.cluster;
  state.lastCluster = c;
  $('#resCluster').textContent = clusterName(c.id).toUpperCase();
  $('#resCluster').style.setProperty('--cc', c.header);
  $('#resLevel').innerHTML = `<span style="--lc:${m.level.color}">${m.level.name}${TXT.resLevelSuffix}</span>`;
  $('#resUsed').innerHTML = BIOMARKERS.filter((bm) => counts[bm.key]).map((bm) => `<span class="leg"><i style="--c:${bm.color}"></i>${bm.short} ×${counts[bm.key]}</span>`).join('');
  const insights = c.insights.slice(0, Math.max(0, B.resultInsights));

  $('#resCard').innerHTML = `
    <div class="rc-title" style="--cc:${c.header};--lc:${m.level.color}">
      <h2>${clusterName(c.id)}</h2><span class="rc-chip">${m.level.name}</span>
    </div>
    <p class="rc-headline">${c.headline}<sup>14</sup></p>
    ${shown('res.oct') ? `<figure class="rc-oct">
      <canvas id="octCanvas" width="744" height="236"></canvas>
      <figcaption><span>${TXT.octCaption}</span>
        <span class="oct-leg"><i style="--c:#FF1616"></i>IRF<i style="--c:#1430FF"></i>SRF<i style="--c:#FFE600"></i>I-HRF<i style="--c:#FF8A1A"></i>ELM<i style="--c:#FFE51A"></i>EZ</span>
      </figcaption>
    </figure>` : ''}
    ${insights.length ? `<ul class="rc-insights">${insights.map((i) => `<li>${i}</li>`).join('')}</ul>` : ''}
    <div class="rc-actions">
      <button class="btn-primary" id="btnAgain">${TXT.btnAgain}</button>
      <button class="btn-ghost" id="btnFinish">${TXT.btnFinish}</button>
    </div>
    <p class="rc-foot">${fmt(TXT.resFoot)}</p>`;
  if (shown('res.oct')) drawOCT($('#octCanvas'), { ...counts, dist: c.dist }, 3 + c.id * 17 + total(counts));
  applyShow();
  $('#btnAgain').onclick = () => { sfx.restart(); backToPlay(); };
  $('#btnFinish').onclick = () => { sfx.finish(); goAttract(); };
  $('#result').classList.add('show');
  setStage('result');
  clearTimeout(resultTimer);
  if (B.resultReturnSec > 0) resultTimer = setTimeout(() => { if (state.mode === 'result') goAttract(); }, B.resultReturnSec * 1000);
}

// ------------------------------------------------------------------ failed formation: a centred pop-up
// ("No cluster formed" + closest-cluster hint + Try again). What Try again does is an admin setting.
function showFail(counts) {
  const near = cfg.rules.showFailCompare ? closest(counts) : null;
  let fixes = '';
  if (near) {
    for (const bm of BIOMARKERS) {
      const d = near.diff[bm.key];
      if (!d) continue;
      const txt = d > 0 ? `+${d}` : `−${-d}`;
      fixes += `<span class="fb-chip ${d > 0 ? 'more' : 'less'}" style="--c:${bm.color}"><i></i>${bm.short} ${txt}</span>`;
      if (B.tryAgain === 'keep') {
        const f = $(`#fix-${bm.key}`);
        f.textContent = txt;
        f.className = `fix show ${d > 0 ? 'more' : 'less'}`;
      }
    }
  }
  state.failKey = JSON.stringify(counts);
  if (!shown('fb.bar')) { toast(TXT.failTitle); setStage('play'); tryAgain(true); return; }
  $('#fpIc').innerHTML = ICON.cross;
  $('#fpHint').innerHTML = near
    ? `<div class="fp-near">${fmt(TXT.failClosest, { n: near.cluster.id })}</div><div class="fp-chips">${fixes}</div>`
    : `<div class="fp-near">${TXT.failNoHint}</div>`;
  applyShow();
  $('#failPop').classList.add('show');
  setStage('failed');
}

const hideFailPop = () => $('#failPop').classList.toggle('show', false);

function clearFail() {
  state.failKey = null;
  hideFailPop();
  $$('.fix').forEach((f) => { f.className = 'fix'; });
}

// Try again: return (balls fly back to their rows) · clear (tube empties) · keep (balls stay, ±1 badges) · start (start screen)
function tryAgain(auto) {
  if (!auto) sfx.restart();
  hideFailPop();
  const act = B.tryAgain;
  if (act === 'start') { goAttract(); return; }
  setStage('play');
  if (act === 'keep') return; // the badges stay until the mix changes
  clearFail();
  state.dropped = true;
  if (act === 'clear') lab.clearTube(); else lab.returnAll();
}

// ------------------------------------------------------------------ modes
function setStage(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
}

function goAttract() {
  closeInfo();
  closeRefs();
  clearFail();
  clearTimeout(resultTimer);
  $('#result').classList.remove('show', 'prep');
  if (lab.mode === 'result' || lab.mode === 'forming') lab.resetToPlay();
  lab.clearTube();
  state.dropped = false;
  setStage('attract');
  lab.setMode('attract');
}

function startPlay() {
  sfx.unlock();
  sfx.tap();
  bumpStat((s) => { s.sessions++; });
  state.dropped = false;
  setStage('play');
  lab.setMode('play');
  update(lab.counts());
}

// "Form Another Cluster": per cluster (admin setting) either keep the visitor's mix — the balls go back into
// the jar so they can adjust it — or break the cluster and start again with an empty jar.
function backToPlay() {
  clearTimeout(resultTimer);
  $('#result').classList.remove('show', 'prep');
  state.dropped = true;
  if (state.lastCluster && state.lastCluster.again === 'clear') {
    setStage('forming');
    lab.dropCluster(() => setStage('play'));
    return;
  }
  lab.returnClusterToTube();
  setStage('play');
}

function submit() {
  if (state.mode !== 'play' || lab.mode !== 'play') return;
  const counts = { ...lab.counts() };
  if (!total(counts)) { sfx.error(); toast(TXT.toastEmpty); return; }
  closeInfo();
  clearFail();
  const m = classify(counts);
  bumpStat((s) => { s.submits++; if (m) s.success[m.cluster.id] = (s.success[m.cluster.id] || 0) + 1; else s.fails++; });
  setStage('forming');
  if (!m) { lab.failCluster(() => { if (state.mode === 'forming') showFail(counts); }); return; }
  $('#result').classList.add('prep');
  const anchor = $('#molAnchor').getBoundingClientRect();
  lab.formCluster({ ...m.cluster, glow: m.level.color }, anchor, () => showResult(m, counts));
}

// demo / admin preview: put exactly a cluster's + balls (or any mix) into the tube
function playMix(keys, thenSubmit) {
  if (state.mode !== 'play') { goAttract(); startPlay(); }
  lab.clearTube();
  keys.forEach((k, i) => setTimeout(() => lab.autoAdd(k), 350 + i * 240));
  if (thenSubmit) setTimeout(submit, 700 + keys.length * 240 + 1400);
}
const profileKeys = (p) => KEYS.flatMap((k) => Array(p[k] || 0).fill(k));

// ------------------------------------------------------------------ input
function overTube(x, y) {
  const r = $('#tubeStage').getBoundingClientRect();
  const pad = r.width * 0.12;
  return x > r.left && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
}

let pressTimer = null;
function bindInput() {
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', (e) => {
    if (adminOpen() || e.target.closest('#admin')) return;
    state.last = performance.now();
    sfx.unlock();
    // hold the logo for 3 s → admin PIN
    if (e.target.closest('img.logo, img.logo2')) {
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => { pressTimer = null; openAdmin(); }, 3000);
      return;
    }
    if ($('#refs').classList.contains('show')) { if (!e.target.closest('.refs-card') || e.target.closest('.refs-x')) closeRefs(); return; }
    if (state.mode === 'attract') { startPlay(); return; }
    if (state.mode !== 'play') return;
    if (!e.target.closest('.info-pop') && !e.target.closest('.info-btn')) closeInfo();
    if (e.target.closest('button') || state.pointer !== null) return;
    const row = e.target.closest('.row');
    let ok = false;
    if (row) ok = lab.beginSlotDrag(row.dataset.key, e.clientX, e.clientY);
    else if (e.target.closest('#tubeStage')) ok = lab.tryPickTubeBall(e.clientX, e.clientY);
    if (ok) { state.pointer = e.pointerId; state.dropped = true; $('#dropBody').classList.remove('hinting'); e.preventDefault(); }
  }, { passive: false });
  const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== state.pointer) return;
    state.last = performance.now();
    lab.dragMove(e.clientX, e.clientY);
  });
  const end = (e) => {
    cancelPress();
    if (e.pointerId !== state.pointer) return;
    state.pointer = null;
    lab.dragEnd(e.clientX, e.clientY);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  document.addEventListener('click', (e) => {
    if (e.target.closest('#admin')) return;
    const info = e.target.closest('.info-btn');
    if (info) { const open = $('#infoPop').classList.contains('show') && $('#infoPop').dataset.key === info.dataset.key; if (open) closeInfo(); else { openInfo(info.dataset.key); $('#infoPop').dataset.key = info.dataset.key; } return; }
    if (e.target.closest('.info-pop .close')) { closeInfo(); return; }
    const minus = e.target.closest('.minus-btn');
    if (minus && state.mode === 'play') { if (!lab.removeOne(minus.dataset.key)) sfx.error(); return; }
  });
  $('#btnSubmit').addEventListener('click', submit);
  $('#btnTryAgain').addEventListener('click', () => { if (state.mode === 'failed') tryAgain(); });
  $('#btnRefs').addEventListener('click', openRefs);
  $('#btnRestart').addEventListener('click', () => { if (state.mode === 'play') { lab.clearTube(); sfx.restart(); } });
  $('#btnSound').addEventListener('click', () => {
    sfx.setMuted(!sfx.muted);
    $('#btnSound').innerHTML = sfx.muted ? ICON.soundOff : ICON.soundOn;
  });
  $$('img.logo').forEach((l) => l.addEventListener('dblclick', toggleFullscreen));
  addEventListener('keydown', (e) => {
    if (adminOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { e.preventDefault(); openAdmin(); return; }
    if (B.fullscreenKey && (e.key === 'f' || e.key === 'F')) toggleFullscreen();
    if (e.key === 'Escape' && state.mode !== 'attract') goAttract();
  });
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

// ------------------------------------------------------------------ boot
let lab = null;

async function boot() {
  sfx.setMuted(!B.soundOn);
  sfx.setVolume(B.volume);
  sfx.configure(cfg.sound);
  if (PREVIEW) document.body.classList.add('is-preview');
  applyTheme();
  build();
  fit();
  setStage('attract');
  bgfx.init();
  try {
    await Promise.race([
      Promise.all([applyFonts(), document.fonts.load('800 100px Inter'), document.fonts.load('700 40px "Barlow Condensed"')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* fall back to system fonts */ }

  lab = new Lab($('#gl'), {
    tubeRect: () => $('#tubeStage').getBoundingClientRect(),
    slotRects: () => Object.fromEntries($$('.slot').map((s) => [s.dataset.key, s.getBoundingClientRect()])),
    attractRect: () => $('#attractAnchor').getBoundingClientRect(),
    overTube,
    canAdd: (key) => lab.counts()[key] < BM[key].max,
    canTap: () => B.tapToAdd,
    canTapRemove: () => B.tapToRemove,
    attractOn: () => shown('att.molecule'),
    onFull: (key) => toast(fmt(TXT.toastMax, { bm: BM[key].short, max: '+'.repeat(BM[key].max) })),
    onCounts: update,
    onHover: (on) => $('#tubeStage').classList.toggle('hover', on),
  });
  update(zeroCounts());
  lab.resize();
  // keep the 3D tube / balls / molecule glued to their boxes whenever anything changes size
  // (window resize, fullscreen, browser zoom, TV scaling, fonts finishing loading, panels switched)
  let relayout = 0;
  const reflow = () => { cancelAnimationFrame(relayout); relayout = requestAnimationFrame(() => { fit(); lab.resize(); layoutHint(); }); };
  addEventListener('resize', reflow);
  document.addEventListener('fullscreenchange', reflow);
  window.visualViewport && visualViewport.addEventListener('resize', reflow);
  document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', reflow);
  if (window.ResizeObserver) {
    let first = true;
    const ro = new ResizeObserver(() => { if (first) { first = false; return; } cancelAnimationFrame(relayout); relayout = requestAnimationFrame(() => { lab.layout(); layoutHint(); }); });
    ['#tubeStage', '#rows', '#attractAnchor', '#molAnchor'].forEach((sel) => { const el = $(sel); if (el) ro.observe(el); });
  }
  bindInput();
  layoutHint();

  if (PREVIEW) { window.__dme = { lab, state, cfg }; document.body.classList.add('ready'); bootPreview(); return; }
  perfGuard();

  initAdmin({
    pause: () => { lab.pause(); bgfx.pause(); },
    resume: () => { lab.resume(); bgfx.resume(); },
    tryCluster: (id) => { const c = CLUSTERS.find((x) => x.id === id); if (c) playMix(profileKeys(c.profile), true); },
    tryMix: (keys) => playMix(keys, true),
  });

  // live link: settings saved on another screen → reload here once this screen is back on the start screen
  let newSettings = false;
  if (SERVER) {
    setInterval(() => {
      if (newSettings || document.hidden) return;
      fetch('/api/config/version', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j && j.v && j.v !== SERVER_VERSION) newSettings = true; }).catch(() => {});
    }, 20000);
  }

  setInterval(() => {
    if (newSettings && state.mode === 'attract' && !adminOpen() && state.pointer === null) { location.reload(); return; }
    if (adminOpen()) { state.last = performance.now(); return; }
    if (B.idleSec > 0 && state.mode !== 'attract' && state.mode !== 'forming' && performance.now() - state.last > B.idleSec * 1000 && state.pointer === null) goAttract();
  }, 1000);

  // ?demo=play|result&mix=irf,ihrf  — preview a state without touching the screen;  ?admin opens the PIN gate
  const q = new URLSearchParams(location.search);
  if (q.get('demo')) {
    startPlay();
    const mix = (q.get('mix') || 'irf,irf,srf,ez,ihrf,ihrf,ihrf').split(',').filter((k) => BM[k]);
    mix.forEach((k, i) => setTimeout(() => lab.autoAdd(k), 300 + i * 260));
    if (q.get('demo') === 'result') setTimeout(submit, 600 + mix.length * 260 + 1500);
  }
  if (q.has('admin')) openAdmin();

  window.__dme = { lab, state, classify, closest, cfg }; // handy for on-site debugging from the console
  document.body.classList.add('ready');
}

// ------------------------------------------------------------------ performance guard
// look.perf: lite = always light effects · high = never · auto = measure the frame rate for a few seconds
// (a few times after start-up) and switch to light effects if the screen drops below ~27 fps.
function goLite() {
  if (document.body.classList.contains('lite')) return;
  document.body.classList.add('lite');
  bgfx.setLite(true);
  lab.setLite();
}
function perfGuard() {
  const mode = cfg.look.perf;
  if (mode === 'lite') { goLite(); return; }
  if (mode === 'high') return;
  let tries = 0;
  const sample = () => {
    if (document.body.classList.contains('lite') || tries++ > 3) return;
    if (document.hidden || adminOpen()) { setTimeout(sample, 4000); return; }
    let n = 0;
    const t0 = performance.now();
    const f = () => {
      n++;
      if (performance.now() - t0 < 3000) requestAnimationFrame(f);
      else if (n / 3 < 27) goLite(); // ~27 fps: still safe on 30 Hz TVs
      else setTimeout(sample, 20000);
    };
    requestAnimationFrame(f);
  };
  setTimeout(sample, 4000);
}

// ------------------------------------------------------------------ admin live preview (this copy runs in an iframe)
function bootPreview() {
  const P = window.__DME_PREVIEW;
  const highlight = (sel) => {
    $$('.dme-hl').forEach((el) => el.classList.remove('dme-hl'));
    if (!sel) return;
    const els = $$(sel).filter((el) => !el.classList.contains('is-off'));
    els.forEach((el) => { void el.offsetWidth; el.classList.add('dme-hl'); });
    clearTimeout(highlight.t);
    highlight.t = setTimeout(() => els.forEach((el) => el.classList.remove('dme-hl')), 2600);
  };
  addEventListener('message', (e) => { if (e.data && e.data.type === 'dme-hl') highlight(e.data.sel); });
  const c = CLUSTERS.find((x) => x.id === (P.cluster || 3)) || CLUSTERS[0];
  const keys = profileKeys(c.profile);
  let wait = 300;
  if (P.screen === 'play') { startPlay(); keys.forEach((k, i) => setTimeout(() => lab.autoAdd(k), 200 + i * 120)); wait = 600 + keys.length * 120; }
  if (P.screen === 'empty') { startPlay(); wait = 400; }
  if (P.screen === 'fail') {
    startPlay();
    const wrong = keys.length > 1 ? keys.slice(0, -1) : [KEYS.find((k) => k !== keys[0]) || KEYS[0]];
    wrong.forEach((k, i) => setTimeout(() => lab.autoAdd(k), 200 + i * 120));
    setTimeout(submit, 500 + wrong.length * 120 + 900);
    wait = 500 + wrong.length * 120 + 5200;
  }
  if (P.screen === 'result') {
    startPlay();
    keys.forEach((k, i) => setTimeout(() => lab.autoAdd(k), 200 + i * 120));
    setTimeout(submit, 500 + keys.length * 120 + 900);
    wait = 500 + keys.length * 120 + 5600;
  }
  setTimeout(() => { window.parent.postMessage({ type: 'dme-ready' }, '*'); if (P.hl) highlight(P.hl); }, wait);
}

boot();
