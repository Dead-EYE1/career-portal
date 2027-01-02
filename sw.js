// MockOla Offline Service Worker (Zero-Warning Web App Install + Offline Shell)
const CACHE_NAME = 'mockola-shell-v6';
const RUNTIME_CACHE = 'mockola-runtime-v1';

const APP_SHELL_URLS = [
  '/mockola',
  '/app',
  '/mock-test/mocktest.css?v=107',
  '/mock-test/theme-light.css?v=101',
  '/mock-test/mocktest.js?v=121',
  '/mock-test/offline-store.js',
  '/mock-test/native-bridge.js',
  '/logo.svg?v=95',
  '/favicon.ico',
  '/mockola.webmanifest',
  '/assets/favicon-48x48.png',
  '/assets/favicon-96x96.png',
  '/assets/favicon-144x144.png',
  '/assets/favicon-192x192.png',
  '/assets/apple-touch-icon.png',
  '/assets/logo-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        APP_SHELL_URLS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE)
        .map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

function isDynamicApiRequest(url) {
  return (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com') ||
    url.hostname.includes('google-analytics.com') ||
    url.pathname === '/data/app-version.json' ||
    url.pathname.startsWith('/download/')
  );
}

function isCacheableThirdParty(url) {
  return (
    url.hostname === 'www.gstatic.com' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'cdn.jsdelivr.net'
  );
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (isDynamicApiRequest(url)) return;

  // Navigation requests for /mockola or /app -> Network first, fall back to cached shell
  if (event.request.mode === 'navigate') {
    const cleanPath = url.pathname;
    if (cleanPath === '/mockola' || cleanPath === '/mockola/' || cleanPath === '/app' || cleanPath === '/app/') {
      const fallbackKey = cleanPath.startsWith('/app') ? '/app' : '/mockola';
      event.respondWith(
        fetch(event.request)
          .then((resp) => {
            if (resp && resp.ok) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((c) => c.put(fallbackKey, copy));
            }
            return resp;
          })
          .catch(() => caches.match(fallbackKey).then((r) => r || caches.match('/mockola')))
      );
    }
    return;
  }

  // Same-origin static assets & cacheable third-party SDK/font/MathJax assets -> Stale-While-Revalidate
  if (url.origin === self.location.origin || isCacheableThirdParty(url)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request).then((resp) => {
          if (resp && (resp.ok || resp.type === 'opaque')) {
            const targetCache = url.origin === self.location.origin ? CACHE_NAME : RUNTIME_CACHE;
            const copy = resp.clone();
            caches.open(targetCache).then((c) => c.put(event.request, copy));
          }
          return resp;
        }).catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
