/* Repbound service worker — generated at build time from src/sw.template.js.
 * Caches only the static app shell. Never touches IndexedDB (user data) and never fetches third-party URLs. */
const CACHE = 'repbound-0.3.0-alpha.2-0b9f2439fb0c';
const PRECACHE = ["./","./index.html","./assets/app-KSN4ZW6W.js","./assets/app-BMLS3HJL.css","./manifest.webmanifest","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./icons/icon.svg"];

self.addEventListener('install', (event) => {
  // Install completes only after every shell file is cached, so "offline ready" is real.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('repbound-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// New versions wait until the user taps "Update now" (never mid-workout).
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Cache first for instant, offline-safe launches; the cached shell belongs to the installed version.
    event.respondWith(caches.match('./index.html').then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(
    caches.match(req).then(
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
