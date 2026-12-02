#!/usr/bin/env node
/**
 * Release blocker: no invented first-person experience anywhere on the built site.
 *
 * The site's author is a real, named person, so a made-up memory ("I once
 * watched…", «однажды я видел…») is a false statement in his name. This scans
 * the visible text of every page in dist — tool pages, FAQ answers, hubs,
 * articles — sentence by sentence.
 *
 * Not flagged: questions (sentences ending in "?", and every FAQ question in
 * <dt>), i.e. the reader's voice ("Should I use…?", «Как мне…?»), and form
 * controls (labels, options, buttons) such as "I am paid".
 *
 * Patterns: first-person anecdotes and claims of personal experience, in English
 * and Russian (EN and RU below).
 *
 * Usage: node apps/web/scripts/check-experience.mjs [dist-dir]   (exit 1 on any hit)
 * Runs automatically after `pnpm --filter @belun/web build`.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = process.argv[2] ?? join(WEB, "dist");

const EN = [
  /\bI once\b/i,
  /\bI(?:'ve|’ve| have) (?:seen|watched|used|tried|had|lost|done|spent|made|been|shipped|learned)\b/,
  /\bwhen I was\b/i,
  /\ba friend of mine\b/i,
  /\bmy (?:friend|friends|colleague|colleagues|wife|husband|son|daughter|kids|students|client|clients|boss|team)\b/i,
  /\bI remember\b/i,
  /\bin my experience\b/i,
  /\bI (?:tested|noticed|spent|watched|saw|learned|used|tried|had|was|found|kept|shipped|lost|made|wrote|built)\b/,
  /\bwe once\b/i,
  /\bI still don['’]t know\b/i,
];
const RU = [
  /(?<![а-яё])однажды я(?![а-яё])/iu,
  /(?<![а-яё])я (?:видел|видела|заметил|заметила|помню|как-то|однажды|сам|сама|потратил|потратила)(?![а-яё])/iu,
  /(?<![а-яё])я [а-яё]{2,}(?:ал|ял|ел|ил|ыл|ул|ол)[аи]?(?![а-яё])/iu,
  /(?<![а-яё])мо(?:й|я|и) (?:друг|подруга|коллега|коллеги|студенты|ученики|клиент|клиенты|жена|муж|сын|дочь|начальник)(?![а-яё])/iu,
  /(?<![а-яё])у меня (?:был|была|было|были)(?![а-яё])/iu,
  /(?<![а-яё])по моему опыту(?![а-яё])/iu,
  /(?<![а-яё])на моей практике(?![а-яё])/iu,
  /(?<![а-яё])когда я был(?:а)?(?![а-яё])/iu,
];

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
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function visibleSentences(html) {
  const body = (html.match(/<body[\s\S]*<\/body>/i) ?? [html])[0];
  const text = decode(
    body
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<(dt|label|option|button|select|textarea)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|li|dd|h[1-6]|td|th|div|section)>/gi, " \n")
      .replace(/<[^>]+>/g, " "),
  );
  const head = decode(
    [...html.matchAll(/<meta (?:name="description"|property="og:description") content="([^"]*)"/g)]
      .map((m) => m[1])
      .join(" \n"),
  );
  const title = decode((html.match(/<title>([^<]*)<\/title>/) ?? ["", ""])[1]);
  return `${title}\n${head}\n${text}`
    .split("\n")
    .flatMap((block) => block.split(/(?<=[.!?…])\s+/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 0 && !s.endsWith("?"));
}

const hits = [];
let pages = 0;
for (const file of walk(DIST)) {
  const page = `/${relative(DIST, dirname(file)).split(sep).join("/")}/`.replace(/^\/\/$/, "/");
  pages++;
  for (const s of visibleSentences(readFileSync(file, "utf-8"))) {
    for (const re of [...EN, ...RU]) {
      const m = s.match(re);
      if (m) {
        hits.push(`${page}: "${m[0]}" in: ${s.slice(0, 160)}`);
        break;
      }
    }
  }
}

for (const h of hits) console.log(`ERROR ${h}`);
console.log(
  `check-experience: scanned ${pages} pages, ${hits.length} first-person experience hit(s)`,
);
process.exit(hits.length ? 1 : 0);
