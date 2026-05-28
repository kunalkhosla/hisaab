// Hisaab — minimal service worker.
// Strategy:
//   · static assets (brand/, _next/static/, icons/, manifest) → cache-first
//   · everything else → network-first, fall back to cache if offline
//   · navigation requests offline with no cached page → /offline.html
// Bump CACHE_VERSION to force-evict the old cache on the next visit.

const CACHE_VERSION = 'v2';
const STATIC_CACHE = `hisaab-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `hisaab-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/offline.html',
  '/brand/daadi-mark.svg',
  '/brand/wordmark.svg',
  '/brand/paper-texture.svg',
  '/brand/flourishes.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      try {
        await cache.addAll(PRECACHE_URLS);
      } catch {
        // Don't block install on a single missing asset
      }
      self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

const STATIC_PATTERN = /^\/(brand|icons|_next\/static|manifest\.webmanifest|favicon\.ico)/;

// ── Web Push ─────────────────────────────────────────────────
// Payload from server (lib/push.ts): { title, body, url, tag, icon }
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Hisaab', body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Hisaab', {
      body: payload.body || '',
      icon: payload.icon || '/brand/daadi-mark.svg',
      badge: '/brand/daadi-mark.svg',
      tag: payload.tag,            // collapses repeated notifications for same group
      renotify: !!payload.tag,
      data: { url: payload.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // If a hisaab tab is already open, focus and navigate it
      for (const client of allClients) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          if (client.url !== self.location.origin + targetUrl) {
            client.navigate(targetUrl);
          }
          return;
        }
      }
      // Otherwise open a new window
      await self.clients.openWindow(targetUrl);
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Static assets: cache-first
  if (STATIC_PATTERN.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        const cache = await caches.open(STATIC_CACHE);
        cache.put(req, fresh.clone()).catch(() => {});
        return fresh;
      })(),
    );
    return;
  }

  // Auth + Server Actions + API: pass-through, no caching
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/data') ||
    req.headers.get('next-action')
  ) {
    return;
  }

  // Navigations: network-first, fall back to cached page, then offline.html
  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          const cached = await caches.match(req);
          if (cached) return cached;
          const offline = await caches.match('/offline.html');
          return (
            offline ||
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        }
      })(),
    );
  }
});
