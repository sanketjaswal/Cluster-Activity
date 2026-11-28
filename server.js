// Tiny zero-dependency web server for Heroku: serves the single-file build (dist/index.html),
// gzip-compressed when the browser accepts it. Every path returns the app (e.g. /?admin).
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const PORT = process.env.PORT || 3000;
const html = readFileSync(new URL('./dist/index.html', import.meta.url));
const gz = gzipSync(html, { level: 9 });

http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache', // always pick up a new deploy
    'X-Content-Type-Options': 'nosniff',
    ...(zip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : zip ? gz : html);
}).listen(PORT, () => console.log(`DME Phenotype Decoder on port ${PORT}`));
