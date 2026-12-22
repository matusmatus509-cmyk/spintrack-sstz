// SpinTrack SSTZ PWA Service Worker
const CACHE_NAME = 'spintrack-sstz-v29';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/theme.js',
  '/fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  '/fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Account requests and mutations must never enter the shared static cache.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      event.request.headers.has('authorization')) return;

  // For API endpoints, prefer network first, no offline cache corruption
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({ error: 'Offline - nie ste pripojený k sieti' }), {
          headers: { 'Content-Type': 'application/json' },
          status: 503
        });
      })
    );
    return;
  }

  // For navigation requests (HTML), return cached index.html if offline
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match('/index.html') || caches.match('/');
      })
    );
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});

self.addEventListener('push', (event) => {
  let title = 'SpinTrack pripomienka';
  let options = { body: 'Máš naplánovanú aktivitu.', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: '/' } };
  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload.title) title = String(payload.title);
      if (payload.body) options.body = String(payload.body);
      if (payload.url) options.data = { url: String(payload.url) };
    } catch {
      const text = event.data.text();
      if (text) options.body = text;
    }
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});
