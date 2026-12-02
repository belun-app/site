// node --test "scripts/tests/*.test.mjs"
// The service worker: the pure rules in apps/web/src/sw/routes.mjs, then the assembled
// worker (apps/web/scripts/build-sw.mjs) run in a VM against a fake Cache API and a
// fake network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { assembleOffSw, assembleSw, swSwitchedOff } from "../../apps/web/scripts/build-sw.mjs";
import {
  LIMITS,
  LOW_WATER,
  OFFLINE_PAGES,
  SHELL_FILES,
  assetRefs,
  cacheNames,
  cacheable,
  closure,
  offlinePageFor,
  overLimit,
  pageKey,
  pageTitle,
  route,
  slashedPage,
  staleCaches,
  trimPlan,
} from "../../apps/web/src/sw/routes.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const O = "https://belun.app";
const nav = (path, extra = {}) => route({ url: O + path, mode: "navigate", ...extra }, O);
const sub = (url, extra = {}) =>
  route({ url: url.startsWith("http") ? url : O + url, mode: "no-cors", ...extra }, O);

test("routes: HTML navigations are network-first pages, wherever they point", () => {
  for (const p of [
    "/",
    "/ru/",
    "/text/word-counter/",
    "/ru/pdf/pdf-to-word-converter/?x=1",
    "/blog/",
  ])
    assert.deepEqual(nav(p), { strategy: "page", cache: "pages" }, p);
});

test("routes: hashed build files are cache-first; fonts and WASM go to the size-capped cache", () => {
  assert.deepEqual(sub("/_astro/ToolPage.Bw0bmIFT.js"), { strategy: "immutable", cache: "assets" });
  assert.deepEqual(sub("/_astro/global.Btl3bgq0.css"), { strategy: "immutable", cache: "assets" });
  for (const f of ["/_astro/calib-bi.Bbe5tZ-X.ttf", "/_astro/core.abc.wasm", "/_astro/x.woff2"])
    assert.deepEqual(sub(f), { strategy: "immutable", cache: "heavy" }, f);
});

test("routes: dictionaries, small static files and the search list", () => {
  assert.deepEqual(sub("/dict/ru.dic.txt"), { strategy: "swr", cache: "heavy" });
  assert.deepEqual(sub("/icons/icon-192.png"), { strategy: "swr", cache: "assets" });
  assert.deepEqual(sub("/manifest.webmanifest"), { strategy: "swr", cache: "assets" });
  // Data, not a page: kept with the assets, so it never shows on the offline page's list
  // and never counts against the page cap.
  assert.deepEqual(sub("/tools-index/en.json"), { strategy: "network", cache: "assets" });
  assert.deepEqual(sub("/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"), {
    strategy: "swr",
    cache: "assets",
  });
});

test("routes: analytics, the API and every other origin are never touched", () => {
  for (const u of [
    "https://www.googletagmanager.com/gtm.js?id=GTM-XXXX",
    "https://www.google-analytics.com/g/collect?v=2",
    "https://region1.google-analytics.com/g/collect",
    "https://mc.yandex.ru/metrika/tag.js",
    "https://mc.yandex.com/watch/123",
    "https://api.belun.app/api/grammar-check",
    "https://www.youtube.com/embed/x",
    "https://cdn.jsdelivr.net/npm/tesseract.js/dist/tesseract.min.js", // not pinned
    "https://cdn.jsdelivr.net/npm/tesseract.js@latest/dist/tesseract.min.js",
    "https://cdn.jsdelivr.net/gh/user/repo@1.0.0/x.js",
    "https://belun.app.evil.example/_astro/x.js",
  ])
    assert.deepEqual(sub(u), { strategy: "bypass" }, u);
  // Same host, other scheme or port = other origin.
  assert.deepEqual(sub("http://belun.app/_astro/x.js"), { strategy: "bypass" });
});

test("routes: OCR files pinned to an exact version on jsDelivr are kept (opaque allowed)", () => {
  for (const u of [
    "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js",
    "https://cdn.jsdelivr.net/npm/tesseract.js@v7.0.0/dist/worker.min.js",
    "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js",
    "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
  ])
    assert.deepEqual(sub(u), { strategy: "swr", cache: "heavy", opaque: true }, u);
});

test("routes: non-GET, range requests, the worker itself, /api/ and Cloudflare beacons", () => {
  assert.deepEqual(route({ url: `${O}/`, method: "POST", mode: "navigate" }, O), {
    strategy: "bypass",
  });
  assert.deepEqual(sub("/_astro/x.js", { method: "HEAD" }), { strategy: "bypass" });
  assert.deepEqual(sub("/media/sample.mp3", { range: true }), { strategy: "bypass" });
  assert.deepEqual(sub("/sw.js"), { strategy: "bypass" });
  assert.deepEqual(sub("/api/feedback"), { strategy: "bypass" });
  assert.deepEqual(sub("/cdn-cgi/rum"), { strategy: "bypass" });
  assert.deepEqual(sub("/cdn-cgi/challenge-platform/x"), { strategy: "bypass" });
  assert.deepEqual(route({ url: "data:text/plain,x" }, O), { strategy: "bypass" });
  assert.deepEqual(route({ url: "not a url" }, O), { strategy: "bypass" });
});

