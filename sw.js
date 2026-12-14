// ALPELLO Mobil — çevrimdışı çalışma
// Her uygulama oturumu, etkin işçinin birlikte indirdiği sürümü kullanır.
// Büyük OCR dosyaları (.wasm, .traineddata) OCR işçisi tarafından ayrı önbellekte tutulur.
'use strict';
const SURUM = 'alpello-kabuk-v0.9.0';
const KABUK = [
  './', './index.html', './app.css', './app.js', './import.js', './vision.js', './archive.js', './parser.js', './store.js', './crypto.js', './ocr.js', './ocr-worker.js', './onisleme.js', './ocr-cekirdek.js',
  './xlsx.js', './export.js', './backup.js', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './favicon.ico',
  './tesseract-core-simd-lstm.js', './tesseract-core-lstm.js',
];
const KABUK_YOLLARI = new Set(KABUK.map(dosya => new URL(dosya, self.location.href).pathname));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SURUM).then(c => c.addAll(KABUK.map(dosya =>
    new Request(new URL(dosya, self.location.href), { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x !== SURUM &&
      (x.startsWith('alpello-kabuk-') || x.startsWith('alpello-shell-'))).map(x => caches.delete(x)))));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!KABUK_YOLLARI.has(url.pathname)) return; // OCR modellerini işçisi yönetir.
  e.respondWith(caches.open(SURUM).then(async c => {
    const cached = await c.match(req, { ignoreSearch: true });
    return cached || new Response('Uygulama dosyası önbellekte bulunamadı', { status: 503 });
  }));
});
