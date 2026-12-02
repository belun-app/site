#!/usr/bin/env node
/**
 * Removes HTML comments from the built pages. Comments in .astro files are notes for the
 * developer, but Astro ships them in the HTML unless they are removed.
 *
 * Only comments between tags go. Text inside <script>, <style>, <pre>, <textarea>,
 * attribute values (placeholders with sample HTML) and Astro's own markers stay.
 *
 * Usage: node apps/web/scripts/strip-comments.mjs [dist-dir]
 * Runs in `pnpm --filter @belun/web build`, before the checks; check-template.mjs fails
 * when a comment is left.
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAW = /^<(script|style|pre|textarea|title)\b/i;

/** Index just after the tag that starts at `i` (quotes in attributes are respected). */
function tagEnd(html, i) {
  let quote = null;
  for (let k = i + 1; k < html.length; k++) {
    const c = html[k];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return k + 1;
  }
  return html.length;
}

/** @returns {{html: string, removed: string[]}} */
export function stripComments(html) {
  const out = [];
  const removed = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      out.push(html.slice(i));
      break;
    }
    out.push(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const e = html.indexOf("-->", lt + 4);
      const end = e < 0 ? html.length : e + 3;
      const c = html.slice(lt, end);
      if (/^<!--\s*(?:astro:|\[if\b)/.test(c)) out.push(c);
      else removed.push(c);
      i = end;
      continue;
    }
    if (!/[a-z!/]/i.test(html[lt + 1] ?? "")) {
      out.push("<");
      i = lt + 1;
      continue;
    }
    let end = tagEnd(html, lt);
    const raw = html.slice(lt, lt + 12).match(RAW)?.[1];
    if (raw) {
      const close = new RegExp(`</${raw}\\s*>`, "i").exec(html.slice(end));
      end = close ? end + close.index + close[0].length : html.length;
    }
    out.push(html.slice(lt, end));
    i = end;
  }
  return { html: out.join(""), removed };
}

function* htmlFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(p);
    else if (e.name.endsWith(".html")) yield p;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dist = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  let files = 0;
  let comments = 0;
  for (const f of htmlFiles(dist)) {
    const before = readFileSync(f, "utf8");
    const { html, removed } = stripComments(before);
    if (!removed.length) continue;
    writeFileSync(f, html);
    files++;
    comments += removed.length;
  }
  console.log(`strip-comments: ${comments} comments removed from ${files} pages`);
}
