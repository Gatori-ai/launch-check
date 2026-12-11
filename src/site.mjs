// Serves one folder of plain files as a site, on 127.0.0.1 only. The demo and the tests use it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf' };

export function serveFolder(dir, port = 0) {
  const root = path.resolve(dir);
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(req.method);
    const send = (status, file, body) => {
      res.writeHead(status, { 'content-type': file ? TYPES[path.extname(file)] || 'application/octet-stream' : 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : file ? fs.readFileSync(file) : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, null, 'This demo site only answers GET and HEAD.');
    let name;
    try { name = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { return send(400, null, 'Bad address.'); }
    const isFile = (f) => f.startsWith(root + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile();
    const file = [name, `${name}.html`, path.join(name, 'index.html')].map((n) => path.join(root, n)).find(isFile);
    if (file) return send(200, file);
    const missing = path.join(root, '404.html');
    return fs.existsSync(missing) ? send(404, missing) : send(404, null, 'Not found');
  });
  server.seen = seen;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
