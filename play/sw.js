// Keeps the game available offline once it has been opened from an HTTPS host.
const CACHE = 'tessarch-1.3.1'; // tools/build.js stamps the version in
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./']).catch(() => {}))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./'))));
});
