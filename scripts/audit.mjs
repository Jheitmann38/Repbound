// Privacy/source audit (Q22). Fails if the build or source could send data off-device,
// load remote resources, embed secrets, or ship personal fixture data.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { externalResources } from './privacy-scan.mjs';

// fileURLToPath, not URL.pathname: on Windows .pathname gives "/C:/..." (QA 2026-12-21).
const root = fileURLToPath(new URL('..', import.meta.url));
const problems = [];

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    if (['node_modules', '.git', 'test-results'].includes(f)) continue;
    const p = join(dir, f);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

// 1. Built app: no external URLs actually used as resources, no network APIs pointed elsewhere.
const dist = walk(join(root, 'dist'));
for (const f of dist.filter((f) => /\.(html|js|css|webmanifest|json)$/.test(f))) {
  const text = readFileSync(f, 'utf8');
  const rel = relative(root, f);
  if (/<script[^>]+src=["']https?:/i.test(text) || /<link[^>]+href=["']https?:/i.test(text)) problems.push(`${rel}: external script/style`);
  if (/@import\s+url\(["']?https?:/i.test(text) || /url\(["']?https?:\/\//i.test(text)) problems.push(`${rel}: external CSS resource`);
  for (const x of externalResources(text)) problems.push(`${rel}: external image, frame or media (${x})`);
  if (/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\s*\(\s*["'`]https?:/i.test(text)) problems.push(`${rel}: network call to absolute URL`);
  for (const tracker of ['google-analytics', 'googletagmanager', 'segment.io', 'sentry.io', 'mixpanel', 'hotjar', 'plausible.io', 'amplitude']) {
    if (text.includes(tracker)) problems.push(`${rel}: references ${tracker}`);
  }
}
const html = readFileSync(join(root, 'dist/index.html'), 'utf8');
if (!/connect-src 'self'/.test(html)) problems.push('index.html: CSP missing connect-src self');

// 2. Source: no network calls at all in app code.
for (const f of walk(join(root, 'src'))) {
  const text = readFileSync(f, 'utf8');
  const rel = relative(root, f);
  if (/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|EventSource)\s*\(/.test(text) && !rel.endsWith('sw.template.js')) problems.push(`${rel}: network API used in app code`);
}

for (const f of [...walk(join(root, 'src')), ...walk(join(root, 'public'))].filter((f) => /\.(ts|tsx|js|css|html|svg|webmanifest)$/.test(f))) {
  for (const x of externalResources(readFileSync(f, 'utf8'))) problems.push(`${relative(root, f)}: external image, frame or media (${x})`);
}

// 3. Whole repo: secrets and private data.
const secretRe = [/AKIA[0-9A-Z]{16}/, /ghp_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{30,}/, /sk-[A-Za-z0-9]{32,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /xox[baprs]-[A-Za-z0-9-]{10,}/];
for (const f of walk(root).filter((f) => !f.includes(`${sep}dist${sep}`) && /\.(ts|tsx|js|mjs|json|md|html|css|webmanifest|yml|yaml|txt)$/.test(f))) {
  const text = readFileSync(f, 'utf8');
  const rel = relative(root, f);
  for (const re of secretRe) if (re.test(text)) problems.push(`${rel}: looks like a secret (${re})`);
  if (/repbound-backup/.test(rel) && rel.endsWith('.json')) problems.push(`${rel}: backup file committed`);
}

if (problems.length) {
  console.error('Privacy audit FAILED:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`Privacy audit passed (${dist.length} built files, CSP connect-src 'self', no trackers, no secrets).`);
