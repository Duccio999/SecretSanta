export const dynamic = "force-static";

const release = process.env.VERCEL_GIT_COMMIT_SHA || "local";

export function GET() {
  return new Response(`
const PREFIX = "sottolalbero-offline-";
const CACHE = PREFIX + ${JSON.stringify(release)};
const OFFLINE_PAGE = "/offline.html";
const PUBLIC_FILES = [OFFLINE_PAGE, "/pwa/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PUBLIC_FILES.map((path) => new Request(new URL(path, self.location.origin), {
      credentials: "omit", redirect: "error", cache: "reload",
    })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("authorization")) return;

  if (request.mode === "navigate" && (url.pathname === "/" || url.pathname.startsWith("/accesso/invito/"))) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => {
      return await caches.match(OFFLINE_PAGE, { cacheName: CACHE })
        || new Response("Sottolalbero · Riconnettiti per continuare.", {
          status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
    }));
  } else if (!url.search && PUBLIC_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE })
      .then((file) => file || fetch(request)));
  }
});
`, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store, max-age=0, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
