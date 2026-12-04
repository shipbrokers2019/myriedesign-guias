// Service worker: hace la app instalable y funcional sin conexión.
// Estrategia "red primero" para archivos propios y "caché primero" para librerías OCR en CDN.
const CACHE = 'myriedesign-v19';
const ARCHIVOS_LOCALES = [
  './',
  './index.html',
  './styles.css?v=2.16',
  './firebase-sync.js?v=2.16',
  './app.js?v=2.16',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

const HOSTS_CDN_PERMITIDOS = new Set([
  'cdn.jsdelivr.net',
  'tessdata.projectnaptha.com'
]);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS_LOCALES)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Archivos locales: red primero (sin caché HTTP obsoleta) con respaldo en caché
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then((resp) => {
          if (resp && resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copia));
          }
          return resp;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Librerías OCR / HEIC en CDN: caché primero para abrir rápido y funcionar offline
  if (HOSTS_CDN_PERMITIDOS.has(url.hostname)) {
    e.respondWith(
      caches.match(e.request).then((enCache) => {
        if (enCache) return enCache;
        return fetch(e.request).then((resp) => {
          if (resp && resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copia));
          }
          return resp;
        });
      })
    );
  }
});
