/**
 * Pure routing and housekeeping logic of the service worker (src/sw/sw.js).
 *
 * No browser globals here: scripts/tests/sw.test.mjs imports this file directly,
 * and scripts/build-sw.mjs pastes it, with sw.js, into dist/sw.js at build time
 * (a classic worker script: module service workers are not supported everywhere).
 *
 * Strategies:
 *   page      HTML navigations. Network first with a short timeout, then the cached
 *             copy, then the offline page of the visitor's language.
 *   immutable /_astro/* (content-hashed file names) and exact-version CDN files:
 *             cache first, the file can never change under the same URL.
 *   swr       unhashed static files (dictionaries, images, icons): the cached copy at
 *             once, refreshed in the background.
 *   network   small data (the header search list): network first, the cache offline.
 *
 * A cache that cannot be read or written (full storage, evicted, disabled) never fails
 * a request: sw.js answers from the network and stores in the background.
 *   bypass    everything else is not touched at all: other origins (analytics, the
 *             API, embeds of YouTube…), non-GET, range requests, the embed widgets.
 */

/** Bump when the layout of the page/asset/heavy caches changes; old ones are deleted. */
export const SCHEMA = 1;
export const CACHE_PREFIX = "belun-";

/** @param {string} shellVersion build stamp of the offline pages (scripts/build-sw.mjs) */
export function cacheNames(shellVersion) {
  return {
    shell: `${CACHE_PREFIX}shell-${shellVersion}`,
    pages: `${CACHE_PREFIX}pages-v${SCHEMA}`,
    assets: `${CACHE_PREFIX}assets-v${SCHEMA}`,
    heavy: `${CACHE_PREFIX}heavy-v${SCHEMA}`,
    /** Per page URL: "all its build files were stored" (see sw.js, marks). */
    meta: `${CACHE_PREFIX}meta-v${SCHEMA}`,
  };
}

/** Caches of this site that the current worker does not use any more. */
export function staleCaches(existing, current) {
  const keep = new Set(Object.values(current));
  return existing.filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name));
}

export const LIMITS = {
  /** HTML pages kept for offline use (least recently fetched go first). */
  pages: 80,
  /**
   * Scripts, styles and small files from /_astro/ (one build: ~550 files, ~5 MB). Files
   * a stored page needs are never evicted (trimPlan's `keep`); old builds' files are,
   * oldest first.
   */
  assets: 1500,
  /** Fonts, WASM, dictionaries, OCR files: total bytes (fonts a stored page needs stay). */
  heavyBytes: 120 * 1024 * 1024,
  /** Files fetched ahead for one page (its scripts' lazy chunks and fonts). */
  warmFiles: 80,
};

/** How long a navigation waits for the network before a cached copy is shown. */
export const NAV_TIMEOUT_MS = 3000;

export const OFFLINE_PAGES = { en: "/offline/", ru: "/ru/offline/" };

/** The tiny shell cached at install. The offline pages' own /_astro files are added to it. */
export const SHELL_FILES = [
  OFFLINE_PAGES.en,
  OFFLINE_PAGES.ru,
  "/manifest.webmanifest",
  "/ru/manifest.webmanifest",
  "/favicon.svg",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
];

/** Embed widgets live in other sites' iframes: the worker never touches them. */
export const EMBED_PATH = /^\/(?:ru\/)?embed\//;

const HEAVY_EXT = /\.(?:ttf|otf|woff2?|wasm|onnx|traineddata(?:\.gz)?|bin|data)$/i;

/**
 * Third-party files that are safe to keep: jsDelivr npm files pinned to an exact
 * version (Tesseract.js script, worker, WASM core and language data for OCR).
 * Anything else from another origin, analytics above all, goes straight to the network.
 * The script tag and the worker's importScripts load them without CORS, so the answer
 * is opaque (its status cannot be read): such files are kept stale-while-revalidate,
 * never cache-first, so a bad copy is replaced on the next online use.
 */
const PINNED_CDN =
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/(?:@[\w.-]+\/)?[\w.-]+@v?\d+\.\d+\.\d+[\w.-]*\//;

/**
 * @typedef {{ url: string, method?: string, mode?: string, destination?: string,
 *   referrer?: string, range?: boolean, fromEmbed?: boolean }} RequestInfo
 *   fromEmbed: the request comes from a page the worker saw open as an embed widget
 *   (sw.js tracks their client ids: a chunk imported by another chunk carries that
 *   chunk's URL as referrer, not the page's, so the referrer alone misses them).
 * @typedef {{ strategy: "bypass" | "page" | "immutable" | "swr" | "network",
 *   cache?: "pages" | "assets" | "heavy", opaque?: boolean }} Route
 */

