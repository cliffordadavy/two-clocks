// Two Clocks offline support: keep a copy of the app so it opens without internet.
const CACHE = 'two-clocks-v7';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // The workflow and AI connector links always go to the server.
  if (url.pathname.startsWith('/api/')) return;
  // Pages: try the network first so updates show up, fall back to the saved copy of that page.
  if (req.mode === 'navigate') {
    const key = url.pathname === '/index.html' ? '/' : url.pathname;
    event.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return res; })
        .catch(() => caches.match(key).then((hit) => hit || caches.match('/'))),
    );
    return;
  }
  // Files (scripts, styles, fonts, icons): use the saved copy, refresh it in the background.
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      });
      return hit || net;
    }),
  );
});
