// Offline support: precaches ONLY the app's own static files.
// It never caches or requests anything derived from user input.
const VERSION = "kn-v2";
const ASSETS = [
  "./", "index.html", "eval.html", "manifest.webmanifest", "icons/icon.svg", "css/style.css",
  "js/app.js", "js/engine.js", "js/model.js", "js/i18n.js", "js/metrics.js", "js/eval.js",
  "data/rules.json", "data/directory.json", "data/model.json",
  "data/test-messages.csv", "data/heldout-messages.csv",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // never touch other origins
  // Network-first for the app's own files (always fresh when online),
  // falling back to the precached copy when offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && ASSETS.some((a) => url.pathname.endsWith(a.replace("./", "/")))) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
