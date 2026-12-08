// Service worker de retirada.
//
// La versión anterior de Tarro (Vite + vite-plugin-pwa) registraba /gastos-app/sw.js y
// guardaba la app en la caché de Workbox. La versión en Angular usa ngsw-worker.js.
// Los móviles con la versión anterior instalada siguen pidiendo sw.js para buscar
// actualizaciones: este archivo borra la caché antigua, se da de baja y recarga las
// pestañas abiertas para que arranque la versión nueva, que registra su propio
// service worker. No toca datos de la app (están en Firestore) ni otras cachés.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("workbox-") && name.includes(scope))
          .map((name) => caches.delete(name)),
      );
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: "window" });
      for (const client of clients) client.navigate(client.url);
    })(),
  );
});
