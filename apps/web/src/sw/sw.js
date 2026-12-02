/**
 * belun.app service worker. Built into dist/sw.js by apps/web/scripts/build-sw.mjs,
 * which pastes src/sw/routes.mjs above this file and defines SHELL_VERSION (a hash of
 * this code and the offline pages, so a new worker installs only when one changed).
 * With the kill switch on (src/sw/switch.json) off.js is built instead.
 *
 * The routing rules and limits are in routes.mjs (unit-tested in
 * scripts/tests/sw.test.mjs). This file is the glue to the browser's Cache API.
 *
 * Rule: the cache is an extra, never a point of failure. Every read goes through
 * `match` (a failure reads as a miss), every write runs after the answer is sent, in
 * event.waitUntil with errors swallowed. A full disk (QuotaExceededError), an evicted
 * or disabled storage only means nothing is stored.
 *
 * Messages from a page (src/components/PwaRegister.astro), answered on the
 * MessageChannel port:
 *   { type: "warm", urls: [page, ...files it loaded] }  the first visit, before this
 *     worker controlled the page: store the page and its files → { offline: boolean }
 *   { type: "status", url }  → { offline: boolean }: the page and every build file it
 *     needs are stored (what the "Works offline" line shows).
 */
/* global SHELL_VERSION, EMBED_PATH, cacheNames, staleCaches, route, pageKey, slashedPage, offlinePageFor, assetRefs, closure, trimPlan, overLimit, LOW_WATER, cacheable, LIMITS, NAV_TIMEOUT_MS, SHELL_FILES */

const CACHES = cacheNames(SHELL_VERSION);
const ORIGIN = self.location.origin;
const BYTES_HEADER = "x-belun-bytes";
const PAGE = { strategy: "page", cache: "pages" };

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHES.shell);
      const files = new Set(SHELL_FILES.map((p) => ORIGIN + p));
      // The offline pages need their own stylesheet and scripts.
      for (const p of SHELL_FILES.filter((f) => f.endsWith("/"))) {
        const res = await fetch(ORIGIN + p, { cache: "reload" });
        if (!res.ok) throw new Error(`${p}: ${res.status}`);
        for (const ref of assetRefs(await res.clone().text(), ORIGIN + p)) files.add(ref);
        await shell.put(ORIGIN + p, res);
        files.delete(ORIGIN + p);
      }
      await shell.addAll([...files].map((u) => new Request(u, { cache: "reload" })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        for (const name of staleCaches(await caches.keys(), CACHES)) await caches.delete(name);
      } catch {}
      if (self.registration.navigationPreload)
        await self.registration.navigationPreload.enable().catch(noop);
      await self.clients.claim();
    })(),
  );
});

/**
 * Pages open as embed widgets (a same-site visit; in another site's iframe the browser
 * partitions storage and this worker is not there at all). Everything they request is
 * left alone. In memory only: after a worker restart their requests are cached like
 * any other page's, which is harmless.
 */
const embedClients = new Set();

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (
    req.mode === "navigate" &&
    event.resultingClientId &&
    EMBED_PATH.test(new URL(req.url).pathname)
  ) {
    embedClients.add(event.resultingClientId);
    if (embedClients.size > 50) embedClients.delete(embedClients.values().next().value);
  }
  const r = route(
    {
      url: req.url,
      method: req.method,
      mode: req.mode,
      destination: req.destination,
      referrer: req.referrer,
      range: req.headers.has("range"),
      fromEmbed: Boolean(event.clientId) && embedClients.has(event.clientId),
    },
    ORIGIN,
  );
  if (r.strategy === "bypass") return; // the browser handles it as if there were no worker
  if (r.strategy === "page") event.respondWith(page(event));
  else if (r.strategy === "immutable") event.respondWith(cacheFirst(event, r));
  else if (r.strategy === "swr") event.respondWith(staleWhileRevalidate(event, r));
  else event.respondWith(networkFirst(event, r));
});

self.addEventListener("message", (event) => {
  const data = event.data;
  const port = event.ports?.[0];
  const reply = (p) =>
    event.waitUntil(
      p.then(
        (offline) => port?.postMessage({ offline }),
        () => port?.postMessage({ offline: false }),
      ),
    );
  if (data?.type === "warm" && Array.isArray(data.urls) && data.urls.length)
    reply(warm(data.urls.slice(0, 200).map(String)));
  else if (data?.type === "status" && typeof data.url === "string")
    reply(worksOffline(pageKey(new URL(data.url, ORIGIN).href)));
});

// ── strategies ──────────────────────────────────────────────────────────────

