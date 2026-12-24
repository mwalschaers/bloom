// Offline cache for Considra. Bump VERSION whenever any file changes so phones pick up the update.
// The fonts are part of the app; extended-Latin font files are cached the first time a page needs them.
// The text reader for "Fill from the bag" (vendor/tesseract, about 7 MB) is fetched only when someone
// scans a label, and kept in a cache of its own that app updates leave alone: bump OCR_CACHE when it changes.
const VERSION = 'considra-1.25.0';
const OCR_CACHE = 'considra-ocr-7.0.0';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/ui.js', './js/store.js', './js/model.js', './js/lexicon.js', './js/chem.js', './js/charts.js',
  './js/analysis.js', './js/brew.js', './js/water.js', './js/beans.js', './js/taste.js', './js/insights.js', './js/settings.js', './js/examples.js', './js/catalog.js', './js/glyphs.js', './js/research.js', './js/emblem.js', './js/radar.js', './js/share.js', './js/backup.js', './js/link.js', './js/qr.js', './js/tap.js', './js/bagtext.js', './js/bagimage.js', './js/bagscan.js', './js/roast.js', './js/i18n.js', './js/trail.js', './js/year.js', './js/lang/fr.js', './js/lang/nl.js',
  './fonts/barlow-latin-400-normal.woff2', './fonts/barlow-latin-500-normal.woff2', './fonts/barlow-latin-600-normal.woff2',
  './fonts/barlow-condensed-latin-500-normal.woff2', './fonts/barlow-condensed-latin-600-normal.woff2',
];

const ROOT = new URL('./', location).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Only the app's own page comes from the cache; any other address on the site
    // (such as /.well-known/assetlinks.json) goes to the network as it is.
    if (url.pathname !== ROOT && url.pathname !== ROOT + 'index.html') return;
    e.respondWith(caches.match('./index.html').then((r) => r || fetch(req)));
    return;
  }
  if (url.pathname.startsWith(ROOT + 'vendor/tesseract/')) {
    e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});
