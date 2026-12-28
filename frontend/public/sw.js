// Self-healing cleanup Service Worker: replaces legacy Workbox precache SW,
// purges stale cached HTML/JS bundles, and unregisters itself permanently.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cacheKeys = await caches.keys();
        await Promise.all(cacheKeys.map((key) => caches.delete(key)));
      } catch (err) {
        // Ignore cache cleanup errors
      }
      try {
        await self.registration.unregister();
      } catch (err) {
        // Ignore unregister errors
      }
    })()
  );
});