test("routes: embed widgets and everything they load pass straight through", () => {
  for (const p of [
    "/embed/utility/stopwatch-timer/",
    "/ru/embed/math/grade-calculator/?theme=dark",
  ])
    assert.deepEqual(nav(p), { strategy: "bypass" }, p);
  assert.deepEqual(sub("/_astro/x.js", { referrer: `${O}/embed/utility/stopwatch-timer/` }), {
    strategy: "bypass",
  });
  assert.deepEqual(sub("/_astro/x.js", { referrer: `${O}/ru/embed/a/b/?compact=1` }), {
    strategy: "bypass",
  });
  // A chunk imported by a chunk: referrer is the importing script; the client id says embed.
  assert.deepEqual(
    sub("/_astro/nested.x.js", { referrer: `${O}/_astro/mount.y.js`, fromEmbed: true }),
    { strategy: "bypass" },
  );
  // An embed loading a pinned CDN file is not cached either.
  assert.deepEqual(
    sub("https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js", {
      fromEmbed: true,
    }),
    { strategy: "bypass" },
  );
  // Not embeds: a page that merely contains "embed" in its path, another site's embed.
  assert.equal(nav("/embedded/utility/x/").strategy, "page");
  assert.equal(nav("/widgets/").strategy, "page");
  assert.equal(
    sub("/_astro/x.js", { referrer: "https://other.example/embed/x/" }).strategy,
    "immutable",
  );
});

test("pageKey drops query and hash; the offline page follows the language of the path", () => {
  assert.equal(pageKey(`${O}/?source=pwa`), `${O}/`);
  assert.equal(pageKey(`${O}/ru/text/word-counter/?a=1#b`), `${O}/ru/text/word-counter/`);
  assert.equal(offlinePageFor(`${O}/text/word-counter/`), OFFLINE_PAGES.en);
  assert.equal(offlinePageFor(`${O}/`), OFFLINE_PAGES.en);
  assert.equal(offlinePageFor(`${O}/ru/`), OFFLINE_PAGES.ru);
  assert.equal(offlinePageFor(`${O}/ru/pdf/x/`), OFFLINE_PAGES.ru);
  assert.equal(offlinePageFor(`${O}/rules/`), OFFLINE_PAGES.en);
});

test("assetRefs: build files from HTML, chunk imports, Vite's preload map and fonts", () => {
  const html = `<link rel="stylesheet" href="/_astro/global.Btl3bgq0.css">
    <script type="module" src="/_astro/ToolPage.abc123.js"></script>
    <link rel="modulepreload" href="https://belun.app/_astro/shared.x1.js">
    <img src="/images/a.png"><script src="https://www.googletagmanager.com/gtm.js"></script>`;
  assert.deepEqual(assetRefs(html, `${O}/text/word-counter/`).sort(), [
    `${O}/_astro/ToolPage.abc123.js`,
    `${O}/_astro/global.Btl3bgq0.css`,
    `${O}/_astro/shared.x1.js`,
  ]);
  const js = `import{a as b}from"./chunk.Q1.js";const e=()=>import("./engine.Bw0bmIFT.js");
    const m=["_astro/engine.Bw0bmIFT.js","_astro/dep.Z9.js"];const f="/_astro/calib-r.Bq0gJLo5.ttf";
    const not="./readme.txt", nor="my_astro/x.js";`;
  assert.deepEqual(assetRefs(js, `${O}/_astro/mount.k.js`).sort(), [
    `${O}/_astro/calib-r.Bq0gJLo5.ttf`,
    `${O}/_astro/chunk.Q1.js`,
    `${O}/_astro/dep.Z9.js`,
    `${O}/_astro/engine.Bw0bmIFT.js`,
  ]);
  // Relative "./x.js" in a page's inline text is not a build file.
  assert.deepEqual(assetRefs(`<a href="./x.js">`, `${O}/a/`), []);
});

test("pageTitle strips the site suffix and decodes entities", () => {
  assert.equal(pageTitle("<title>Word Counter | belun.app</title>"), "Word Counter");
  assert.equal(pageTitle("<title>PDF в Word &amp; DOCX — belun.app</title>"), "PDF в Word & DOCX");
  assert.equal(pageTitle("<title>Tom&#39;s &quot;tool&quot;</title>"), `Tom's "tool"`);
  assert.equal(pageTitle("<p>no title</p>"), "");
  assert.equal(
    pageTitle(
      '<title>JSON Formatter Online: Validate | belun.app</title><ol><li><a href="/">Home</a></li><li class="x" aria-current="page">JSON &amp; YAML</li></ol>',
    ),
    "JSON & YAML",
  );
});

