// ALPELLO Mobil — çevrimdışı çalışma
// Uygulama dosyaları: önce ağ (güncel sürüm), olmazsa önbellek.
// Büyük OCR dosyaları (.wasm, .traineddata) OCR işçisi tarafından ayrı önbellekte tutulur.
'use strict';
const SURUM = 'alpello-kabuk-v0.7.0';
const KABUK = [
  './', './index.html', './app.css', './app.js', './archive.js', './parser.js', './store.js', './crypto.js', './ocr.js', './ocr-worker.js', './onisleme.js', './ocr-cekirdek.js',
  './xlsx.js', './export.js', './backup.js', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png',
  './icon-192.png', './icon-512.png', './tesseract-core-simd-lstm.js', './tesseract-core-lstm.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SURUM).then(c => c.addAll(KABUK)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x.startsWith('alpello-kabuk-') && x !== SURUM || x.startsWith('alpello-shell-')).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.(wasm|traineddata)$/.test(url.pathname)) return; // OCR işçisi kendi önbelleğini yönetir
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(SURUM).then(c => c.put(req, k))); }
    return r;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true })) ||
    (req.mode === 'navigate' ? await caches.match('./index.html') : new Response('Çevrimdışı', { status: 503 }))));
});
