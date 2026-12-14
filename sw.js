/* Glamdle offline cache. Bump the version whenever any file changes so installed copies pick up the update. */
var CACHE = "glamdle-v20";
var FILES = ["./", "index.html", "styles.css", "faces.js", "looks.js", "app.js", "account.js", "how-to-play.html", "about.html", "privacy.html", "manifest.webmanifest", "og-image.jpg",
  "faces/face1.webp", "faces/face2.webp", "faces/face3.webp", "faces/face4.webp",
  "faces/face5.webp", "faces/face6.webp", "faces/face7.webp", "faces/face8.webp",
  "fonts/cardo-regular.woff2", "fonts/cardo-italic.woff2", "fonts/dmsans.woff2",
  "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Pages: network first so a new version shows up, cache when offline. Everything else: cache first. */
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  /* Account and score calls must hit the network. A cached shell must not
     replay an old signed-in or signed-out response. */
  if (new URL(req.url).pathname.indexOf("/api/") === 0) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); return res;
    }).catch(function () { return caches.match(req).then(function (r) { return r || caches.match("index.html"); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (r) { return r || fetch(req); }));
});
