/**
 * The kill-switch worker: built into dist/sw.js instead of sw.js when
 * src/sw/switch.json says { "off": true }: set it, build and deploy as usual.
 *
 * Deleting sw.js would not help: browsers keep a worker whose script answers 404. This
 * one replaces the old worker at the next update check (every navigation; the script
 * is served no-cache), deletes the site's caches and unregisters itself. It has no
 * fetch handler, so from its activation every request goes to the network. Open tabs
 * are not reloaded; the next navigation is free of any worker.
 */

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        for (const name of await caches.keys())
          if (name.startsWith("belun-")) await caches.delete(name);
      } catch {}
      await self.registration.unregister();
    })(),
  );
});
