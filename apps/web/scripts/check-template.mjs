#!/usr/bin/env node
/**
 * Release blocker: tool pages must not slide back into one boilerplate template.
 * On every tool page of the built site:
 *   1. no dash tail of the H1 or <title> that is only advertising
 *      ("— Free, Instant, In Your Browser", «— бесплатно, без регистрации»);
 *   2. no sentence of the description that is only advertising ("Free, no signup.");
 *   3. no HowTo or FAQPage markup;
 *   4. privacy is said exactly once: in the intro or in the processing line;
 *   5. no HTML comments (strip-comments.mjs runs before);
 *   6. every one of these texts is found (a layout change must not switch a rule off).
 *
 * Usage: node apps/web/scripts/check-template.mjs [dist-dir]   (exit 1 on any hit)
 * Runs after `pnpm --filter @belun/web build`.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { saysLocal } from "../src/lib/says-local.mjs";
import { stripComments } from "./strip-comments.mjs";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");

// Phrases of advertising; a text is an ad when nothing is left without them.
const PHRASES = [
  "100%",
  "fast",
  "secure",
  "easy",
  "simple",
  "quick",
  "no login",
  "free forever",
  "free online",
  "for free",
  "free",
  "instantly",
  "instant",
  "private",
  "privately",
  "no uploads?(?: needed)?",
  "no sign[- ]?ups?(?: required| needed)?",
  "no registration",
  "no account",
  "no install",
  "no watermarks?",
  "no limits?",
  "no ads",
  "no download",
  "(?:that )?runs?(?: entirely| locally| fully)?",
  "works?",
  "entirely",
  "locally",
  "in (?:your|the) browser",
  "on your device",
  "nothing (?:is )?(?:uploaded|stored|sent)",
  "no data (?:is )?sent to (?:a|any) server",
  "your data never leaves your device",
  "online",
  "tool",
  "and",
  "бесплатно навсегда",
  "бесплатно",
  "бесплатн(?:ый|ая|ое|ые)",
  "навсегда",
  "мгновенно",
  "быстро",
  "удобно",
  "просто",
  "безопасно",
  "конфиденциально",
  "приватно",
  "без загрузки(?: файлов)?(?: на сервер)?",
  "без регистрации",
  "и регистрации",
  "без водяных знаков",
  "без рекламы",
  "без лимитов",
  "без установки",
  "прямо",
  "полностью",
  "всё",
  "работает",
  "в браузере",
  "онлайн(?:-инструмент)?",
  "инструмент",
  "и",
  "на сервер",
].map((p) => new RegExp(`(?<![\\p{L}\\d])${p}(?![\\p{L}\\d])`, "giu"));

export function isAd(text) {
  let t = text;
  if (!/[\p{L}]/u.test(t)) return false;
  for (const p of PHRASES) t = t.replace(p, " ");
  return !/[\p{L}\d]/u.test(t);
}

/** Problems of one page. `h1`, `title`, `description`, `intro` are plain text. */
export function problems({ h1, title, description, intro, processing, html }) {
  const out = [];
  for (const [name, text] of [
    ["h1", h1],
    ["title", title.replace(/ \| belun\.app$/, "")],
  ])
    for (const tail of text.split(/\s[—–|-]\s|:\s/).slice(1))
      if (isAd(tail)) out.push(`${name} has an advertising tail: "${tail}"`);
  for (const s of description.split(/(?<=[.!?])\s+/)) {
    const bad = [s, ...s.split(/\s[—–]\s/).slice(1)].find(isAd);
    if (bad) out.push(`description has advertising: "${bad}"`);
  }
  const markup = html.match(/"@type":\s*"(HowTo|FAQPage)"/)?.[1];
  if (markup) out.push(`${markup} markup`);
  if (LOCAL_LINE.test(processing) && saysLocal(intro)) out.push("privacy is said twice");
  if (!processing && !saysLocal(intro)) out.push("privacy is not said at all");
  const left = stripComments(html).removed;
  if (left.length) out.push(`HTML comment left: ${left[0].slice(0, 60)}`);
  for (const [name, text] of Object.entries({ h1, title, description, intro }))
    if (!text) out.push(`${name} not found`);
  return out;
}

/** The sentence of a tool that uses no network (src/data/tool-processing.ts). */
const LOCAL_LINE = /locally in your browser|локально в браузере/;

const plain = (s) =>
  (s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

function readPage(html) {
  const pick = (re) => plain(html.match(re)?.[1]);
  return {
    h1: pick(/<h1[^>]*>([\s\S]*?)<\/h1>/),
    title: pick(/<title>([\s\S]*?)<\/title>/),
    description: pick(/<meta name="description" content="([^"]*)"/),
    intro: pick(/<p[^>]*data-intro[^>]*>([\s\S]*?)<\/p>/),
    processing: pick(/data-processing[^>]*>([\s\S]*?)<\/p>/),
    html,
  };
}

function* toolPages(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "embed" && e.name !== "_astro") yield* toolPages(p);
    } else if (e.name === "index.html") {
      const html = readFileSync(p, "utf8");
      if (html.includes('"SoftwareApplication"') || html.includes('"WebApplication"'))
        if (/<section[^>]+data-tool/.test(html)) yield [p, html];
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dist = process.argv[2] ?? DIST;
  let pages = 0;
  let hits = 0;
  for (const [file, html] of toolPages(dist)) {
    pages++;
    for (const p of problems(readPage(html))) {
      hits++;
      console.error(
        `check-template: /${relative(dist, file).split(sep).slice(0, -1).join("/")}/: ${p}`,
      );
    }
  }
  console.log(`check-template: ${pages} tool pages, ${hits} problem(s)`);
  process.exit(hits || !pages ? 1 : 0);
}
