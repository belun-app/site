#!/usr/bin/env node
/**
 * Builds dist/sw.js from src/sw/routes.mjs (pure rules, unit-tested) and src/sw/sw.js
 * (the Cache API glue). The two files are pasted into one classic script (module
 * service workers are not supported by every browser the site serves), `export`
 * keywords dropped, and SHELL_VERSION defined as a hash of the code and the built
 * offline pages: the browser installs a new worker only when one of them changed,
 * and that worker re-caches the shell. Page and asset caches survive the update.
 *
 * Kill switch: with src/sw/switch.json { "off": true } the worker is src/sw/off.js,
 * which deletes the site's caches and unregisters itself.
 *
 * Runs from the astro.config.ts integration after `astro build`; by hand:
 *   node apps/web/scripts/build-sw.mjs [dist-dir]
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(WEB, "src", "sw");

/**
 * @param {{ routes: string, sw: string, version: string }} src
 * @returns {string} the worker script
 */
export function assembleSw({ routes, sw, version }) {
  const rules = routes.replace(/^export (?=(?:async )?function |const |let |class )/gm, "");
  if (/^\s*(?:export|import)\b/m.test(rules) || /^\s*(?:export|import)\b/m.test(sw))
    throw new Error("build-sw: src/sw files must not import or re-export anything");
  return [
    "// belun.app service worker, built by apps/web/scripts/build-sw.mjs from src/sw/.",
    "(() => {",
    '"use strict";',
    `const SHELL_VERSION = ${JSON.stringify(version)};`,
    rules,
    sw,
    "})();",
    "",
  ].join("\n");
}

/** The kill-switch worker (src/sw/off.js), ready to serve. */
export function assembleOffSw(off = readFileSync(join(SRC, "off.js"), "utf8")) {
  return `// belun.app service worker: KILL SWITCH ON (src/sw/switch.json).\n${off}`;
}

/** Whether src/sw/switch.json turns the worker off. */
export function swSwitchedOff() {
  return JSON.parse(readFileSync(join(SRC, "switch.json"), "utf8")).off === true;
}

/** @param {string} dist built site directory @returns {string} the version, or "off" */
export function writeServiceWorker(dist) {
  if (swSwitchedOff()) {
    writeFileSync(join(dist, "sw.js"), assembleOffSw());
    return "off";
  }
  const routes = readFileSync(join(SRC, "routes.mjs"), "utf8");
  const sw = readFileSync(join(SRC, "sw.js"), "utf8");
  const hash = createHash("sha256").update(routes).update(sw);
  for (const page of ["offline/index.html", "ru/offline/index.html"]) {
    const file = join(dist, page);
    if (!existsSync(file)) throw new Error(`build-sw: ${page} missing from the build`);
    hash.update(readFileSync(file));
  }
  const version = hash.digest("hex").slice(0, 12);
  writeFileSync(join(dist, "sw.js"), assembleSw({ routes, sw, version }));
  return version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] ?? join(WEB, "dist");
  console.log(`sw.js written, shell ${writeServiceWorker(dist)}`);
}
