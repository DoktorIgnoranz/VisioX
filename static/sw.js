/* VisioX 5.0 Service Worker: App-Shell offline verfügbar, API-Daten network-first mit Fallback auf den letzten Stand */
const SHELL_CACHE = "visiox-shell-v6";
const API_CACHE = "visiox-api-v1";
const SHELL = ["/", "/index.html", "/app.js", "/features.js", "/ui.js", "/i18n.js", "/style.css", "/ui.css", "/icon.svg", "/icon-192.png", "/manifest.webmanifest"];
const NO_CACHE = ["/api/auth", "/api/admin", "/api/export", "/api/tokens", "/api/legal", "/api/weapon-docs", "/metrics", "/api/calendar", "/api/account/export"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL_CACHE, API_CACHE].includes(k)).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/auth")) return;
  if (u.pathname.startsWith("/api/")) {
    if (NO_CACHE.some(p => u.pathname.startsWith(p))) return;
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(API_CACHE).then(c => c.put(req, copy)); }
      return r;
    }).catch(() => caches.open(API_CACHE).then(c => c.match(req)).then(r => r || Response.error())));
    return;
  }
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(SHELL_CACHE).then(c => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req).then(r => r || caches.match("/index.html"))));
});