test("trimPlan drops the oldest entries until the cache fits", () => {
  const e = (key, bytes) => ({ key, bytes });
  assert.deepEqual(trimPlan([e("a"), e("b"), e("c")], { maxEntries: 2 }), ["a"]);
  assert.deepEqual(trimPlan([e("a"), e("b")], { maxEntries: 5 }), []);
  assert.deepEqual(trimPlan([e("a", 50), e("b", 30), e("c", 40)], { maxBytes: 75 }), ["a"]);
  assert.deepEqual(trimPlan([e("a", 50), e("b", 30), e("c", 40)], { maxBytes: 40 }), ["a", "b"]);
  assert.deepEqual(trimPlan([e("a", 500)], { maxBytes: 100 }), ["a"]);
  assert.deepEqual(trimPlan([], { maxBytes: 1 }), []);
  // Files a stored page needs are skipped, even if the cache stays over its limit.
  const keep = new Set(["a", "c"]);
  assert.deepEqual(trimPlan([e("a"), e("b"), e("c"), e("d")], { maxEntries: 2 }, keep), ["b", "d"]);
  assert.deepEqual(trimPlan([e("a"), e("c"), e("d")], { maxEntries: 1 }, keep), ["d"]);
  assert.deepEqual(trimPlan([e("a", 90), e("b", 20)], { maxBytes: 50 }, keep), ["b"]);
  // Low-water mark: nothing until over the limit, then down to that share of it.
  const ten = "abcdefghij".split("").map((k) => e(k, 10));
  assert.deepEqual(trimPlan(ten, { maxEntries: 10 }, new Set(), 0.8), []);
  assert.deepEqual(trimPlan([...ten, e("k", 10)], { maxEntries: 10 }, new Set(), 0.8), [
    "a",
    "b",
    "c",
  ]);
  assert.deepEqual(trimPlan([...ten, e("k", 10)], { maxBytes: 100 }, new Set(["a"]), 0.5), [
    "b",
    "c",
    "d",
    "e",
    "f",
    "g",
  ]);
  assert.equal(overLimit(ten, { maxEntries: 10 }), false);
  assert.equal(overLimit(ten, { maxBytes: 99 }), true);
  assert.ok(LOW_WATER > 0.5 && LOW_WATER < 1);
});

test("closure: walks a page's scripts and reports what cannot be read", async () => {
  const files = {
    [`${O}/_astro/page.js`]: 'import"./a.js";const l=()=>import("./lazy.js");',
    [`${O}/_astro/a.js`]: "export const a=1;",
    [`${O}/_astro/lazy.js`]: 'const f="/_astro/font.ttf";import("./gone.js")',
    [`${O}/_astro/font.ttf`]: "binary",
  };
  const asked = [];
  const read = async (url, wantText) => {
    asked.push([url.replace(O, ""), wantText]);
    return files[url] ?? null;
  };
  const { files: all, missing } = await closure([`${O}/_astro/page.js`], read);
  assert.deepEqual(all.map((u) => u.replace(O, "")).sort(), [
    "/_astro/a.js",
    "/_astro/font.ttf",
    "/_astro/gone.js",
    "/_astro/lazy.js",
    "/_astro/page.js",
  ]);
  assert.deepEqual(missing, [`${O}/_astro/gone.js`]);
  // Fonts are only checked for presence, never read as text.
  assert.deepEqual(
    asked.find(([u]) => u === "/_astro/font.ttf"),
    ["/_astro/font.ttf", false],
  );
  // A reader that throws counts as missing; the walk is bounded.
  const broken = await closure([`${O}/_astro/page.js`], async () => {
    throw new Error("disk");
  });
  assert.deepEqual(broken.missing, [`${O}/_astro/page.js`]);
  const bounded = await closure([`${O}/_astro/page.js`], read, 2);
  assert.equal(bounded.files.length, 2);
});

test("slashedPage: only extensionless paths without their trailing slash", () => {
  assert.equal(slashedPage(`${O}/text/word-counter`), `${O}/text/word-counter/`);
  assert.equal(slashedPage(`${O}/ru/pdf/merge-pdf?x=1`), `${O}/ru/pdf/merge-pdf/`);
  assert.equal(slashedPage(`${O}/text/word-counter/`), null);
  assert.equal(slashedPage(`${O}/`), null);
  assert.equal(slashedPage(`${O}/llms.txt`), null);
});

test("cacheable: only whole 200 answers; pages must be HTML; opaque only where allowed", () => {
  const res = (status, type = "basic", ct = "text/html; charset=utf-8") => ({
    status,
    type,
    headers: new Headers({ "content-type": ct }),
  });
  const page = { strategy: "page", cache: "pages" };
  const asset = { strategy: "immutable", cache: "assets" };
  const cdn = { strategy: "swr", cache: "heavy", opaque: true };
  assert.equal(cacheable(res(200), page), true);
  assert.equal(cacheable(res(404), page), false);
  assert.equal(cacheable(res(206, "basic", "audio/mpeg"), asset), false);
  assert.equal(cacheable(res(200, "basic", "application/json"), page), false);
  assert.equal(cacheable(res(0, "opaqueredirect"), page), false);
  assert.equal(cacheable(res(200, "basic", "text/javascript"), asset), true);
  assert.equal(cacheable(res(0, "opaque"), asset), false);
  assert.equal(cacheable(res(0, "opaque"), cdn), true);
  assert.equal(cacheable(undefined, asset), false);
});

test("caches: versioned names; activation deletes only this site's stale caches", () => {
  const now = cacheNames("abc");
  assert.equal(now.shell, "belun-shell-abc");
  assert.deepEqual(
    staleCaches(
      [
        "belun-shell-old",
        "belun-shell-abc",
        now.pages,
        now.assets,
        now.heavy,
        "belun-pages-v0",
        "other-lib",
      ],
      now,
    ),
    ["belun-shell-old", "belun-pages-v0"],
  );
  assert.ok(LIMITS.pages > 0 && LIMITS.assets > 0 && LIMITS.heavyBytes >= 50 * 1024 * 1024);
  // The shell is tiny: the two offline pages, manifests and icons. Never a tool page.
  assert.ok(SHELL_FILES.length <= 12);
  for (const f of SHELL_FILES)
    assert.match(
      f,
      /^\/(?:ru\/)?(?:offline\/|manifest\.webmanifest|favicon\.|apple-touch|icons\/)/,
      f,
    );
});

// ── the assembled worker in a VM ────────────────────────────────────────────

