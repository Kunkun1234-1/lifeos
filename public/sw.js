// Only public, non-personal offline assets are cached. Never cache app pages,
// OAuth, API responses, notes, or user uploads.
const CACHE = "lifeos-public-offline-v1";
const OFFLINE = "/pwa/offline.html";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, "/pwa/icon-192.png"])));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("lifeos-public-offline-") && key !== CACHE)
      .map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === OFFLINE || url.pathname === "/pwa/icon-192.png") {
    event.respondWith(fetch(request).catch(() => caches.match(request).then((response) => response || Response.error())));
    return;
  }
  if (request.mode !== "navigate" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/oauth/")) return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE).then((response) => response || Response.error())));
});
