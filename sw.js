// Garde l'appli disponible sans connexion. Toujours la version en ligne d'abord, la copie sinon.
// Ne met jamais en cache les données (elles restent chiffrées dans le stockage de l'appli).
const CACHE = "biens-v177";
const FICHIERS = ["./", "index.html", "app.js", "calcul.js", "ui.js", "visuels.js", "prevision.js", "budget.js", "tenue.js", "avenir.js", "strategie.js", "recherche.js", "documents.js", "crypto.js", "stockage.js", "courriers.js", "bureau.js", "comptable.js", "charges.js", "societe.js", "bilan.js", "manifest.webmanifest", "icone.svg", "icone-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
// Notifications envoyées par le PC (message déjà déchiffré par le navigateur)
self.addEventListener("push", (e) => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.titre || "Biens", { body: m.texte || "Ouvre l'appli pour voir ce qui est à faire.", icon: "icone-192.png", badge: "icone-192.png", tag: "biens", renotify: true, lang: "fr" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((L) => (L[0] ? L[0].focus() : self.clients.openWindow("./"))));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API GitHub : jamais en cache
  e.respondWith(fetch(e.request).then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
