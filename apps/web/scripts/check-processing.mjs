#!/usr/bin/env node
/**
 * Checks that every tool's processing sentence (src/data/tool-processing.ts)
 * tells the truth about the network.
 *
 * For each tool slug in src/data/categories.ts it scans the tool's own code —
 * src/tools/{slug}/**, packages/tool-engines/src/** files and folders named
 * {slug}, and the tool pages src/pages/**\/{slug}.astro — for network use:
 * fetch(, XMLHttpRequest, WebSocket, EventSource, sendBeacon, importScripts,
 * injected <script> tags, CDN URLs and the browser speech services (which send
 * audio or text to the browser vendor). Comments are stripped first.
 *
 * - ERROR: the code uses the network but the sentence is a local-only one.
 * - WARN:  the sentence describes a network call but no network code was found.
 * - ERROR: a tool with a network sentence is missing from src/data/off-device.ts
 *          (the page /privacy/server/), or that file lists a tool that has none.
 *
 * Usage: node apps/web/scripts/check-processing.mjs   (exit 1 on any ERROR)
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = join(WEB, "..", "..");
const ENGINES = join(REPO, "packages", "tool-engines", "src");

const NETWORK = [
  [/\bfetch\s*\(/, "fetch()"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bnew\s+WebSocket\b/, "WebSocket"],
  [/\bnew\s+EventSource\b/, "EventSource"],
  [/\bsendBeacon\s*\(/, "sendBeacon"],
  [/\bimportScripts\s*\(/, "importScripts"],
  [/createElement\(\s*["'`]script["'`]\s*\)/, "injected <script>"],
  [/https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)/, "CDN URL"],
  [/\b(webkit)?SpeechRecognition\b/, "speech recognition service"],
  [/\bspeechSynthesis\b/, "speech synthesis (network voices)"],
];

function walk(dir, out = []) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Remove // and /* *\/ comments (good enough for a lint, strings are rare here). */
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const catalog = readFileSync(join(WEB, "src", "data", "categories.ts"), "utf-8");
const englishPart = catalog.split("export const categoriesRu")[0];
const slugs = [...englishPart.matchAll(/^ {8}slug: "([^"]+)"/gm)].map((m) => m[1]);

const processing = readFileSync(join(WEB, "src", "data", "tool-processing.ts"), "utf-8");
const networkEntries = new Set(
  [...processing.matchAll(/^ {2}"?([a-z0-9-]+)"?: \{\s*\n\s*net: \{/gm)].map((m) => m[1]),
);

const engineFiles = walk(ENGINES).filter((f) => /\.(ts|js|mjs)$/.test(f));
const toolFiles = walk(join(WEB, "src", "tools"));
const pageFiles = walk(join(WEB, "src", "pages")).filter((f) => f.endsWith(".astro"));

let errors = 0;
let warnings = 0;
for (const slug of slugs) {
  const files = [
    ...toolFiles.filter((f) => relative(join(WEB, "src", "tools"), f).split(/[\\/]/)[0] === slug),
    ...engineFiles.filter(
      (f) => basename(f).replace(/\.(ts|js|mjs)$/, "") === slug || f.split(/[\\/]/).includes(slug),
    ),
    ...pageFiles.filter((f) => basename(f) === `${slug}.astro`),
  ];
  const hits = new Set();
  for (const f of files) {
    const src = stripComments(readFileSync(f, "utf-8"));
    for (const [re, label] of NETWORK) if (re.test(src)) hits.add(label);
  }
  const claimsNetwork = networkEntries.has(slug);
  if (hits.size > 0 && !claimsNetwork) {
    errors++;
    console.log(
      `ERROR ${slug}: code uses the network (${[...hits].join(", ")}) but its sentence says local-only`,
    );
  } else if (hits.size === 0 && claimsNetwork) {
    warnings++;
    console.log(`WARN  ${slug}: sentence describes a network call, no network code found`);
  } else if (claimsNetwork) {
    console.log(`ok    ${slug}: network (${[...hits].join(", ")}) and the sentence says so`);
  }
}

// The page that lists everything sent off the device must cover exactly these tools.
const offDevice = readFileSync(join(WEB, "src", "data", "off-device.ts"), "utf-8");
const listed = new Set([...offDevice.matchAll(/^\s+slug: "([a-z0-9-]+)",$/gm)].map((m) => m[1]));
for (const slug of networkEntries) {
  if (!listed.has(slug)) {
    errors++;
    console.log(`ERROR ${slug}: network sentence, but not listed in src/data/off-device.ts`);
  }
}
for (const slug of listed) {
  if (!networkEntries.has(slug)) {
    errors++;
    console.log(`ERROR ${slug}: listed in src/data/off-device.ts without a network sentence`);
  }
}

console.log(
  `\n${slugs.length} tools checked, ${networkEntries.size} with a network sentence: ${errors} error(s), ${warnings} warning(s)`,
);
process.exit(errors > 0 ? 1 : 0);
