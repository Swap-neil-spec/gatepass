const VERSION = "3";
const CACHE = `gatepass-approver-${VERSION}`;
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./favicon.svg", "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => {
      if (!self.registration.active) return self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key.startsWith("gatepass-approver-")).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  const scope = new URL(self.registration.scope);
  if (!underScope(url, scope)) return;
  event.respondWith(networkThenCache(request, url));
});

function underScope(url, scope) {
  if (url.protocol !== scope.protocol || url.hostname !== scope.hostname || url.port !== scope.port) return false;
  const dir = scope.pathname.endsWith("/") ? scope.pathname : `${scope.pathname}/`;
  return url.pathname === scope.pathname || url.pathname.startsWith(dir);
}

async function networkThenCache(request, url) {
  const cache = await caches.open(CACHE);
  const hashed = url.pathname.startsWith(new URL("./assets/", self.registration.scope).pathname);
  if (hashed) {
    const cached = await cache.match(request);
    if (cached) return cached;
  }
  try {
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    if (request.mode === "navigate") {
      const shell = (await cache.match("./index.html")) || (await cache.match("./"));
      if (shell) return shell;
    }
    return new Response("Offline", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}
