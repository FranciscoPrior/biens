// Garde l'appli disponible sans connexion. Toujours la version en ligne d'abord, la copie sinon.
// Ne met jamais en cache les données (elles restent chiffrées dans le stockage de l'appli).
const CACHE = "biens-v91";
const FICHIERS = ["./", "index.html", "app.js", "calcul.js", "ui.js", "crypto.js", "stockage.js", "courriers.js", "bureau.js", "comptable.js", "charges.js", "societe.js", "bilan.js", "manifest.webmanifest", "icone.svg", "icone-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API GitHub : jamais en cache
  e.respondWith(fetch(e.request).then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
