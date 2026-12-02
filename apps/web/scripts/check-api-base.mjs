#!/usr/bin/env node
/**
 * Release blocker: the built site must talk to the production API, and the build must
 * not depend on files that are not in git.
 *
 * A build from a clean checkout once had no gitignored .env file, so PUBLIC_API_URL was
 * empty, the code fell back to http://localhost:3001, and dns-lookup, grammar-checker and
 * webhook-tester could not reach the API on the live site. Each of these rules would have
 * stopped that:
 *
 *   1. no script in dist contains a URL of this machine (localhost, 127.x, 0.0.0.0, [::1]);
 *   2. the production API address is in the build;
 *   3. src reads no environment variable except Vite's own (DEV, PROD, MODE, SSR,
 *      BASE_URL, SITE): the rest come from .env files, which a clean checkout does not have;
 *   4. code that calls /api/ takes the address from src/lib/api-base.ts.
 *
 * Usage: node apps/web/scripts/check-api-base.mjs [dist-dir]   (exit 1 on any hit)
 * Runs after `pnpm --filter @belun/web build` and again right before an upload.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");

export const API_ORIGIN = "https://api.belun.app";
const API_LIB = "lib/api-base";
const BUILT_IN = new Set(["DEV", "PROD", "MODE", "SSR", "BASE_URL", "SITE"]);
const LOOPBACK =
  /(?:https?|wss?):\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?![\w.-])[^"'`\s<>)\\]{0,40}/gi;
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const ENV_READ = /import\.meta\.env\??(?:\.(\w+)|\[\s*["'`](\w+)["'`]\s*\])/g;
const API_CALL = /["'`}]\/api\/(?:dns|grammar-check|webhook)\b/;

/** URLs of the developer's machine in a piece of code. */
export function loopbackUrls(code) {
  return [...new Set(code.match(LOOPBACK) ?? [])];
}

/** The executable inline scripts of a page (JSON-LD and other data are not code). */
export function inlineScripts(html) {
  return [...html.matchAll(SCRIPT)]
    .filter(([, attrs, body]) => {
      const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase();
      return body.trim() && (!type || type === "module" || type.endsWith("javascript"));
    })
    .map((m) => m[2]);
}

/** Environment variables a source reads that only an untracked .env file can define. */
export function envReads(source) {
  const names = [...source.matchAll(ENV_READ)].map((m) => m[1] ?? m[2]);
  return [...new Set(names.filter((n) => !BUILT_IN.has(n)))];
}

/** Problems of one source file; `rel` is its path inside src, with forward slashes. */
export function sourceErrors(rel, text) {
  const errors = [];
  const env = envReads(text);
  if (env.length)
    errors.push(
      `src/${rel} reads ${short(env)} from an untracked .env file: make it a constant, see src/${API_LIB}.ts`,
    );
  if (rel === `${API_LIB}.ts`) return errors;
  // Page texts may show localhost examples; code may not call it.
  if (!rel.endsWith(".astro")) {
    const bad = loopbackUrls(text);
    if (bad.length) errors.push(`src/${rel}: ${short(bad)}: use API_BASE of src/${API_LIB}.ts`);
    if (API_CALL.test(text) && !text.includes(API_LIB))
      errors.push(`src/${rel} calls /api/ without API_BASE of src/${API_LIB}.ts`);
  }
  return errors;
}

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

const short = (list) => list.slice(0, 5).join(", ");
const slashes = (p) => p.replaceAll("\\", "/");

export function checkDist(dist) {
  const errors = [];
  let files = 0;
  let apiFiles = 0;
  for (const p of walk(dist)) {
    const js = /\.m?js$/.test(p);
    if (!js && !p.endsWith(".html")) continue;
    files++;
    const text = readFileSync(p, "utf8");
    const code = js ? text : inlineScripts(text).join("\n");
    const bad = loopbackUrls(code);
    if (bad.length)
      errors.push(`dist/${slashes(relative(dist, p))} calls this machine: ${short(bad)}`);
    if (code.includes(API_ORIGIN)) apiFiles++;
  }
  if (!files) errors.push(`${dist}: nothing is built there`);
  else if (!apiFiles) errors.push(`no script in dist contains ${API_ORIGIN}`);
  return { errors, files, apiFiles };
}

export function checkSource(src) {
  const errors = [];
  for (const p of walk(src))
    if (/\.(ts|tsx|mts|js|mjs|astro)$/.test(p))
      errors.push(...sourceErrors(slashes(relative(src, p)), readFileSync(p, "utf8")));
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? join(WEB, "dist");
  if (!existsSync(dist)) {
    console.error(`check-api-base: ${dist} does not exist`);
    process.exit(1);
  }
  const d = checkDist(dist);
  const errors = [...d.errors, ...checkSource(join(WEB, "src"))];
  for (const e of errors) console.error(`✗ ${e}`);
  console.log(
    errors.length
      ? `check-api-base: ${errors.length} problem(s)`
      : `check-api-base: OK, ${d.files} files, ${d.apiFiles} with ${API_ORIGIN}, none call this machine`,
  );
  process.exit(errors.length ? 1 : 0);
}
