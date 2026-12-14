const cacheName = "robo-minik-shell-accounts1";
const assets = new Set([
  "/", "/app.js?v=accounts1", "/style.css?v=accounts1", "/robot.png", "/arkaplan.png",
  "/manifest.webmanifest", "/robo-180.png", "/robo-192.png", "/robo-512.png",
]);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets])));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(name => name.startsWith("robo-minik-shell-") && name !== cacheName)
      .map(name => caches.delete(name))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  const asset = url.pathname + url.search;
  if (request.method !== "GET" || url.origin !== self.location.origin || !assets.has(asset)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        await cache.put(asset, response.clone()).catch(() => {});
      }
      if (response.status < 500) return response;
      return await cache.match(asset) || response;
    } catch {
      return await cache.match(asset) || Response.error();
    }
  })());
});

