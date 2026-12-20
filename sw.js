// Offline support: precaches ONLY the app's own static files.
// It never caches or requests anything derived from user input.
const VERSION = "kn-v13";
const ASSETS = [
  "./", "index.html", "eval.html", "manifest.json", "icons/icon.svg", "css/style.css",
  "practice.html", "partner.html", "css/partner.css",
  "js/app.js", "js/engine.js", "js/intent.js", "js/model.js", "js/i18n.js", "js/metrics.js", "js/eval.js",
  "js/practice.js", "js/partner.js", "js/sdk.js", "js/cost.js", "js/numwords.js",
  "data/rules.json", "data/directory.json", "data/model.json",
  "data/test-messages.csv", "data/heldout-messages.csv", "data/context-pairs.csv", "data/context-pairs-blind.csv", "data/language-triplets.csv", "data/blind-2.csv", "data/fresh-3.csv", "data/blind-4.csv", "data/blind-5.csv",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Android "Share → KarzNazar": the shared text arrives as a POST to ./share-target.
// It is held in this worker's memory only (never cached, never stored, never
// sent anywhere), handed to the page once, then forgotten.
let pendingShare = null;
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "POST" || url.origin !== self.location.origin || !url.pathname.endsWith("/share-target")) return;
  e.respondWith((async () => {
    try {
      const form = await e.request.formData();
      const text = [form.get("title"), form.get("text"), form.get("url")]
        .filter((v) => typeof v === "string" && v.trim()).join("\n");
      pendingShare = text.slice(0, 4000);
    } catch { pendingShare = null; }
    return Response.redirect(new URL("index.html?shared=1", self.registration.scope).href, 303);
  })());
});
self.addEventListener("message", (e) => {
  if (e.data === "kn-take-share" && e.source) {
    e.source.postMessage({ type: "kn-share", text: pendingShare });
    pendingShare = null;
  }
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // never touch other origins
  // Network-first for the app's own files (always fresh when online),
  // falling back to the precached copy when offline.
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }) // revalidate, so HTML and JS never mix versions
      .then((res) => {
        if (res.ok && ASSETS.some((a) => url.pathname.endsWith(a.replace("./", "/")))) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(url.origin + url.pathname, copy)); // never key on query strings
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
