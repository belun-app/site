#!/usr/bin/env node
/**
 * Title / meta-description length lint over the built site.
 *
 * Google cuts titles at ~600px (≈60 characters) and descriptions at ~920px
 * (≈155 characters); a description under ~70 characters is usually replaced by
 * a snippet Google picks itself. Every indexable page (EN + RU) must fit:
 *
 *   title        ≤ 60 characters
 *   description  70–155 characters
 *
 * Usage: node apps/web/scripts/check-meta.mjs [dist-dir] [--json]
 * Exits 1 when any page is out of range.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const DIST = args.find((a) => !a.startsWith("--")) ?? join(WEB_ROOT, "dist");
const asJson = args.includes("--json");

export const TITLE_MAX = 60;
export const DESC_MIN = 70;
export const DESC_MAX = 155;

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
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const rows = [];
for (const file of walk(DIST)) {
  const html = readFileSync(file, "utf-8");
  if (/<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
  const title = decode(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").trim();
  const desc = decode(/<meta name="description" content="([^"]*)"/i.exec(html)?.[1] ?? "").trim();
  const url = `/${relative(DIST, dirname(file)).split(sep).join("/")}/`.replace(/^\/\/$/, "/");
  const problems = [];
  if (!title) problems.push("title missing");
  else if (title.length > TITLE_MAX) problems.push(`title ${title.length} > ${TITLE_MAX}`);
  if (!desc) problems.push("description missing");
  else if (desc.length > DESC_MAX) problems.push(`description ${desc.length} > ${DESC_MAX}`);
  else if (desc.length < DESC_MIN) problems.push(`description ${desc.length} < ${DESC_MIN}`);
  if (problems.length) rows.push({ url, title, desc, problems });
}

rows.sort((a, b) => a.url.localeCompare(b.url));

if (asJson) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  for (const r of rows) {
    console.log(`${r.url}  [${r.problems.join("; ")}]`);
    if (r.problems.some((p) => p.startsWith("title")))
      console.log(`   T(${r.title.length}): ${r.title}`);
    if (r.problems.some((p) => p.startsWith("description")))
      console.log(`   D(${r.desc.length}): ${r.desc}`);
  }
  const count = (re) => rows.filter((r) => r.problems.some((p) => re.test(p))).length;
  console.log(
    `\n${rows.length} page(s) with violations — long titles: ${count(/^title \d/)}, long descriptions: ${count(/> 155/)}, short descriptions: ${count(/< 70/)}, missing: ${count(/missing/)}`,
  );
}
process.exit(rows.length ? 1 : 0);
