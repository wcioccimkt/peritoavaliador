// Service worker seguro: cache só de assets estáticos.
// Navegação: network-first (fallback p/ cache offline).
// Nunca cacheia POST, formulário ou /api/.
const CACHE = 'wluizimoveis-pwa-v1';
const PRECACHE = ["/", "/manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // POST/formulário: nunca interceptar
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // terceiros: direto
  if (url.pathname.startsWith('/api/')) return; // API: nunca cachear

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/')))
    );
    return;
  }

  const isStatic = ['style', 'script', 'image', 'font', 'manifest'].includes(req.destination)
    || /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?|webmanifest)$/.test(url.pathname);
  if (!isStatic) return;

  // stale-while-revalidate só para estáticos
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});