/**
 * A Cache API in memory. `faults.put` makes every write throw QuotaExceededError (full
 * storage); `faults.read` makes caches.match/open throw (evicted or disabled storage).
 */
function fakeCaches() {
  const store = new Map(); // name → Map(url → Response)
  const faults = { put: false, read: false };
  /** Entries read, per cache name (what a walk of stored pages costs). */
  const reads = new Map();
  const quota = () => Object.assign(new Error("Quota exceeded."), { name: "QuotaExceededError" });
  const keyOf = (r) => (typeof r === "string" ? r : r.url);
  const open = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    return {
      match: async (r) => {
        const hit = m.get(new URL(keyOf(r)).href);
        if (hit) reads.set(name, (reads.get(name) ?? 0) + 1);
        return hit?.clone();
      },
      put: async (r, res) => {
        if (faults.put) throw quota();
        m.delete(new URL(keyOf(r)).href);
        m.set(new URL(keyOf(r)).href, res);
      },
      delete: async (r) => m.delete(new URL(keyOf(r)).href),
      keys: async () => [...m.keys()].map((u) => new Request(u)),
      addAll: async (reqs) => {
        for (const r of reqs) {
          const res = await globalThis.__net(new Request(keyOf(r)));
          if (!res.ok) throw new Error(`addAll ${keyOf(r)}`);
          m.set(new URL(keyOf(r)).href, res);
        }
      },
    };
  };
  return {
    store,
    faults,
    reads,
    api: {
      open: async (n) => {
        if (faults.read) throw new Error("storage unavailable");
        return open(n);
      },
      keys: async () => [...store.keys()],
      delete: async (n) => store.delete(n),
      has: async (n) => store.has(n),
      match: async (r, { cacheName } = {}) => {
        if (faults.read) throw new Error("storage unavailable");
        for (const n of cacheName ? [cacheName] : [...store.keys()]) {
          const hit = await open(n).match(r);
          if (hit) return hit;
        }
        return undefined;
      },
    },
  };
}

