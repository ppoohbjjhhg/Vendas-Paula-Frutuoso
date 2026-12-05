const CACHE = 'frutuoso-static-v12';
const ASSETS = [
  '/',
  '/manifest.json',
  '/theme-bootstrap.js',
  '/icons/novalogoazul.png',
  '/images/frutuoso-login-background.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('frutuoso-') && key !== CACHE)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  const isPublicStaticAsset = ASSETS.includes(requestUrl.pathname)
    || requestUrl.pathname.startsWith('/assets/')
    || requestUrl.pathname.startsWith('/icons/')
    || requestUrl.pathname.startsWith('/images/');
  if (!isPublicStaticAsset) return;
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)));
      }
      return response;
    }).catch(() => caches.match(event.request).then((cached) => {
      if (cached) return cached;
      if (event.request.mode === 'navigate' || requestUrl.pathname === '/') return caches.match('/');
      return Response.error();
    }))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const candidate = event.notification.data?.url || '/#reminders';
      let url = '/#reminders';
      try {
        const parsed = new URL(candidate, self.location.origin);
        if (parsed.origin === self.location.origin && parsed.hash.startsWith('#/')) url = parsed.pathname + parsed.hash;
      } catch {}
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
