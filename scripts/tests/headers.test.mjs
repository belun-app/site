// node --test "scripts/tests/*.test.mjs"
// The framing policy in apps/web/public/_headers (Cloudflare Pages semantics,
// modelled in scripts/lib/pages-headers.mjs). `astro preview` ignores _headers,
// so after a deploy check production too:
//   curl -sI https://belun.app/utility/stopwatch-timer/ | grep -iE "frame|x-robots"
//     → content-security-policy: frame-ancestors 'self'; x-frame-options: SAMEORIGIN
//   curl -sI https://belun.app/embed/utility/stopwatch-timer/ | grep -iE "frame|x-robots"
//     → content-security-policy: frame-ancestors *; x-robots-tag: noindex; no x-frame-options
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { frameAllowed, headersFor, parseHeaders } from "../lib/pages-headers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const rules = parseHeaders(readFileSync(join(ROOT, "apps/web/public/_headers"), "utf8"));
const SELF = "https://belun.app";
const OTHER = "https://teacher-blog.example";

const TOOL_PAGES = [
  "/utility/stopwatch-timer/",
  "/ru/utility/stopwatch-timer/",
  "/",
  "/ru/",
  "/widgets/",
  "/blog/",
  "/embedded/utility/x/",
  "/ru/embedx/",
];
const EMBED_PAGES = [
  "/embed/utility/stopwatch-timer/",
  "/embed/utility/stopwatch-timer/?theme=dark&compact=1",
  "/ru/embed/math/grade-calculator/",
];

test("_headers: a normal page cannot be framed by another site", () => {
  for (const path of TOOL_PAGES) {
    const h = headersFor(rules, path);
    assert.match(
      h.get("content-security-policy"),
      /^frame-ancestors 'self'( https:\/\/metrika\.yandex\.[a-z]+)+$/,
      path,
    );
    assert.equal(h.get("x-frame-options"), "SAMEORIGIN", path);
    assert.equal(h.has("x-robots-tag"), false, `${path} must stay indexable`);
    assert.equal(frameAllowed(h, SELF, OTHER), false, path);
    assert.equal(frameAllowed(h, SELF, SELF), true, `${path} same-origin framing`);
  }
});

test("_headers: embed widgets can be framed anywhere and are noindex", () => {
  for (const path of EMBED_PAGES) {
    const h = headersFor(rules, path);
    assert.equal(h.get("content-security-policy"), "frame-ancestors *", path);
    assert.equal(h.has("x-frame-options"), false, `${path} must not send X-Frame-Options`);
    assert.equal(h.get("x-robots-tag"), "noindex", path);
    assert.equal(frameAllowed(h, SELF, OTHER), true, path);
  }
});

test("_headers: the only CSP is frame-ancestors (no script policy that could break GTM/Metrica)", () => {
  for (const path of [...TOOL_PAGES, ...EMBED_PAGES]) {
    const csp = headersFor(rules, path).get("content-security-policy") ?? "";
    for (const directive of csp
      .split(/[;,]/)
      .map((d) => d.trim())
      .filter(Boolean))
      assert.match(directive, /^frame-ancestors /, `${path}: ${directive}`);
  }
});

test("_headers: the service worker is revalidated and its Content-Type is left to Pages", () => {
  // curl -sI https://belun.app/sw.js → content-type: application/javascript; cache-control: no-cache
  const h = headersFor(rules, "/sw.js");
  assert.equal(h.get("cache-control"), "no-cache");
  // Pages sends application/javascript for .js; a second value would be comma-joined
  // into an invalid MIME type and the browser would refuse to register the worker.
  assert.equal(h.has("content-type"), false);
  assert.equal(h.get("x-robots-tag"), "noindex");
  // Only the worker script: pages, hashed assets and the manifest keep Pages' defaults.
  for (const path of ["/", "/ru/", "/offline/", "/_astro/app.Bw0bmIFT.js", "/manifest.webmanifest"])
    assert.equal(headersFor(rules, path).has("cache-control"), false, path);
});

test("pages-headers model: merge, detach order and splats behave like Cloudflare Pages", () => {
  const r = parseHeaders(
    [
      "# comment",
      "/*",
      "  X-Robots-Tag: nosnippet",
      "  Cache-Control: max-age=60",
      "/static/*",
      "  X-Robots-Tag: noindex",
      "  ! Cache-Control",
      "  Cache-Control: max-age=600",
      "/early/*",
      "  ! X-Robots-Tag",
      "/user/:id/card",
      "  X-Card: yes",
    ].join("\n"),
  );
  const s = headersFor(r, "/static/app.css");
  assert.equal(s.get("x-robots-tag"), "nosnippet, noindex");
  assert.equal(s.get("cache-control"), "max-age=600");
  assert.equal(headersFor(r, "/user/42/card").get("x-card"), "yes");
  assert.equal(headersFor(r, "/user/42/43/card").has("x-card"), false);
  // A detach placed after the broad rule removes its header.
  assert.equal(headersFor(r, "/early/x").has("x-robots-tag"), false);
  // Reversed order: the detach runs first, the broad rule then adds its value.
  const reversed = parseHeaders("/early/*\n  ! X-Robots-Tag\n/*\n  X-Robots-Tag: nosnippet\n");
  assert.equal(headersFor(reversed, "/early/x").get("x-robots-tag"), "nosnippet");
  // Comma-joined CSP = two policies, both must allow the parent.
  const joined = new Map([
    ["content-security-policy", "frame-ancestors 'self', frame-ancestors *"],
  ]);
  assert.equal(frameAllowed(joined, SELF, OTHER), false);
});
