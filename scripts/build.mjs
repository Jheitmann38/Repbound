// Static production build: esbuild bundles TS/React; this script writes hashed assets,
// index.html (strict CSP, no external resources), the manifest, icons and a versioned service worker.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadArt, renderModule } from './avatar-art.mjs';

// fileURLToPath, not URL.pathname: on Windows .pathname gives "/C:/...".
const root = fileURLToPath(new URL('..', import.meta.url));
// REPBOUND_OUT / REPBOUND_VERSION let the update tests build two different versions side by side.
// REPBOUND_TEST_TAG (tests only) makes a different build of the same version.
const out = process.env.REPBOUND_OUT || join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = process.env.REPBOUND_VERSION || pkg.version;

// Inline the avatar artwork (validated SVG layers → src/ui/avatarArt.generated.ts) before bundling.
writeFileSync(join(root, 'src/ui/avatarArt.generated.ts'), renderModule(loadArt()));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'assets'), { recursive: true });

const result = await build({
  entryPoints: [join(root, 'src/main.tsx')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: ['safari15', 'chrome100', 'firefox100'],
  jsx: 'automatic',
  outdir: join(out, 'assets'),
  entryNames: 'app-[hash]',
  assetNames: '[name]-[hash]',
  metafile: true,
  legalComments: 'none',
  define: { __APP_VERSION__: JSON.stringify(version), 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
});

const files = Object.keys(result.metafile.outputs).map((p) => p.replace(/\\/g, '/')).map((p) => p.slice(p.lastIndexOf('assets/')));
const js = files.find((f) => f.endsWith('.js'));
const css = files.find((f) => f.endsWith('.css'));
if (!js || !css) throw new Error('Missing build output');

cpSync(join(root, 'public'), out, { recursive: true });

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#111113">
<meta name="description" content="Repbound: strength-training log with RPG progression. Your data stays on your device.">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Repbound">
<title>Repbound</title>
<link rel="manifest" href="./manifest.webmanifest">
<link rel="icon" href="./icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">
<link rel="stylesheet" href="./${css}">
<script type="module" src="./${js}"></script>
</head>
<body>
<div id="root"></div>
<noscript>Repbound needs JavaScript to run.</noscript>
${process.env.REPBOUND_TEST_TAG ? `<!-- test build ${process.env.REPBOUND_TEST_TAG} -->\n` : ''}</body>
</html>
`;
writeFileSync(join(out, 'index.html'), html);

const precache = ['./', './index.html', `./${js}`, `./${css}`, './manifest.webmanifest', ...readdirSync(join(out, 'icons')).map((f) => `./icons/${f}`)];
const hash = createHash('sha256').update(precache.join('|') + html + version).digest('hex').slice(0, 12);
const sw = readFileSync(join(root, 'src/sw.template.js'), 'utf8')
  .replace('__CACHE_NAME__', `repbound-${version}-${hash}`)
  .replace('__PRECACHE__', JSON.stringify(precache));
writeFileSync(join(out, 'sw.js'), sw);
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(join(out, 'version.json'), JSON.stringify({ version, build: hash }) + '\n');

const size = (f) => readFileSync(join(out, f)).length;
console.log(`Built Repbound ${version} (${hash}) → dist/  js ${(size(js) / 1024).toFixed(0)} KB, css ${(size(css) / 1024).toFixed(0)} KB`);