/**
 * Which strategy and cache a request gets.
 * @param {RequestInfo} req
 * @param {string} origin the worker's origin, e.g. "https://belun.app"
 * @returns {Route}
 */
export function route(req, origin) {
  const bypass = { strategy: "bypass" };
  if ((req.method ?? "GET") !== "GET" || req.range) return bypass;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return bypass;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return bypass;
  if (req.fromEmbed || isEmbedReferrer(req.referrer, origin)) return bypass;

  if (url.origin !== origin) {
    return PINNED_CDN.test(url.href) ? { strategy: "swr", cache: "heavy", opaque: true } : bypass;
  }

  const path = url.pathname;
  if (EMBED_PATH.test(path)) return bypass;
  if (path === "/sw.js" || path.startsWith("/api/")) return bypass;
  if (path.startsWith("/cdn-cgi/"))
    // Cloudflare's e-mail decoder script is on every page; its beacons are POSTs.
    return path.startsWith("/cdn-cgi/scripts/") ? { strategy: "swr", cache: "assets" } : bypass;

  if (req.mode === "navigate" || req.destination === "document")
    return { strategy: "page", cache: "pages" };

  if (path.startsWith("/_astro/"))
    return { strategy: "immutable", cache: HEAVY_EXT.test(path) ? "heavy" : "assets" };
  if (path.startsWith("/dict/")) return { strategy: "swr", cache: "heavy" };
  if (path.startsWith("/tools-index/")) return { strategy: "network", cache: "assets" };
  if (/\.[a-z0-9]{2,12}$/i.test(path))
    return { strategy: "swr", cache: HEAVY_EXT.test(path) ? "heavy" : "assets" };
  return bypass;
}

function isEmbedReferrer(referrer, origin) {
  if (!referrer) return false;
  try {
    const r = new URL(referrer);
    return r.origin === origin && EMBED_PATH.test(r.pathname);
  } catch {
    return false;
  }
}

/** One cache entry per page: the query string never changes the static HTML. */
export function pageKey(url) {
  const u = new URL(url);
  return u.origin + u.pathname;
}

/**
 * The slashed form of a page URL that lacks its trailing slash ("/text/word-counter" →
 * ".../text/word-counter/"), or null. Online Cloudflare redirects; offline the worker
 * redirects to the stored slashed page.
 */
export function slashedPage(url) {
  const u = new URL(url);
  if (u.pathname.endsWith("/") || /\.[a-z0-9]{1,12}$/i.test(u.pathname)) return null;
  return `${u.origin}${u.pathname}/`;
}

/** The offline page in the language of the path the visitor asked for. */
export function offlinePageFor(url) {
  const path = new URL(url).pathname;
  return path === "/ru/" || path.startsWith("/ru/") ? OFFLINE_PAGES.ru : OFFLINE_PAGES.en;
}

/**
 * Same-origin build files a page or a script refers to: script/style/preload URLs in
 * HTML, and the chunk, font and WASM names Vite writes into scripts (lazy `import()`
 * targets included, so a tool's engine is there offline even if it never ran online).
 * @param {string} text HTML, JS or CSS
 * @param {string} fromUrl absolute URL of that file
 * @returns {string[]} absolute URLs, unique
 */
