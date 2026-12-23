// Service worker : met l'application en cache pour un fonctionnement hors connexion.
// Changer CACHE à chaque mise à jour publiée pour que le téléphone récupère la nouvelle version.

importScripts('./sw-photos.js');

const CACHE = 'workout-app-v1.4.3';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './sw-photos.js',
  './css/app.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/data/backup.js',
  './js/data/db.js',
  './js/data/repo.js',
  './js/domain/deload.js',
  './js/domain/duration.js',
  './js/domain/loads.js',
  './js/domain/progression.js',
  './js/domain/readiness.js',
  './js/domain/review.js',
  './js/domain/volume.js',
  './js/domain/warmup.js',
  './js/seed/exercises.js',
  './js/seed/photos.js',
  './js/seed/program.js',
  './js/seed/stretches.js',
  './js/ui/components.js',
  './js/ui/dom.js',
  './js/ui/timer.js',
  './js/ui/screens/home.js',
  './js/ui/screens/library.js',
  './js/ui/screens/program.js',
  './js/ui/screens/progress.js',
  './js/ui/screens/review.js',
  './js/ui/screens/session.js',
  './js/ui/screens/settings.js',
  './js/ui/screens/stretch.js',
];

// Chaque fichier est téléchargé en contournant le cache HTTP du navigateur : sans cela,
// une nouvelle version pouvait être mise en cache avec d'anciens fichiers.
async function fillCache() {
  const cache = await caches.open(CACHE);
  const urls = [...ASSETS, ...(self.PHOTO_ASSETS ?? [])];
  await Promise.all(
    urls.map(async (url) => {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error(`${url} : ${res.status}`);
      await cache.put(url, res);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(fillCache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache d'abord : l'application démarre sans réseau.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => caches.match('./index.html')),
    ),
  );
});
