/* Repbound service worker — generated at build time from src/sw.template.js.
 * Caches only the static app shell. Never touches IndexedDB (user data) and never fetches third-party URLs. */
const CACHE = 'repbound-0.3.0-alpha.3-5fe1065e4700';
const PRECACHE = ["./","./index.html","./assets/app-GQL7URF6.js","./assets/app-MPFER6JI.css","./manifest.webmanifest","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./icons/icon.svg"];

self.addEventListener('install', (event) => {
  // Install completes only after every shell file is cached, so "offline ready" is real.
  // cache: 'reload' skips the HTTP cache: GitHub Pages lets browsers keep files for 10 minutes, and a stale
  // index.html from the previous release would point at JS files that no longer exist.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('repbound-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// New versions wait until the user applies them (never mid-workout; the app enforces that).
// Messages: SKIP_WAITING (string or {type}), GET_VERSION and CHECK_SERVER (answered on the transferred port).
self.addEventListener('message', (event) => {
  const data = event.data;
  const type = typeof data === 'string' ? data : data && data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  const port = event.ports && event.ports[0];
  if (!port) return;
  if (type === 'GET_VERSION') {
    port.postMessage({ cache: CACHE });
  } else if (type === 'CHECK_SERVER') {
    // Same-origin, no-store: the latest published version, without going through any cache.
    fetch('./version.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then(
        (v) => port.postMessage({ ok: true, version: String(v.version), build: String(v.build) }),
        (e) => port.postMessage({ ok: false, error: String((e && e.message) || e) }),
      );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // always from the network

  if (req.mode === 'navigate') {
    // Cache first for instant, offline-safe launches. Read this worker's own cache so a newer version that is
    // installed but not yet applied can't mix with the running one.
    event.respondWith(
      caches
        .open(CACHE)
        .then((c) => c.match('./index.html'))
        .then((hit) => hit || fetch(req)),
    );
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(req))
      .then((hit) => hit || caches.match(req))
      .then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && url.pathname.includes('/assets/')) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
  );
});
