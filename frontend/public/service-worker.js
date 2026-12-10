const TILE_CACHE_NAME = 'veritech-cartodb-dark-tiles-v1';
const TILE_CACHE_PREFIX = 'veritech-cartodb-dark-tiles-';
const MAX_CACHED_TILES = 300;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith(TILE_CACHE_PREFIX) && name !== TILE_CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

function isCartoDarkMatterTile(request) {
  const url = new URL(request.url);
  return request.method === 'GET'
    && (url.hostname === 'basemaps.cartocdn.com' || url.hostname.endsWith('.basemaps.cartocdn.com'))
    && url.pathname.includes('/dark_all/');
}

async function trimTileCache(cache) {
  const requests = await cache.keys();
  const excess = requests.length - MAX_CACHED_TILES;
  if (excess > 0) {
    await Promise.all(requests.slice(0, excess).map((request) => cache.delete(request)));
  }
}

self.addEventListener('fetch', (event) => {
  if (!isCartoDarkMatterTile(event.request)) return;

  event.respondWith((async () => {
    const cache = await caches.open(TILE_CACHE_NAME);
    const cachedResponse = await cache.match(event.request);
    if (cachedResponse) return cachedResponse;

    const response = await fetch(event.request);
    if (response.ok || response.type === 'opaque') {
      await cache.put(event.request, response.clone());
      await trimTileCache(cache);
    }
    return response;
  })());
});
