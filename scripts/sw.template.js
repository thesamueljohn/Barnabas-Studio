/* Barnabas Studio service worker. GENERATED into public/sw.js by scripts/build-sw.mjs at build time.
 *
 * Goal: after one online visit the whole editor opens and works with no network.
 *  - The build's static files (/_next/static: scripts, styles, self-hosted fonts) are precached in one cache named
 *    after the build, so cached pages and their scripts always belong together. A new build installs a new cache and
 *    the old one is deleted on activation, so stale code can't linger.
 *  - Pages are network-first (you always get the latest when online) with the cached shell as the fallback.
 *    /design/<id> and /bulk/<id> fall back to one generic shell; the app reads the real id from the URL.
 *  - Projects, uploads, templates and the Brand Kit live in IndexedDB, and the background-removal model in its own
 *    Cache API store (see src/lib/bgremoval), so none of that needs this worker.
 * It never touches non-GET requests, other origins, /models or /vendor, and it does not exist in development.
 */
const VERSION = "__BUILD_ID__";
const CACHE_PREFIX = "barnabas-shell-";
const CACHE = CACHE_PREFIX + VERSION;
const STATIC_ASSETS = __STATIC_ASSETS__;
const SHELL_PAGES = ["/", "/templates", "/brand", "/bulk", "/settings/appearance", "/settings/fonts", "/settings/storage", "/settings/app", "/publish", "/design/_shell", "/bulk/_shell"];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Static files are all-or-nothing: a half-cached build would break offline in confusing ways.
      await cache.addAll(STATIC_ASSETS.map((url) => new Request(url, { cache: "reload" })));
      const pages = await Promise.allSettled(
        SHELL_PAGES.map(async (url) => {
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (!response.ok) throw new Error(url + " returned " + response.status);
          await cache.put(url, response);
        }),
      );
      if (pages[0].status === "rejected") throw new Error("The home page could not be cached.");
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

/** Which cached page stands in for this path when the network isn't available. */
function fallbackFor(pathname) {
  if (pathname.startsWith("/design/")) return "/design/_shell";
  if (pathname.startsWith("/bulk/")) return "/bulk/_shell";
  return "/";
}

const isShellPage = (pathname) => SHELL_PAGES.includes(pathname);

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function handleNavigation(request, url) {
  const cache = await caches.open(CACHE);
  try {
    const response = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS);
    // Keep the shell pages fresh; per-project URLs all use the same shell, so they aren't stored one by one.
    if (response.ok && isShellPage(url.pathname)) cache.put(url.pathname, response.clone());
    return response;
  } catch {
    const cached = (await cache.match(url.pathname)) || (await cache.match(fallbackFor(url.pathname))) || (await cache.match("/"));
    if (cached) return cached;
    return new Response("<!doctype html><title>Offline</title><p>Barnabas Studio isn't available offline yet. Open it once while online.</p>", {
      status: 503,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
}

async function handleStatic(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The app manages these itself (hash-checked, in their own cache).
  if (url.pathname.startsWith("/models/") || url.pathname.startsWith("/vendor/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStatic(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request, url));
  }
  // Everything else (RSC payloads, API-like requests) goes straight to the network; when that fails the Next.js
  // router falls back to a full page navigation, which the branch above then serves from the cache.
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
