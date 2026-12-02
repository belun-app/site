// node --test "scripts/tests/*.test.mjs"
// The API address of the built site (apps/web/scripts/check-api-base.mjs). A build once
// called http://localhost:3001 from three tools; these rules keep that from coming back.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  API_ORIGIN,
  checkDist,
  checkSource,
  envReads,
  inlineScripts,
  loopbackUrls,
  sourceErrors,
} from "../../apps/web/scripts/check-api-base.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("loopback URLs of every kind are found, look-alikes are not", () => {
  for (const u of [
    "http://localhost:3001",
    "https://localhost/api",
    "http://127.0.0.1:8080",
    "ws://localhost:3001/x",
    "http://0.0.0.0:3001",
    "http://[::1]:3001",
    "HTTP://LOCALHOST:3001",
  ])
    assert.equal(loopbackUrls(`const a="${u}";`).length, 1, u);
  for (const u of [
    "https://api.belun.app",
    "https://localhost.example.com",
    "https://localhost-tools.dev",
    "http://127.0.0.1.nip.io",
    "localhost",
  ])
    assert.deepEqual(loopbackUrls(`const a="${u}";`), [], u);
  assert.deepEqual(loopbackUrls("fetch(`http://localhost:3001${p}`)").length, 1);
});

test("only executable inline scripts count", () => {
  const html = `<script type="application/ld+json">{"a":"http://localhost:1"}</script>
    <script src="/x.js"></script><script>one()</script><script type="module">two()</script>
    <p>http://localhost:3000</p>`;
  assert.deepEqual(inlineScripts(html), ["one()", "two()"]);
});

test("environment variables from .env files are refused, Vite's own are not", () => {
  assert.deepEqual(
    envReads("import.meta.env.PUBLIC_API_URL || import.meta.env.DEV; import.meta.env['KEY']"),
    ["PUBLIC_API_URL", "KEY"],
  );
  assert.deepEqual(envReads("import.meta.env.PROD && import.meta.env.BASE_URL"), []);
});

test("a fallback to localhost and a relative API path are refused", () => {
  const old =
    'const API_BASE = import.meta.env.PUBLIC_API_URL || "http://localhost:3001";\nfetch(`${API_BASE}/api/dns`);';
  assert.equal(sourceErrors("tools/dns-lookup/mount.ts", old).length, 3);
  assert.equal(sourceErrors("tools/x/mount.ts", 'fetch("/api/dns")').length, 1);
  const now = 'import { API_BASE } from "../../lib/api-base";\nfetch(`${API_BASE}/api/dns`);';
  assert.deepEqual(sourceErrors("tools/dns-lookup/mount.ts", now), []);
});

test("the source tree passes", () => {
  assert.deepEqual(checkSource(join(ROOT, "apps/web/src")), []);
});

test("a build with a localhost call, or without the API address, is refused", () => {
  const dist = mkdtempSync(join(tmpdir(), "api-base-"));
  try {
    assert.equal(checkDist(dist).errors.length, 1, "empty dist");
    mkdirSync(join(dist, "_astro"));
    writeFileSync(join(dist, "index.html"), "<p>http://localhost:3000 in a text</p>");
    writeFileSync(join(dist, "_astro", "a.js"), "let a=1");
    assert.match(checkDist(dist).errors.join(), /no script in dist contains/);
    writeFileSync(join(dist, "_astro", "b.js"), `fetch("${API_ORIGIN}/api/dns")`);
    assert.deepEqual(checkDist(dist).errors, []);
    writeFileSync(join(dist, "_astro", "c.js"), 'const b="http://localhost:3001"');
    assert.match(checkDist(dist).errors.join(), /_astro\/c\.js calls this machine/);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test("the build runs the check", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "apps/web/package.json"), "utf8"));
  assert.match(pkg.scripts.build, /&& node scripts\/check-api-base\.mjs/);
});