function loadWorker({ timeoutMs = 60, assetsCap, keepMemoMs } = {}) {
  const routes = readFileSync(join(ROOT, "apps/web/src/sw/routes.mjs"), "utf8");
  const sw = readFileSync(join(ROOT, "apps/web/src/sw/sw.js"), "utf8");
  let code = assembleSw({ routes, sw, version: "test" }).replace(
    /NAV_TIMEOUT_MS = \d+/,
    `NAV_TIMEOUT_MS = ${timeoutMs}`,
  );
  if (assetsCap) code = code.replace(/\bassets: \d+,/, `assets: ${assetsCap},`);
  if (keepMemoMs !== undefined)
    code = code.replace(/KEEP_MEMO_MS = [\d_]+/, `KEEP_MEMO_MS = ${keepMemoMs}`);
  const listeners = {};
  const net = { online: true, hang: false, calls: [], pages: new Map() };
  const html = (title, extra = "") =>
    `<!doctype html><title>${title} | belun.app</title><script type="module" src="/_astro/page.A1.js"></script>${extra}`;
  net.pages.set(
    "/offline/",
    html("You are offline", '<link rel="stylesheet" href="/_astro/off.C1.css">'),
  );
  net.pages.set(
    "/ru/offline/",
    html("Нет подключения", '<link rel="stylesheet" href="/_astro/off.C1.css">'),
  );
  net.pages.set("/text/word-counter/", html("Word Counter"));
  net.pages.set("/ru/text/word-counter/", html("Счётчик слов"));
  // A page with 11 build files: jf.js importing jf1.js … jf10.js.
  net.pages.set(
    "/dev/json-formatter/",
    '<!doctype html><title>JSON Formatter | belun.app</title><script type="module" src="/_astro/jf.js"></script>',
  );
  const files = {
    "/_astro/page.A1.js": 'import"./chunk.B2.js";const l=()=>import("./engine.E3.js");',
    "/_astro/chunk.B2.js": "export const x=1;",
    "/_astro/engine.E3.js": 'const f="/_astro/font.F4.ttf";',
    "/_astro/font.F4.ttf": "FONTDATA",
    "/_astro/off.C1.css": "body{}",
  };
  const fetchImpl = async (input, init) => {
    // The worker passes event.request (here a plain object with a url) or a URL string.
    const req = { url: new URL(typeof input === "string" ? input : input.url).href };
    net.calls.push(req.url);
    if (!net.online) throw new TypeError("Failed to fetch");
    if (net.hang) return new Promise(() => {});
    const path = new URL(req.url).pathname;
    if (net.pages.has(path))
      return new Response(net.pages.get(path), { headers: { "content-type": "text/html" } });
    if (files[path] !== undefined)
      return new Response(files[path], {
        headers: { "content-type": path.endsWith(".css") ? "text/css" : "text/javascript" },
      });
    // Old builds' chunks (churn), images, dictionaries, the search list, OCR files.
    if (/^\/_astro\/(?:old\d+|new-script)\.js$/.test(path)) return new Response(`/*${path}*/`);
    const jf = path.match(/^\/_astro\/jf(\d*)\.js$/);
    if (jf)
      return new Response(
        jf[1]
          ? `export const n=${jf[1]};`
          : Array.from({ length: 10 }, (_, i) => `import"./jf${i + 1}.js";`).join(""),
      );
    if (
      path.endsWith(".webmanifest") ||
      path.startsWith("/icons/") ||
      path.startsWith("/favicon") ||
      path.startsWith("/apple-touch") ||
      path.startsWith("/images/") ||
      path.startsWith("/dict/") ||
      path.startsWith("/tools-index/") ||
      req.url.startsWith("https://cdn.jsdelivr.net/npm/")
    )
      return new Response(`net:${path}`);
    return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
  };
  globalThis.__net = fetchImpl;
  const caches = fakeCaches();
  const self = {
    location: new URL(`${O}/sw.js`),
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    registration: { navigationPreload: { enable: async () => {} } },
  };
  vm.runInNewContext(code, {
    self,
    caches: caches.api,
    fetch: fetchImpl,
    Request,
    Response,
    Headers,
    URL,
    setTimeout,
    clearTimeout,
    console,
  });

  const lifecycle = async (type) => {
    const waits = [];
    listeners[type]({ waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  /** Dispatch a fetch event; returns { handled, response, settled } */
  const dispatch = async (
    url,
    {
      mode = "no-cors",
      referrer = "",
      method = "GET",
      settle = true,
      clientId = "",
      resultingClientId = "",
    } = {},
  ) => {
    const request = new Request(url, { method });
    const waits = [];
    let response;
    const event = {
      request: {
        url: request.url,
        method,
        mode,
        destination: mode === "navigate" ? "document" : "script",
        referrer,
        headers: request.headers,
      },
      clientId,
      resultingClientId,
      preloadResponse: Promise.resolve(undefined),
      respondWith: (p) => {
        response = p;
      },
      waitUntil: (p) => waits.push(p),
    };
    listeners.fetch(event);
    const res = response ? await response : undefined;
    if (!settle) return { handled: Boolean(response), res }; // a hanging network never settles
    await Promise.allSettled(waits);
    // Background stores queue more waits while running; let them finish.
    for (let i = 0; i < 5; i++) await Promise.allSettled(waits);
    return { handled: Boolean(response), res };
  };
  /** Post a message to the worker; resolves to its answer on the port. */
  const post = async (data) => {
    let answer;
    const waits = [];
    listeners.message({
      data,
      ports: [
        {
          postMessage: (m) => {
            answer = m;
          },
        },
      ],
      waitUntil: (p) => waits.push(p),
    });
    await Promise.all(waits);
    return answer;
  };
  return { listeners, net, caches, lifecycle, dispatch, post, fetch: fetchImpl };
}

test("worker: install caches the tiny shell with the offline pages' own files", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  const shell = [...w.caches.store.get("belun-shell-test").keys()].map((u) => new URL(u).pathname);
  assert.deepEqual(
    shell.sort(),
    [...SHELL_FILES, "/_astro/off.C1.css", "/_astro/page.A1.js"].sort(),
  );
});

test("worker: a page opened online works offline, with the lazy chunks and fonts its scripts need", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.lifecycle("activate");
  const online = await w.dispatch(`${O}/text/word-counter/?utm_source=x`, { mode: "navigate" });
  assert.equal(online.handled, true);
  assert.match(await online.res.text(), /Word Counter/);
  const assets = [...w.caches.store.get("belun-assets-v1").keys()].map((u) => new URL(u).pathname);
  assert.deepEqual(assets.sort(), ["/_astro/chunk.B2.js", "/_astro/engine.E3.js"]);
  const heavy = w.caches.store.get("belun-heavy-v1").get(`${O}/_astro/font.F4.ttf`);
  assert.equal(heavy.headers.get("x-belun-bytes"), "8");

  w.net.online = false;
  const offline = await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.match(await offline.res.text(), /Word Counter/);
  const chunk = await w.dispatch(`${O}/_astro/engine.E3.js`);
  assert.equal(await chunk.res.text(), 'const f="/_astro/font.F4.ttf";');
});

test("worker: an unvisited page offline gets the offline page of its language", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  w.net.online = false;
  const en = await w.dispatch(`${O}/pdf/merge-pdf/`, { mode: "navigate" });
  assert.match(await en.res.text(), /You are offline/);
  const ru = await w.dispatch(`${O}/ru/pdf/merge-pdf/`, { mode: "navigate" });
  assert.match(await ru.res.text(), /Нет подключения/);
});

test("worker: online, the network wins (no stale HTML after a deploy)", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  w.net.pages.set("/text/word-counter/", "<title>Word Counter v2 | belun.app</title>");
  const fresh = await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.match(await fresh.res.text(), /v2/);
  // …and the stored copy is the new one.
  w.net.online = false;
  const offline = await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.match(await offline.res.text(), /v2/);
});

test("worker: a hanging network falls back to the stored page after the timeout", async () => {
  const w = loadWorker({ timeoutMs: 30 });
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  w.net.hang = true;
  const t = Date.now();
  const slow = await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate", settle: false });
  assert.match(await slow.res.text(), /Word Counter/);
  assert.ok(Date.now() - t < 2000);
});

test("worker: hashed files are served from the cache without the network", async () => {
  const w = loadWorker();
  await w.dispatch(`${O}/_astro/chunk.B2.js`);
  const before = w.net.calls.length;
  const again = await w.dispatch(`${O}/_astro/chunk.B2.js`);
  assert.equal(await again.res.text(), "export const x=1;");
  assert.equal(w.net.calls.length, before);
});