async function page(event) {
  const req = event.request;
  const key = pageKey(req.url);
  const network = (async () => (await event.preloadResponse) || fetch(req))();
  // Whatever is shown below, a page that did arrive is stored for next time.
  event.waitUntil(network.then((res) => storePage(key, res.clone())).catch(noop));

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve("timeout"), NAV_TIMEOUT_MS);
  });
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== "timeout") return first;
    // Slow network: the stored copy now (the fresh one replaces it in the background);
    // nothing stored: keep waiting rather than claim to be offline.
    return (await match(key, CACHES.pages)) || (await network);
  } catch {
    const cached = await match(key, CACHES.pages);
    if (cached) return cached;
    // "/text/word-counter" offline: the stored "/text/word-counter/" (online, Pages redirects).
    const slashed = slashedPage(req.url);
    if (slashed && (await match(slashed, CACHES.pages)))
      return Response.redirect(slashed + new URL(req.url).search, 302);
    return (await match(ORIGIN + offlinePageFor(req.url), CACHES.shell)) || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(event, r) {
  const req = event.request;
  const hit = await lookup(req.url, r);
  if (hit) return hit;
  const res = await fetch(req);
  if (cacheable(res, r)) later(event, store(r.cache, req.url, res.clone()));
  return res;
}

async function staleWhileRevalidate(event, r) {
  const req = event.request;
  const hit = await lookup(req.url, r);
  if (hit) {
    later(
      event,
      fetch(req).then((res) => (cacheable(res, r) ? store(r.cache, req.url, res) : undefined)),
    );
    return hit;
  }
  const res = await fetch(req);
  if (cacheable(res, r)) later(event, store(r.cache, req.url, res.clone()));
  return res;
}

async function networkFirst(event, r) {
  const req = event.request;
  let res;
  try {
    res = await fetch(req);
  } catch (e) {
    const hit = await match(req.url, CACHES[r.cache]);
    if (hit) return hit;
    throw e;
  }
  if (cacheable(res, r)) later(event, store(r.cache, req.url, res.clone()));
  return res;
}

// ── cache access that never throws ──────────────────────────────────────────

/** Background work after the answer: kept alive, its errors swallowed. */
function later(event, promise) {
  event.waitUntil(Promise.resolve(promise).catch(noop));
}

/** A stored response, or undefined, also when the cache cannot be read. */
async function match(url, cacheName) {
  try {
    return (await caches.match(url, { cacheName })) || undefined;
  } catch {
    return undefined;
  }
}

/** Stored copy in the route's cache, or in the shell (the offline page's own files). */
async function lookup(url, r) {
  return (await match(url, CACHES[r.cache])) || (await match(url, CACHES.shell));
}

/** A `closure` reader over the caches: text of stored scripts, "" for other stored files. */
async function readStored(url, wantText) {
  const r = route({ url }, ORIGIN);
  if (r.strategy === "bypass" || r.strategy === "page") return null;
  const res = await lookup(url, r);
  if (!res) return null;
  return wantText ? res.text() : "";
}

// ── storing (always called through `later` or with errors caught) ─────────────

/**
 * Files of the walks in progress (one set per walk). trim() keeps them as it keeps the
 * files of stored pages: a page being stored is not a stored page yet, and a file its
 * walk stores at the cap must not evict the files the same walk found a moment ago.
 */
const walking = new Set();

/**
 * Store a page after the build files its scripts need (lazy chunks, fonts) are fetched
 * and stored. The walk is skipped when the page is marked complete (below) for the same
 * build files; otherwise it runs (stored files are only looked up), so files that failed
 * to download last time are tried again. Resolves to whether the page now works offline:
 * it is stored and none of its files is missing.
 */
async function storePage(key, res) {
  if (!cacheable(res, PAGE)) return false;
  const refs = assetRefs(await res.clone().text(), key);
  const walk = new Set(refs);
  walking.add(walk);
  try {
    let complete = (await markOf(key)) === refs.join("\n");
    if (!complete) {
      let stored = 0;
      const read = (url, wantText) => {
        walk.add(url);
        return fetchAsset(url, wantText, () => stored++);
      };
      complete = (await closure(refs, read)).missing.length === 0;
      // What this walk stored may have trimmed the cache: count what is really there.
      if (complete && stored) complete = (await closure(refs, readStored)).missing.length === 0;
    }
    const cache = await caches.open(CACHES.pages);
    await cache.delete(key); // re-insert: the most recently fetched page is the newest entry
    await cache.put(key, res);
    pagesChanged(); // from here the page's files are kept as a stored page's
    if (complete) await setMark(key, refs);
    else await clearMark(key);
    await trim("pages");
    return complete;
  } finally {
    walking.delete(walk);
  }
}

/** A `closure` reader that stores what is not stored yet (`onStore` per file stored). */
async function fetchAsset(url, wantText, onStore) {
  const r = route({ url }, ORIGIN);
  if (r.strategy !== "immutable") return null;
  let res = await lookup(url, r);
  if (!res) {
    res = await fetch(url);
    if (!cacheable(res, r)) return null;
    await store(r.cache, url, res.clone());
    onStore?.();
  }
  return wantText ? res.text() : "";
}

/**
 * Marks: "every build file of this page was stored", kept in their own small cache keyed
 * by page URL (the value is the page's build references), so a mark is set or removed
 * without touching the stored HTML or its place in the page list. A revisit of a marked
 * page with the same references skips the walk. Every trim that evicts files removes all
 * marks (the evicted files are not the stored pages', but the next visit of each page
 * checks again, home and blog pages included); the "status" check removes a page's mark
 * when it finds a file gone.
 */
async function markOf(key) {
  const res = await match(key, CACHES.meta);
  try {
    return res ? await res.text() : null;
  } catch {
    return null;
  }
}

async function setMark(key, refs) {
  const cache = await caches.open(CACHES.meta);
  await cache.put(key, new Response(refs.join("\n")));
}

async function clearMark(key) {
  try {
    await (await caches.open(CACHES.meta)).delete(key);
  } catch {}
}

/** The page and every build file it needs are stored (else its mark goes). */
async function worksOffline(key) {
  const res = await match(key, CACHES.pages);
  if (!res) return false;
  const { missing } = await closure(assetRefs(await res.text(), key), readStored);
  if (missing.length) await clearMark(key);
  return missing.length === 0;
}

/** The first visit: the page (urls[0]) and the files it loaded before we controlled it. */
async function warm(urls) {
  const pageUrl = pageKey(new URL(urls[0], ORIGIN).href);
  if (route({ url: pageUrl, mode: "navigate" }, ORIGIN).strategy !== "page") return false;
  for (const raw of urls.slice(1)) {
    try {
      const url = new URL(raw, ORIGIN).href;
      const r = route({ url }, ORIGIN);
      if (r.strategy === "bypass" || r.strategy === "page" || (await lookup(url, r))) continue;
      const res = await fetch(url);
      if (cacheable(res, r)) await store(r.cache, url, res);
    } catch {}
  }
  try {
    return await storePage(pageUrl, await fetch(pageUrl, { credentials: "same-origin" }));
  } catch {
    return false;
  }
}

async function store(cacheName, url, res) {
  // A new script or stylesheet can lead to more files of a stored page: walk again.
  if (/\.(?:m?js|css)$/.test(new URL(url).pathname)) keepMemo = null;
  const cache = await caches.open(CACHES[cacheName]);
  if (cacheName !== "heavy" || res.type === "opaque") {
    await cache.put(url, res);
    return trim(cacheName);
  }
  // Heavy files carry their size, so the cache can be trimmed without reading them.
  // (An opaque file cannot be measured or rebuilt: it is stored as is and counts 0.)
  const body = await res.blob();
  const headers = new Headers(res.headers);
  headers.set(BYTES_HEADER, String(body.size));
  await cache.put(
    url,
    new Response(body, { status: res.status, statusText: res.statusText, headers }),
  );
  return trim("heavy");
}

async function trim(cacheName) {
  const cache = await caches.open(CACHES[cacheName]);
  const keys = await cache.keys();
  if (cacheName === "pages") {
    // A hard cap of whole pages, nothing to protect: just the oldest over the limit.
    const drop = trimPlan(
      keys.map((k) => ({ key: k.url })),
      { maxEntries: LIMITS.pages },
    );
    for (const k of drop) {
      await cache.delete(k);
      await clearMark(k);
    }
    if (drop.length) pagesChanged();
    return;
  }
  const limit =
    cacheName === "heavy" ? { maxBytes: LIMITS.heavyBytes } : { maxEntries: LIMITS.assets };
  const entries = [];
  for (const k of keys) {
    let bytes = 0;
    if (cacheName === "heavy")
      bytes = Number((await cache.match(k))?.headers.get(BYTES_HEADER)) || 0;
    entries.push({ key: k.url, bytes });
  }
  if (!overLimit(entries, limit)) return; // the usual case: no walk at all
  const keep = new Set(await neededByStoredPages());
  for (const walk of walking) for (const f of walk) keep.add(f);
  const drop = trimPlan(entries, limit, keep, LOW_WATER);
  for (const k of drop) await cache.delete(k);
  // Files went: every page checks its files again on its next visit (marks, above).
  if (drop.length) await caches.delete(CACHES.meta).catch(noop);
}

/**
 * The walk of stored pages is the costly part of a trim (every page's HTML and scripts
 * read). Its result is reused while no page was stored or removed and no script or
 * stylesheet was stored, for at most a minute: that covers a burst of trims when the
 * needed files alone exceed the low-water mark. In memory only; a restarted worker
 * walks again.
 */
let pagesEpoch = 0;
let keepMemo = null;
const KEEP_MEMO_MS = 60_000;
function pagesChanged() {
  pagesEpoch++;
}

/** Every build file some stored page needs (computed only when a cache is over its cap). */
async function neededByStoredPages() {
  if (keepMemo && keepMemo.epoch === pagesEpoch && Date.now() - keepMemo.at < KEEP_MEMO_MS)
    return keepMemo.keep;
  const keep = new Set();
  const pages = await caches.open(CACHES.pages);
  for (const k of await pages.keys()) {
    const res = await pages.match(k);
    if (!res) continue;
    const { files } = await closure(assetRefs(await res.text(), k.url), readStored);
    for (const f of files) keep.add(f);
  }
  keepMemo = { keep, epoch: pagesEpoch, at: Date.now() };
  return keep;
}

function noop() {}
