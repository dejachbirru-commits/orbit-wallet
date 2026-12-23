const CACHE_NAME = 'orbit-shell-v7';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './orbit-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch((error) => console.warn('ORBIT shell precache failed:', error))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith('orbit-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Hashed Vite assets are immutable: serve cached copies immediately on repeat visits.
  if (url.pathname.includes('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
      return response;
    })());
    return;
  }

  // Keep navigations fresh, with the last known app shell as an offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(new URL('./index.html', self.registration.scope), response.clone());
        return response;
      } catch {
        return (await cache.match(request)) || (await cache.match(new URL('./index.html', self.registration.scope)));
      }
    })());
    return;
  }

  // For other same-origin resources, return cache immediately and refresh in the background.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const refresh = fetch(request).then((response) => {
      if (response.ok && response.type !== 'opaque') cache.put(request, response.clone());
      return response;
    }).catch(() => cached);
    return cached || await refresh;
  })());
});
