/* Service worker: rende l'app utilizzabile completamente offline. */
const CACHE = 'omoda7-v3';

// Il motore OCR (circa 9 MB) NON sta qui: viene scaricato solo alla prima
// lettura di una foto e da quel momento resta in cache come tutto il resto.
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './pdf.js',
  './ocr.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  // Rete-prima per il documento (così un aggiornamento arriva subito),
  // cache-prima per tutto il resto.
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // stale-while-revalidate: risposta immediata dalla cache, aggiornamento in
  // sottofondo. Così un CSS/JS modificato entra al lancio successivo.
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const net = fetch(e.request).then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
