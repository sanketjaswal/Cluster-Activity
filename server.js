// Web server for Heroku: serves the single-file build (dist/index.html) and keeps the admin settings
// on the server, so every screen that opens the live link shows the same setup.
//
// Settings storage
//   MONGODB_URI set  → MongoDB (collection "settings", document "config"); survives restarts/deploys
//   no MONGODB_URI   → data/settings.json on disk (fine locally; on Heroku it is wiped on every restart)
// Env: PORT, MONGODB_URI, MONGODB_DB (default "dme_decoder")
//
// The current settings are written into the page (window.__DME_SERVER) before the app script runs,
// so the app starts with them immediately. Admin "Save & apply" → PUT /api/config (checked against the PIN).
import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const PORT = process.env.PORT || 3000;
const DEFAULT_PIN = '2026'; // same as DEFAULTS.admin.pin in src/config.js
const MAX_BODY = 30 * 1024 * 1024; // fonts + logo are stored as data URLs
const html = readFileSync(new URL('./dist/index.html', import.meta.url), 'utf8');

// ------------------------------------------------------------------ storage
let settings = {};
let version = 0;

const store = await (async () => {
  if (process.env.MONGODB_URI) {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const col = client.db(process.env.MONGODB_DB || 'dme_decoder').collection('settings');
    console.log('Settings: MongoDB');
    return {
      async load() { const d = await col.findOne({ _id: 'config' }); return d ? { settings: d.settings || {}, version: d.version || 0 } : null; },
      async save(s, v) { await col.updateOne({ _id: 'config' }, { $set: { settings: s, version: v, updatedAt: new Date() } }, { upsert: true }); },
    };
  }
  const dir = new URL('./data/', import.meta.url);
  const file = new URL('./data/settings.json', import.meta.url);
  console.log('Settings: data/settings.json (set MONGODB_URI to keep them on Heroku)');
  return {
    async load() { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; },
    async save(s, v) { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify({ settings: s, version: v })); },
  };
})();

try {
  const d = await store.load();
  if (d) { settings = d.settings || {}; version = d.version || 0; }
} catch (e) { console.error('Could not load settings:', e.message); }

// ------------------------------------------------------------------ page with the settings baked in
let page = null;
function buildPage() {
  const data = JSON.stringify({ settings, v: version }).replace(/</g, '\\u003c');
  const out = Buffer.from(html.replace('<head>', `<head><script>window.__DME_SERVER=${data};</script>`), 'utf8');
  page = { raw: out, gz: gzipSync(out, { level: 9 }) };
}
buildPage();

const currentPin = () => String((settings.admin && settings.admin.pin) || DEFAULT_PIN);

// ------------------------------------------------------------------ http
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Settings too large (fonts / logo files are too big).'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Bad JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}

async function api(req, res, path) {
  if (path === '/api/config/version' && req.method === 'GET') return send(res, 200, { v: version });
  if (path === '/api/config' && req.method === 'GET') return send(res, 200, { settings, v: version });
  if (path === '/api/config' && (req.method === 'PUT' || req.method === 'DELETE')) {
    let body;
    try { body = await readJson(req); } catch (e) { return send(res, e.code || 400, { error: e.message }); }
    if (String(body.pin || '') !== currentPin()) return send(res, 403, { error: 'Wrong PIN' });
    const next = req.method === 'DELETE' ? {} : body.settings;
    if (!next || typeof next !== 'object' || Array.isArray(next)) return send(res, 400, { error: 'Missing settings' });
    const v = Date.now();
    try { await store.save(next, v); } catch (e) { console.error('Save failed:', e.message); return send(res, 500, { error: 'Could not store the settings' }); }
    settings = next;
    version = v;
    buildPage();
    return send(res, 200, { ok: true, v });
  }
  return send(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/health') return send(res, 200, 'ok', 'text/plain');
  if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (path.startsWith('/api/')) { api(req, res, path).catch((e) => send(res, 500, { error: e.message })); return; }
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache', // always pick up new settings / a new deploy
    'X-Content-Type-Options': 'nosniff',
    ...(zip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : zip ? page.gz : page.raw);
}).listen(PORT, () => console.log(`DME Phenotype Decoder on port ${PORT}`));
