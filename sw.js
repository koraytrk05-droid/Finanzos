/* Finanzos – Offline-Betrieb.
   Speichert nur den Programmcode, niemals Finanzdaten.
   Wichtig bei jeder Änderung an einer Datei: VERSION hochzählen, sonst zeigt das iPhone weiter die alte Fassung. */

const VERSION = '3.0.0';
const CACHE = 'finanzos-' + VERSION;
/* Die Texterkennung für Screenshots (5 MB) wird erst beim ersten Bild geladen und übersteht Updates */
const OCR = 'texterkennung-7';
const FILES = ['./', 'index.html', 'boot.js', 'styles.css', 'app.js', 'util.js', 'data.js', 'db.js', 'store.js', 'engine.js', 'parser.js', 'assistant.js', 'charts.js', 'icons.js', 'views.js', 'forms.js', 'fx.js', 'hud.js', 'buy.js', 'coach.js', 'add.js', 'scan.js', 'ocr.js', 'remind.js', 'umzug.js', 'lock.js', 'lockui.js', 'options.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith('finanzos-') || k.startsWith('texterkennung-')) && k !== CACHE && k !== OCR).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'aktualisieren') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    if (/\/ocr\/[^/]+$/.test(url.pathname)) {
      const box = await caches.open(OCR), had = await box.match(e.request, { ignoreSearch: true }); if (had) return had;
      const res = await fetch(e.request); if (res.ok) await box.put(e.request, res.clone()); return res;
    }
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch (err) {
      if (e.request.mode === 'navigate') { const page = await cache.match('index.html'); if (page) return page; }
      throw err;
    }
  })());
});
