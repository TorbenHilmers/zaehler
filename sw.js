/* Haelt die App auch ohne Empfang startbereit. Zaehlerstaende laufen nie hierueber.
   Jede Version liegt vollstaendig in einem eigenen Speicher, alte und neue Dateien mischen sich nie.
   Die Kennung setzt werkzeuge/version.py aus dem Inhalt der Dateien. */
const CACHE = 'zaehler-1d20c68680';
const DATEIEN = ['./', 'style.css', 'logik.js', 'speicher.js', 'diagramm.js', 'ansichten.js', 'excel.js', 'app.js',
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
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), basis = new URL('./', self.location);
  if (e.request.method !== 'GET' || url.origin !== basis.origin || !url.pathname.startsWith(basis.pathname)) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/werkzeuge/')) return;
  const was = e.request.mode === 'navigate' ? './' : e.request;
  // Fehlt etwas im Speicher, kommt es aus dem Netz und wird fuer den naechsten Start ohne Empfang abgelegt
  e.respondWith(caches.open(CACHE).then((c) => c.match(was, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((n) => {
    if (n.ok && n.type === 'basic' && !n.redirected) e.waitUntil(c.put(was, n.clone()).catch(() => {}));
    return n;
  }))));
});
