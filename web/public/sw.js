// Shows a plain "you're offline" page when a page can't load. That page is the only thing stored here:
// balances, payments, sign-in and every other request always go straight to the network.
const CACHE = "offline-v1"; // change this name whenever offline.html changes
const PAGE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(PAGE, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))));
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(PAGE)) ?? Response.error()));
});
