// Tiny static server that mimics GitHub Pages: serves dist/ under /Repbound/ (the repo base path).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// fileURLToPath/resolve so paths work on Windows too (QA 2026-12-21).
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE = '/Repbound/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

export function startServer(port = Number(process.env.PORT) || 4173, dir = DIST) {
  // The update tests swap the served build while a page is open (server.setRoot), like a new deploy.
  let root = resolve(dir);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/' || url.pathname === '/Repbound') {
      res.writeHead(302, { location: BASE });
      return res.end();
    }
    if (!url.pathname.startsWith(BASE)) {
      res.writeHead(404);
      return res.end('not found');
    }
    let rel = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    // Tests only (relay 051): delay a file, serve it from another build, or fail it. Never set outside tests.
    const rule = server.intercept?.(rel);
    if (rule?.delay) await new Promise((r) => setTimeout(r, rule.delay));
    if (rule?.status) {
      res.writeHead(rule.status);
      return res.end();
    }
    const fileRoot = rule?.from ? resolve(rule.from) : root;
    const file = resolve(fileRoot, rel);
    if (!file.startsWith(fileRoot + sep)) {
      res.writeHead(403);
      return res.end();
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  server.setRoot = (d) => {
    root = resolve(d);
  };
  /** Tests: (rel) => undefined | { delay?: ms, from?: buildDir, status?: httpStatus }. */
  server.intercept = undefined;
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const s = await startServer();
  console.log(`Serving dist at http://127.0.0.1:${s.address().port}${BASE}`);
}