test("worker: analytics, embeds and POSTs are left to the browser", async () => {
  const w = loadWorker();
  for (const [url, opts] of [
    ["https://www.googletagmanager.com/gtm.js?id=GTM-X", {}],
    ["https://mc.yandex.ru/metrika/tag.js", {}],
    [`${O}/embed/utility/stopwatch-timer/`, { mode: "navigate", resultingClientId: "emb-1" }],
    [`${O}/_astro/chunk.B2.js`, { referrer: `${O}/embed/utility/stopwatch-timer/` }],
    // A nested import of the embed page: known by its client id, not its referrer.
    [`${O}/_astro/engine.E3.js`, { referrer: `${O}/_astro/page.A1.js`, clientId: "emb-1" }],
    [`${O}/api/feedback`, { method: "POST" }],
  ]) {
    const r = await w.dispatch(url, opts);
    assert.equal(r.handled, false, url);
  }
  assert.equal(w.net.calls.length, 0);
  // The same file asked for by an ordinary page is handled.
  const tool = await w.dispatch(`${O}/_astro/engine.E3.js`, { clientId: "tool-1" });
  assert.equal(tool.handled, true);
});

test("worker: the first-visit warm message stores the page and the files it loaded", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  const answer = await w.post({
    type: "warm",
    urls: [`${O}/ru/text/word-counter/`, `${O}/_astro/page.A1.js`, "https://mc.yandex.ru/x"],
  });
  assert.equal(answer?.offline, true);
  assert.ok(w.caches.store.get("belun-pages-v1").has(`${O}/ru/text/word-counter/`));
  assert.ok(!w.net.calls.some((u) => u.includes("yandex")));
});

test("worker: activation removes caches of older workers", async () => {
  const w = loadWorker();
  await (await w.caches.api.open("belun-shell-old")).put(`${O}/offline/`, new Response("old"));
  await (await w.caches.api.open("someone-else")).put(`${O}/x`, new Response("x"));
  await w.lifecycle("activate");
  assert.deepEqual((await w.caches.api.keys()).sort(), ["someone-else"]);
});

/** One request of every kind the worker answers, with what the network sends back. */
const EVERY_ROUTE = [
  ["page", `${O}/text/word-counter/`, { mode: "navigate" }, /Word Counter/],
  ["immutable (assets)", `${O}/_astro/chunk.B2.js`, {}, /export const x=1;/],
  ["immutable (heavy)", `${O}/_astro/font.F4.ttf`, {}, /FONTDATA/],
  ["swr (assets): blog image", `${O}/images/blog/hero.webp`, {}, /net:\/images\/blog\/hero\.webp/],
  ["swr (assets): icon", `${O}/favicon.svg`, {}, /net:\/favicon\.svg/],
  ["swr (heavy): dictionary", `${O}/dict/en.dic.txt`, {}, /net:\/dict\/en\.dic\.txt/],
  [
    "swr (heavy, opaque allowed): pinned CDN",
    "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js",
    {},
    /net:/,
  ],
  ["network: search list", `${O}/tools-index/en.json`, {}, /net:\/tools-index\/en\.json/],
];

test("worker: a full disk (every cache write throws) never fails a request", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  w.caches.faults.put = true;
  for (const [kind, url, opts, body] of EVERY_ROUTE) {
    const r = await w.dispatch(url, opts);
    assert.equal(r.handled, true, kind);
    assert.equal(r.res.status, 200, kind);
    assert.match(await r.res.text(), body, kind);
  }
  // Twice: a stale-while-revalidate hit path does not exist yet, the miss path is the risk.
  for (const [kind, url, opts, body] of EVERY_ROUTE)
    assert.match(await (await w.dispatch(url, opts)).res.text(), body, `${kind}, again`);
  // The first-visit message answers too (not offline: nothing could be stored).
  const answer = await w.post({ type: "warm", urls: [`${O}/text/word-counter/`] });
  assert.equal(answer?.offline, false);
});

test("worker: a full disk on the refresh of a stored file still serves the stored copy", async () => {
  const w = loadWorker();
  await w.dispatch(`${O}/dict/en.dic.txt`);
  await w.dispatch(`${O}/favicon.svg`);
  w.caches.faults.put = true;
  assert.match(await (await w.dispatch(`${O}/dict/en.dic.txt`)).res.text(), /net:/);
  assert.match(await (await w.dispatch(`${O}/favicon.svg`)).res.text(), /net:/);
});

test("worker: unreadable storage (match/open throw) falls through to the network", async () => {
  const w = loadWorker();
  w.caches.faults.read = true;
  for (const [kind, url, opts, body] of EVERY_ROUTE) {
    const r = await w.dispatch(url, opts);
    assert.equal(r.res.status, 200, kind);
    assert.match(await r.res.text(), body, kind);
  }
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, false);
});

test("worker: the search list is stored with the assets, never as a page", async () => {
  const w = loadWorker();
  await w.dispatch(`${O}/tools-index/en.json`);
  assert.ok(w.caches.store.get("belun-assets-v1").has(`${O}/tools-index/en.json`));
  assert.equal(w.caches.store.get("belun-pages-v1"), undefined);
  w.net.online = false;
  assert.match(await (await w.dispatch(`${O}/tools-index/en.json`)).res.text(), /net:/);
});

test("worker: status says offline only when the page and all its files are stored", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  const status = async () =>
    (await w.post({ type: "status", url: `${O}/text/word-counter/?x=1` }))?.offline;
  assert.equal(await status(), false); // never visited
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.equal(await status(), true);
  // A lazy chunk lost (evicted): the line must not claim offline use any more…
  await (await w.caches.api.open("belun-assets-v1")).delete(`${O}/_astro/engine.E3.js`);
  assert.equal(await status(), false);
  // …and the next visit fetches it again (the walk runs on every visit).
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.equal(await status(), true);
});

