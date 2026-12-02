// node --test "scripts/tests/*.test.mjs"
//
// Cloudflare Web Analytics (components/CloudflareAnalytics.astro): loaded on every page that
// carries GTM, without waiting for consent, never on a Secret Santa link and never on embeds.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../../apps/web/src");
const COMPONENT = readFileSync(join(SRC, "components/CloudflareAnalytics.astro"), "utf8");
const CONFIG = readFileSync(join(SRC, "data/site-config.ts"), "utf8");
const TOKEN = CONFIG.match(/cloudflareBeaconToken: "([0-9a-f]{32})"/)?.[1];
const INLINE = COMPONENT.match(/<script is:inline[^>]*>([\s\S]*?)<\/script>/)?.[1];

function run(hash) {
  const added = [];
  const el = () => {
    const attrs = {};
    return {
      attrs,
      setAttribute: (k, v) => {
        attrs[k] = v;
      },
    };
  };
  const ctx = {
    location: { hash },
    document: { createElement: el, head: { appendChild: (s) => added.push(s) } },
    JSON,
  };
  ctx.localStorage = new Proxy({}, { get: () => assert.fail("must not touch localStorage") });
  vm.runInNewContext(`const CF_BEACON_TOKEN = ${JSON.stringify(TOKEN)};\n${INLINE}`, ctx);
  return added;
}

test("cf analytics: the beacon loads without consent, with the site token", () => {
  assert.ok(TOKEN && INLINE);
  const [s, ...rest] = run("");
  assert.equal(rest.length, 0);
  assert.equal(s.src, "https://static.cloudflareinsights.com/beacon.min.js");
  assert.deepEqual(JSON.parse(s.attrs["data-cf-beacon"]), { token: TOKEN, spa: false });
});

test("analytics IDs live only in data/site-config.ts, and null turns a service off", () => {
  const uses = {
    "GTM.astro": ["GTM_ID", "gtmId"],
    "YandexMetrika.astro": ["COUNTER_ID", "metricaCounterId"],
    "CloudflareAnalytics.astro": ["CF_BEACON_TOKEN", "cloudflareBeaconToken"],
  };
  for (const [file, [name, key]] of Object.entries(uses)) {
    const s = readFileSync(join(SRC, "components", file), "utf8");
    assert.ok(s.includes(`const ${name} = ANALYTICS.${key};`), `${file} reads ${key}`);
    assert.ok(s.includes(`{${name} && (`), `${file} renders nothing without ${key}`);
    assert.ok(
      !/GTM-[A-Z0-9]{6,}|\b\d{8,9}\b|\b[0-9a-f]{32}\b/.test(s),
      `${file} has no literal ID`,
    );
  }
  const banner = readFileSync(join(SRC, "components/CookieBanner.astro"), "utf8");
  assert.ok(banner.includes("{consentAnalytics && ("), "no banner without consent-based analytics");
});

test("cf analytics: a Secret Santa link is never reported", () => {
  assert.deepEqual(run("#santa=abc"), []);
  assert.deepEqual(run("#SANTA%3Dabc"), []);
  assert.equal(run("#faq").length, 1);
});

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".astro") ? [p] : [];
  });
}

test("cf analytics: every page with GTM has the beacon; embeds have neither", () => {
  for (const f of [...files(join(SRC, "layouts")), ...files(join(SRC, "pages"))]) {
    const s = readFileSync(f, "utf8");
    if (/EmbedLayout\.astro$|[\\/]embed[\\/]/.test(f)) {
      assert.ok(!/<CloudflareAnalytics/.test(s), `${f} is an embed`);
      continue;
    }
    if (/<GTM \/>/.test(s)) assert.ok(/<CloudflareAnalytics \/>/.test(s), `${f} lacks the beacon`);
  }
});
