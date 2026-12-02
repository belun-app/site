// node --test "scripts/tests/*.test.mjs"
//
// Analytics must send nothing before the visitor accepts and nothing after a refusal.
// Runs the inline scripts of GTM.astro, YandexMetrika.astro and CookieBanner.astro in a
// sandbox with a fake page and records every script they would add.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const COMPONENTS = join(dirname(fileURLToPath(import.meta.url)), "../../apps/web/src/components");

function inlineScript(file) {
  const src = readFileSync(join(COMPONENTS, file), "utf8");
  const m = src.match(/<script is:inline[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(m, `${file} has an inline script`);
  return m[1];
}

const GTM = `const GTM_ID = "GTM-TEST";\n${inlineScript("GTM.astro")}`;
const METRIKA = `const COUNTER_ID = 1;\n${inlineScript("YandexMetrika.astro")}`;
const BANNER = inlineScript("CookieBanner.astro");

function storage(initial, blocked = false) {
  const map = new Map(initial === undefined ? [] : [["belun_consent", initial]]);
  const fail = () => {
    throw new Error("SecurityError: storage is blocked");
  };
  return {
    map,
    getItem: blocked ? fail : (k) => (map.has(k) ? map.get(k) : null),
    setItem: blocked ? fail : (k, v) => map.set(k, String(v)),
  };
}

/** One page load: the three scripts in page order, then whatever the test clicks. */
function loadPage(localStorage) {
  const requests = [];
  const handlers = {};
  const element = (id) => ({
    id,
    style: { display: "none" },
    addEventListener: (type, fn) => {
      handlers[`${id}:${type}`] = fn;
    },
  });
  const elements = {
    "cookie-banner": element("cookie-banner"),
    "cookie-accept": element("cookie-accept"),
    "cookie-decline": element("cookie-decline"),
  };
  const parent = { insertBefore: (el) => requests.push(el.src) };
  const document = {
    getElementById: (id) => elements[id] ?? null,
    getElementsByTagName: () => [{ parentNode: parent }],
    createElement: () => ({}),
  };
  const window = { document, localStorage };
  window.window = window;
  const ctx = vm.createContext({ window, document, localStorage, Date });
  for (const code of [GTM, METRIKA, BANNER]) vm.runInContext(`(function(){${code}\n})()`, ctx);
  return {
    requests,
    window,
    bannerShown: () => elements["cookie-banner"].style.display !== "none",
    click: (id) => handlers[`${id}:click`](),
  };
}

const analytics = (requests) =>
  requests.filter((u) => /googletagmanager\.com|google-analytics|mc\.yandex/.test(u));

test("consent: no answer yet, nothing is loaded and the banner asks", () => {
  const page = loadPage(storage(undefined));
  assert.deepEqual(analytics(page.requests), []);
  assert.equal(page.window.dataLayer, undefined);
  assert.equal(page.bannerShown(), true);
});

test("consent: Decline loads nothing, now or on the next page", () => {
  const store = storage(undefined);
  const page = loadPage(store);
  page.click("cookie-decline");
  assert.deepEqual(analytics(page.requests), []);
  assert.equal(page.window.dataLayer, undefined);
  assert.equal(store.map.get("belun_consent"), "denied");

  const next = loadPage(store);
  assert.deepEqual(analytics(next.requests), []);
  assert.equal(next.bannerShown(), false);
});

test("consent: Accept loads GTM and Metrica once, with analytics storage granted", () => {
  const store = storage(undefined);
  const page = loadPage(store);
  page.click("cookie-accept");
  page.click("cookie-accept");
  assert.deepEqual(page.requests, [
    "https://www.googletagmanager.com/gtm.js?id=GTM-TEST",
    "https://mc.yandex.ru/metrika/tag.js?id=1",
  ]);
  const [consent, start] = page.window.dataLayer;
  // JSON round trip: the objects come from another realm (the vm context).
  assert.deepEqual(JSON.parse(JSON.stringify([...consent])), [
    "consent",
    "default",
    {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    },
  ]);
  assert.equal(start.event, "gtm.js");
  assert.equal(store.map.get("belun_consent"), "granted");

  const next = loadPage(store);
  assert.equal(analytics(next.requests).length, 2);
  assert.equal(next.bannerShown(), false);
});

test("consent: blocked storage loads nothing until Accept, for this page only", () => {
  const page = loadPage(storage(undefined, true));
  assert.deepEqual(analytics(page.requests), []);
  assert.equal(page.bannerShown(), true);
  page.click("cookie-accept");
  assert.equal(analytics(page.requests).length, 2);
});

test("consent: no GTM noscript iframe and no consent-mode ping in the head", () => {
  const src = readFileSync(join(COMPONENTS, "GTM.astro"), "utf8");
  assert.ok(!/ns\.html/.test(src), "the noscript iframe loads GTM without consent");
  // The only script source is inside the function that runs after consent.
  const body = inlineScript("GTM.astro");
  const loader = body.indexOf("window.belunLoadGTM = function");
  assert.ok(loader >= 0);
  assert.ok(body.indexOf("googletagmanager.com") > loader);
});
