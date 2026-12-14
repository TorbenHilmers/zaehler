/* Haelt die App auch ohne Empfang startbereit. Zaehlerstaende laufen nie hierueber. */
const CACHE = 'zaehler-v1';
const DATEIEN = ['./', 'style.css', 'logik.js', 'speicher.js', 'diagramm.js', 'excel.js', 'app.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((k) => Promise.all(k.filter((n) => n.startsWith('zaehler-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Erst Netz (damit Verbesserungen ankommen), nach 3 Sekunden oder ohne Empfang aus dem Speicher
async function antwort(req) {
  const cache = await caches.open(CACHE);
  const schluessel = req.mode === 'navigate' ? './' : req;
  const netz = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })).then((r) => {
    if (r.ok) cache.put(schluessel, r.clone());
    return r;
  });
  netz.catch(() => {});
  const gespeichert = await cache.match(schluessel, { ignoreSearch: true });
  if (!gespeichert) return netz;
  const warte = new Promise((ok) => setTimeout(() => ok(gespeichert), 3000));
  return Promise.race([netz.then((r) => (r.ok ? r : gespeichert), () => gespeichert), warte]);
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const basis = new URL('./', self.location);
  if (e.request.method !== 'GET' || url.origin !== basis.origin || !url.pathname.startsWith(basis.pathname)) return;
  if (url.pathname.startsWith('/api/')) return;
  e.respondWith(antwort(e.request));
});
