#!/usr/bin/env node
/**
 * Structured-data, hreflang and sitemap lint over the built site.
 *
 *  1. Every `<script type="application/ld+json">` parses as JSON and has @type.
 *  2. RU pages carry no English in user-facing JSON-LD strings (template text
 *     such as "How to use …" leaking into the Russian version).
 *  3. FAQPage questions are visible on the page (Google's structured-data rules:
 *     mark up only content the reader can see).
 *  4. Tool pages (WebApplication) carry `dateModified`.
 *  5. hreflang in <head> matches the sitemap's xhtml:link alternates exactly,
 *     and both include x-default.
 *  6. Every sitemap URL has <lastmod>; every indexable page is in the sitemap.
 *
 * Usage: node apps/web/scripts/check-seo.mjs [dist-dir]
 * Exit 1 on any failure.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = process.argv[2] ?? join(WEB_ROOT, "dist");
const SITE = "https://belun.app";

const failures = [];
const fail = (url, msg) => failures.push(`${url}  ${msg}`);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry === "index.html") out.push(full);
  }
  return out;
}

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, "&");
const norm = (s) => decode(s).replace(/\s+/g, " ").trim();

// Keys whose values are identifiers, URLs, dates or schema enums — not prose.
const TECHNICAL_KEYS = new Set([
  "@context",
  "@type",
  "@id",
  "url",
  "item",
  "urlTemplate",
  "query-input",
  "logo",
  "image",
  "datePublished",
  "dateModified",
  "price",
  "priceCurrency",
  "applicationCategory",
  "inLanguage",
  "mainEntityOfPage",
  "sameAs",
]);
const CYRILLIC = /[Ѐ-ӿ]/;
// A lone token such as "belun.app", "Base64", "JSON", "UUID v4" stays as is in RU.
const LATIN_OK = /^[\p{L}\p{N}.+#/&:()'’-]+(?: [\p{Lu}\p{N}][\p{L}\p{N}.+#/-]*)?$/u;
const ENGLISH_TEMPLATE = /\b(How to use|Home|Any \(runs|Free online tools)\b/;

function* strings(node, key = "") {
  if (typeof node === "string") yield [key, node];
  else if (Array.isArray(node)) for (const v of node) yield* strings(v, key);
  else if (node && typeof node === "object")
    for (const [k, v] of Object.entries(node)) yield* strings(v, k);
}

// ── sitemap ────────────────────────────────────────────────────────────────
const sitemap = new Map(); // url → { lastmod, links: Map(lang → href) }
for (const file of readdirSync(DIST).filter((f) => /^sitemap-\d+\.xml$/.test(f))) {
  const xml = readFileSync(join(DIST, file), "utf-8");
  for (const [, body] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(body)?.[1];
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(body)?.[1];
    const links = new Map();
    for (const [, lang, href] of body.matchAll(
      /<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g,
    ))
      links.set(lang, href);
    sitemap.set(loc, { lastmod, links });
  }
}
let missingLastmod = 0;
for (const [loc, entry] of sitemap) {
  if (!entry.lastmod) {
    missingLastmod++;
    fail(loc, "sitemap: no <lastmod>");
  }
  for (const lang of entry.links.keys())
    if (!["en", "ru", "x-default"].includes(lang)) fail(loc, `sitemap: hreflang "${lang}"`);
}

// ── pages ──────────────────────────────────────────────────────────────────
const stats = { pages: 0, jsonld: 0, types: {}, faqPages: 0, ruPages: 0 };
for (const file of walk(DIST)) {
  const html = readFileSync(file, "utf-8");
  const path = `/${relative(DIST, dirname(file)).split(sep).join("/")}/`.replace(/^\/\/$/, "/");
  const url = `${SITE}${path}`;
  const isRu = path.startsWith("/ru/");
  const noindex = /<meta name="robots" content="[^"]*noindex/i.test(html);
  stats.pages++;
  if (isRu) stats.ruPages++;

  const head = html.slice(0, html.indexOf("</head>"));
  const visible = norm(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );

  // 1–4: JSON-LD
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const [, raw] of blocks) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      fail(path, `JSON-LD does not parse: ${e.message}`);
      continue;
    }
    stats.jsonld++;
    const type = data["@type"];
    if (!type) fail(path, "JSON-LD without @type");
    stats.types[type] = (stats.types[type] ?? 0) + 1;

    if (isRu) {
      for (const [key, value] of strings(data)) {
        if (TECHNICAL_KEYS.has(key) || /^https?:\/\//.test(value) || /^\d{4}-\d\d-\d\d/.test(value))
          continue;
        // A template leftover is an English string; a Russian sentence may name a key such as Home.
        if (ENGLISH_TEMPLATE.test(value) && !CYRILLIC.test(value))
          fail(path, `RU JSON-LD ${type}.${key}: English template "${value}"`);
        else if (!CYRILLIC.test(value) && !LATIN_OK.test(value))
          fail(path, `RU JSON-LD ${type}.${key}: no Cyrillic "${value.slice(0, 80)}"`);
      }
    }
    if (type === "FAQPage") {
      stats.faqPages++;
      for (const q of data.mainEntity ?? []) {
        if (!visible.includes(norm(q.name)))
          fail(path, `FAQ question not visible on page: "${q.name.slice(0, 60)}"`);
      }
    }
    if (type === "WebApplication" && !data.dateModified)
      fail(path, "WebApplication without dateModified");
  }

  if (noindex || path === "/404/") continue;

  // 5: hreflang head vs sitemap
  const headLinks = new Map();
  for (const [, tag] of head.matchAll(/<link ([^>]*rel="alternate"[^>]*)>/g)) {
    const lang = /hreflang="([^"]+)"/.exec(tag)?.[1];
    const href = /href="([^"]+)"/.exec(tag)?.[1];
    if (lang && href) headLinks.set(lang, href);
  }
  const entry = sitemap.get(url);
  if (!entry) {
    fail(path, "indexable page missing from sitemap");
    continue;
  }
  if (!headLinks.has("x-default")) fail(path, "head: no x-default");
  const a = [...headLinks].sort().join(" ");
  const b = [...entry.links].sort().join(" ");
  if (headLinks.size > 1 && a !== b)
    fail(path, `hreflang mismatch\n   head:    ${a}\n   sitemap: ${b}`);
}

console.log(
  `Checked ${stats.pages} pages (${stats.ruPages} RU), ${stats.jsonld} JSON-LD blocks, ${sitemap.size} sitemap URLs (${missingLastmod} without lastmod).`,
);
console.log(
  `JSON-LD types: ${Object.entries(stats.types)
    .map(([t, n]) => `${t} ${n}`)
    .join(", ")}`,
);
if (failures.length === 0) {
  console.log("✅ JSON-LD, hreflang and sitemap checks passed");
  process.exit(0);
}
console.error(`❌ ${failures.length} problem(s):`);
for (const f of failures.slice(0, 200)) console.error(`   ${f}`);
if (failures.length > 200) console.error(`   … and ${failures.length - 200} more`);
process.exit(1);
