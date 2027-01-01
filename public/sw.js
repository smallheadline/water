// The directory data lives separately in fs-water-directory-v2 (see lib/offline.ts).
// npm run build fingerprints the worker and all public shell inputs.
const shell = "fs-water-shell-6fe917aa4681ea87";
const files = [
  "/offline.html",
  "/offline.css",
  "/offline.js",
  "/manifest.webmanifest",
  "/icons/water-192.png",
  "/icons/water-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
  "/icons/apple-180.png",
  "/icons/apple-167.png",
  "/icons/apple-152.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell);
      await cache.addAll(
        files.map(
          (path) =>
            new Request(path, {
              credentials: "omit",
              redirect: "error",
              cache: "reload",
              referrerPolicy: "no-referrer",
            }),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        // The legacy snapshot has no safety flags. Never share it with v2.
        if (
          key === "fs-water-directory-v1" ||
          (key.startsWith("fs-water-shell-") && key !== shell)
        )
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function asset(path) {
  const cached = await (await caches.open(shell)).match(path);
  return (
    cached ||
    fetch(path, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    })
  );
}

async function home(request) {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
  } catch {
    // A disconnected launch can still read the last successful public snapshot.
  }
  return asset("/offline.html");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    request.headers.has("authorization") ||
    request.headers.has("rsc") ||
    request.headers.has("range")
  )
    return;
  // Never save a navigation, Next.js payload, authenticated resource or tile.
  if (
    request.mode === "navigate" &&
    ["/", "/directory", "/es", "/es/directory"].includes(url.pathname)
  ) {
    event.respondWith(home(request));
  } else if (files.includes(url.pathname)) {
    event.respondWith(asset(url.pathname));
  }
});