export function assetRefs(text, fromUrl) {
  const base = new URL(fromUrl);
  const out = new Set();
  const add = (ref) => {
    try {
      const u = new URL(ref, base);
      if (u.origin === base.origin && u.pathname.startsWith("/_astro/"))
        out.add(u.origin + u.pathname);
    } catch {}
  };
  // "/_astro/x.js" in HTML and CSS; Vite's preload map in scripts writes "_astro/x.js".
  for (const m of text.matchAll(/(?:^|[^\w.-])\/?(_astro\/[\w.@~-]+\.[a-z0-9]+)/gi))
    add(`/${m[1]}`);
  // Relative imports between chunks: import("./engine.Bw0bmIFT.js"), from"./x.js".
  if (base.pathname.startsWith("/_astro/"))
    for (const m of text.matchAll(/["'`]\.\/([\w.@~-]+\.(?:m?js|css|ttf|otf|woff2?|wasm))["'`]/gi))
      add(`/_astro/${m[1]}`);
  return [...out];
}

/**
 * The build files a page needs, walked from the page's own references through its
 * scripts (breadth first, at most `max` files), and which of them `read` cannot supply.
 * `read(url, wantText)` resolves to the file's text (any string when `wantText` is
 * false and the file exists), or null when it is missing; scripts and styles are read
 * as text to follow their references. Used to fetch a page's files, to protect them
 * from eviction, and to tell whether a stored page really works offline.
 * @param {string[]} roots
 * @param {(url: string, wantText: boolean) => Promise<string | null>} read
 * @returns {Promise<{ files: string[], missing: string[] }>}
 */
export async function closure(roots, read, max = LIMITS.warmFiles) {
  const seen = new Set();
  const missing = [];
  let queue = roots;
  while (queue.length && seen.size < max) {
    const next = [];
    for (const url of queue) {
      if (seen.has(url) || seen.size >= max) continue;
      seen.add(url);
      const script = /\.(?:m?js|css)$/.test(url);
      let text = null;
      try {
        text = await read(url, script);
      } catch {}
      if (typeof text !== "string") missing.push(url);
      else if (script) next.push(...assetRefs(text, url));
    }
    queue = next;
  }
  return { files: [...seen], missing };
}

/** A page's short name for the offline page list: breadcrumb, else `<title>` sans suffix. */
export function pageTitle(html) {
  // A tool page names itself in the breadcrumb ("JSON Formatter"); its <title> is the
  // longer search title ("JSON Formatter Online: Validate, Fix & Beautify JSON").
  const crumb = html.match(/<li[^>]*aria-current="page"[^>]*>([^<]+)<\/li>/i)?.[1]?.trim();
  if (crumb) return decodeEntities(crumb);
  const raw = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  return decodeEntities(raw)
    .replace(/\s*[|—–-]\s*belun\.app\s*$/i, "")
    .trim();
}

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * The assets and heavy caches, once over their cap, are trimmed down to this share of
 * it, so the costly part of a trim (finding the files stored pages need) runs once per
 * ~10% of the cap instead of on every file stored at the cap.
 */
export const LOW_WATER = 0.9;

/** Whether the entries exceed the limit. */
export function overLimit(
  entries,
  { maxEntries = Number.POSITIVE_INFINITY, maxBytes = Number.POSITIVE_INFINITY },
) {
  return entries.length > maxEntries || entries.reduce((s, e) => s + (e.bytes ?? 0), 0) > maxBytes;
}

/**
 * Which entries to delete. Nothing while the cache fits its limit; once over it, the
 * head goes (entries come oldest first: the Cache API keeps insertion order, and every
 * refresh re-inserts) until the cache fits `lowWater` × the limit, except the keys in
 * `keep` (files a stored page needs): those stay, even if the cache then remains over.
 * @param {{ key: string, bytes?: number }[]} entries
 * @param {{ maxEntries?: number, maxBytes?: number }} limit
 * @param {Set<string>} [keep]
 * @param {number} [lowWater] 1 = trim just to the limit
 * @returns {string[]} keys to delete
 */
export function trimPlan(entries, limit, keep = new Set(), lowWater = 1) {
  if (!overLimit(entries, limit)) return [];
  const maxEntries = Math.floor((limit.maxEntries ?? Number.POSITIVE_INFINITY) * lowWater);
  const maxBytes = (limit.maxBytes ?? Number.POSITIVE_INFINITY) * lowWater;
  let count = entries.length;
  let bytes = entries.reduce((s, e) => s + (e.bytes ?? 0), 0);
  const drop = [];
  for (const e of entries) {
    if (count <= maxEntries && bytes <= maxBytes) break;
    if (keep.has(e.key)) continue;
    drop.push(e.key);
    count--;
    bytes -= e.bytes ?? 0;
  }
  return drop;
}

/**
 * Whether a network response may be stored: a whole, successful, readable answer (or
 * an opaque one, for the routes that allow it: the pinned CDN files).
 * @param {Route} r
 */
export function cacheable(res, r) {
  if (r.opaque && res?.type === "opaque") return true;
  if (!res || res.status !== 200) return false;
  if (res.type !== "basic" && res.type !== "cors" && res.type !== "default") return false;
  if (r.strategy === "page") return /^text\/html\b/i.test(res.headers?.get?.("content-type") ?? "");
  return true;
}
