// The local page: the latest report, with every finding and its fix.
// Listens on 127.0.0.1 only.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { REPO, home, list, CANNOT_SEE } from './report.mjs';

export const PORT = 4764;
const NAME = 'launch-check';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

export function createServer() {
  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname === '/api/ping') return send(res, 200, { name: NAME, repo: REPO, home: home() });
      if (url.pathname === '/api/report') {
        const all = list();
        const pick = all.find((r) => r.file === url.searchParams.get('file')) || all[0];
        return send(res, 200, { report: pick ? pick.report : null, file: pick ? pick.file : null, cannotSee: CANNOT_SEE, earlier: all.map((r) => ({ file: r.file, name: r.report.name || r.report.host, checkedAt: r.report.checkedAt, line: r.report.summary.line, pass: r.report.summary.pass })) });
      }
      const files = { '/': 'index.html', '/ink.css': 'ink.css' };
      if (files[url.pathname]) return send(res, 200, fs.readFileSync(path.join(REPO, 'web', files[url.pathname])), TYPES[path.extname(files[url.pathname])]);
      if (url.pathname === '/assets/gatori-enso.png') return send(res, 200, fs.readFileSync(path.join(REPO, 'assets', 'gatori-enso.png')), TYPES['.png']);
      return send(res, 404, { error: 'Not found.' });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });
}

export function listen(port = PORT) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

// 'same' (this folder's server), 'other' (anything else, including another copy), or false.
export async function running(port = PORT) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    const j = r.ok ? await r.json().catch(() => ({})) : {};
    return j.name === NAME && j.repo === REPO && j.home === home() ? 'same' : 'other';
  } catch {
    return false;
  }
}
