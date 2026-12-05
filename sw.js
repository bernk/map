/* Waymark service worker. Generated into the build by build/serviceWorker.ts; not used in development. */
const VERSION = '5ea0dbe64bb5';
const PRECACHE = ["./assets/geojson.worker-q_jaxskT.js","./assets/index-C06W82tC.js","./assets/index-CllsmWpi.css","./assets/maplibre-gl-worker-BIfDCW5g.mjs","./favicon.svg","./index.html"];
const CACHE = `waymark-app-${VERSION}`;
const INDEX = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Bypass the HTTP cache, so a stale index.html can't reference assets from another version.
      await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
      // The very first install has nothing to replace: take over straight away, so the app works
      // offline after one visit. Later versions wait until the app asks (see appUpdate.ts).
      if (!self.registration.active) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('waymark-app-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'VERSION') event.ports[0]?.postMessage(VERSION);
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Map tiles and other services aren't ours to cache here (offline maps are a separate feature).
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // The app is one page: always answer with this version's index.html.
    event.respondWith(fromCache(INDEX).then((hit) => hit ?? fetch(request)));
    return;
  }
  event.respondWith(fromCache(request).then((hit) => hit ?? fetch(request)));
});

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  // ignoreVary: precache requests and page requests differ in headers (e.g. Origin) that servers list in Vary.
  return cache.match(request, { ignoreSearch: true, ignoreVary: true });
}