test("worker: a failed file download does not make the page count as working offline", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  const answer = await (async () => {
    const original = w.net.pages.get("/text/word-counter/");
    w.net.pages.set(
      "/text/word-counter/",
      original.replace("</script>", '</script><script src="/_astro/missing.Z9.js"></script>'),
    );
    return w.post({ type: "warm", urls: [`${O}/text/word-counter/`] });
  })();
  assert.equal(answer?.offline, false);
  // The page itself is still stored: better a page whose one script failed than none.
  assert.ok(w.caches.store.get("belun-pages-v1").has(`${O}/text/word-counter/`));
});

test("worker: churn of old builds' files never evicts what a stored page needs", async () => {
  const w = loadWorker({ assetsCap: 5 });
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  // Thirty deploys' worth of other pages' chunks, each fetched once.
  for (let i = 0; i < 30; i++) await w.dispatch(`${O}/_astro/old${i}.js`);
  const assets = [...w.caches.store.get("belun-assets-v1").keys()].map((u) => u.replace(O, ""));
  assert.ok(assets.includes("/_astro/chunk.B2.js") && assets.includes("/_astro/engine.E3.js"));
  assert.ok(assets.length <= 5, assets.join(" "));
  assert.ok(!assets.includes("/_astro/old0.js"), "the oldest unneeded file went first");
  assert.ok(assets.includes("/_astro/old29.js"));
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, true);
  w.net.online = false;
  assert.match(await (await w.dispatch(`${O}/_astro/engine.E3.js`)).res.text(), /font\.F4\.ttf/);
});

test("worker: offline, a path without its trailing slash redirects to the stored page", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  w.net.online = false;
  const r = await w.dispatch(`${O}/text/word-counter?q=1`, { mode: "navigate" });
  assert.equal(r.res.status, 302);
  assert.equal(r.res.headers.get("location"), `${O}/text/word-counter/?q=1`);
  // Not stored at all: the offline page, as for any unvisited page.
  const other = await w.dispatch(`${O}/pdf/merge-pdf`, { mode: "navigate" });
  assert.match(await other.res.text(), /You are offline/);
});

test("kill switch: off by default; the off worker deletes the site's caches and unregisters", async () => {
  assert.equal(swSwitchedOff(), false, "src/sw/switch.json must ship with off: false");
  const register = readFileSync(join(ROOT, "apps/web/src/components/PwaRegister.astro"), "utf8");
  assert.match(register, /import \{ off as switchedOff \} from "\.\.\/sw\/switch\.json"/);
  assert.match(register, /switchedOff \? removeWorkers\(\)/);

  const code = assembleOffSw();
  assert.match(code.split("\n")[0], /KILL SWITCH ON/);
  const listeners = {};
  const caches = fakeCaches();
  for (const name of ["belun-pages-v1", "belun-assets-v1", "belun-shell-x", "other-lib"])
    await (await caches.api.open(name)).put(`${O}/x`, new Response("x"));
  let unregistered = false;
  let skipped = false;
  vm.runInNewContext(code, {
    self: {
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
      skipWaiting: () => {
        skipped = true;
      },
      registration: {
        unregister: async () => {
          unregistered = true;
          return true;
        },
      },
    },
    caches: caches.api,
  });
  assert.equal(listeners.fetch, undefined, "no fetch handler: every request goes to the network");
  listeners.install({});
  assert.equal(skipped, true);
  const waits = [];
  listeners.activate({ waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(await caches.api.keys(), ["other-lib"]);
  assert.equal(unregistered, true);
});

test("privacy policy states the page cap the worker uses (EN and RU)", () => {
  for (const [file, re] of [
    ["apps/web/src/pages/privacy.astro", /up to (\d+) pages/],
    ["apps/web/src/pages/ru/privacy.astro", /не больше\s+(\d+)\s+страниц/],
  ]) {
    const n = readFileSync(join(ROOT, file), "utf8").match(re)?.[1];
    assert.equal(Number(n), LIMITS.pages, file);
  }
});

/**
 * Two stored pages, then `n` new files at the assets cap. A walk of the stored pages
 * reads each stored page once: walks = page-cache reads during the stores / pages.
 */
async function walksAtCap(w, n, from = 0, url = (i) => `${O}/_astro/old${i}.js`) {
  const pages = w.caches.store.get("belun-pages-v1").size;
  const before = w.caches.reads.get("belun-pages-v1") ?? 0;
  for (let i = from; i < from + n; i++) await w.dispatch(url(i));
  return ((w.caches.reads.get("belun-pages-v1") ?? 0) - before) / pages;
}

async function twoPagesStored(w) {
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  await w.dispatch(`${O}/ru/text/word-counter/`, { mode: "navigate" });
}

test("trim at the cap: the walk of stored pages runs once per ~10% of the cap, not per file", async () => {
  // Low-water mark alone (memo off). Before: one walk per file stored at the cap.
  const cap = 100;
  const w = loadWorker({ assetsCap: cap, keepMemoMs: 0 });
  await twoPagesStored(w);
  const n = 300;
  const walks = await walksAtCap(w, n);
  // One walk per tenth of the cap stored (independent of LOW_WATER: a mark of 1 must fail).
  const expected = Math.ceil((n - cap) / (cap / 10));
  assert.ok(walks >= 1 && walks <= expected + 2, `${walks} walks for ${n} files (≈${expected})`);
  const size = w.caches.store.get("belun-assets-v1").size;
  assert.ok(size <= cap, `assets ${size} ≤ cap ${cap}`);
  // Still nothing a stored page needs was evicted.
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, true);
});

test("trim at the cap: the needed-files set is reused until a page or a script is stored", async () => {
  const w = loadWorker({ assetsCap: 100 });
  await twoPagesStored(w);
  const image = (i) => `${O}/images/blog/burst${i}.webp`;
  assert.equal(await walksAtCap(w, 300, 0, image), 1, "one walk for a burst of images");
  // A page stored: the next trim walks again (the set may have changed)…
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.equal(await walksAtCap(w, 30, 300, image), 1);
  // …and a script stored: it may lead to more files of a stored page.
  await w.dispatch(`${O}/_astro/new-script.js`);
  assert.equal(await walksAtCap(w, 30, 330, image), 1);
  // The pages' files are still there.
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, true);
});

test("a walk at the cap keeps its own files: no 'works offline' with files just evicted", async () => {
  // The scenario: a page with 11 build files, 10 already stored as the OLDEST entries
  // of a full assets cache, 1 to fetch. Storing that one trims the cache; before the fix
  // the trim evicted the page's own files and the page was still marked complete.
  const cap = 20;
  const w = loadWorker({ assetsCap: cap });
  await w.lifecycle("install");
  const assets = await w.caches.api.open("belun-assets-v1");
  const own = ["jf", ...Array.from({ length: 10 }, (_, i) => `jf${i + 1}`)].map(
    (n) => `${O}/_astro/${n}.js`,
  );
  for (const u of own.slice(0, 10)) await assets.put(u, await w.fetch(u));
  for (let i = 0; i < cap - 10; i++) await assets.put(`${O}/_astro/old${i}.js`, new Response("x"));
  assert.equal(w.caches.store.get("belun-assets-v1").size, cap);

  const answer = await w.post({ type: "warm", urls: [`${O}/dev/json-formatter/`] });
  const stored = new Set(w.caches.store.get("belun-assets-v1").keys());
  assert.deepEqual(
    own.filter((u) => !stored.has(u)).map((u) => u.replace(O, "")),
    [],
    "none of the page's files evicted",
  );
  assert.ok(stored.size <= cap, `cache trimmed (${stored.size})`);
  assert.equal(answer?.offline, true);
  assert.equal((await w.post({ type: "status", url: `${O}/dev/json-formatter/` }))?.offline, true);
  assert.ok(w.caches.store.get("belun-meta-v1").has(`${O}/dev/json-formatter/`), "marked");
});

test("marks live outside the stored HTML; a trim that evicts files clears them all", async () => {
  const w = loadWorker({ assetsCap: 30 });
  await twoPagesStored(w);
  const meta = () => [...(w.caches.store.get("belun-meta-v1")?.keys() ?? [])];
  assert.equal(meta().length, 2);
  const pagesBefore = [...w.caches.store.get("belun-pages-v1").entries()];
  // A file gone: status says so and removes that page's mark, without rewriting the page
  // or moving it in the page list.
  await (await w.caches.api.open("belun-assets-v1")).delete(`${O}/_astro/chunk.B2.js`);
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, false);
  assert.deepEqual(meta(), [`${O}/ru/text/word-counter/`]);
  const pagesAfter = [...w.caches.store.get("belun-pages-v1").entries()];
  assert.deepEqual(
    pagesAfter.map(([k]) => k),
    pagesBefore.map(([k]) => k),
  );
  assert.equal(pagesAfter[0][1], pagesBefore[0][1], "the stored HTML is the same object");
  // The next visit walks again and fetches the file back.
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.equal((await w.post({ type: "status", url: `${O}/text/word-counter/` }))?.offline, true);
  assert.equal(meta().length, 2);
  // A trim that evicts files (here: old builds') clears every mark, so each page, home
  // and blog pages without a status check included, checks its files on its next visit.
  for (let i = 0; i < 40; i++) await w.dispatch(`${O}/_astro/old${i}.js`);
  assert.deepEqual(meta(), []);
  const reads = () => w.caches.reads.get("belun-assets-v1") ?? 0;
  const before = reads();
  await w.dispatch(`${O}/ru/text/word-counter/`, { mode: "navigate" });
  assert.ok(reads() > before, "the unmarked page was walked");
  assert.equal(meta().length, 1);
});

test("a revisit of an unchanged, complete page skips the walk of its files", async () => {
  const w = loadWorker();
  await w.lifecycle("install");
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  const assetReads = () =>
    (w.caches.reads.get("belun-assets-v1") ?? 0) + (w.caches.reads.get("belun-heavy-v1") ?? 0);
  const before = assetReads();
  const calls = w.net.calls.length;
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.equal(assetReads(), before, "no file looked up");
  assert.deepEqual(w.net.calls.slice(calls), [`${O}/text/word-counter/`]);
  // A changed page (a new build's script) is walked again.
  w.net.pages.set(
    "/text/word-counter/",
    w.net.pages.get("/text/word-counter/").replace("/_astro/page.A1.js", "/_astro/chunk.B2.js"),
  );
  await w.dispatch(`${O}/text/word-counter/`, { mode: "navigate" });
  assert.ok(assetReads() > before, "the new references were walked");
});
