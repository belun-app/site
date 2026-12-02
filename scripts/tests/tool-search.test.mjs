// node --test "scripts/tests/*.test.mjs"
// The header search (apps/web/src/lib/tool-search.ts): case, «ё» and accents do not matter,
// «й» stays a letter of its own. The module has no imports, so its TypeScript is stripped
// and loaded as it is.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(ROOT, "apps/web/src/lib/tool-search.ts"), "utf8");
const { searchTools } = await import(
  `data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(source))}`
);

const tool = (u, n, d = "") => ({ u, n, c: "", d });
const TOOLS = [
  tool("/a/", "Café Menu Maker"),
  tool("/b/", "Йогурт calculator"),
  tool("/c/", "Иогурт planner"),
  tool("/d/", "Ёлка Builder"),
  tool("/e/", "Crème Brûlée Timer"),
];
const found = (q) => searchTools(TOOLS, q).map((t) => t.u);

test("tool search: accents and case do not matter", () => {
  assert.deepEqual(found("cafe"), ["/a/"]);
  assert.deepEqual(found("CAFÉ"), ["/a/"]);
  assert.deepEqual(found("creme brulee"), ["/e/"]);
});

test("tool search: «ё» is «е», but «й» is not «и»", () => {
  assert.deepEqual(found("елка"), ["/d/"]);
  assert.deepEqual(found("йогурт"), ["/b/"]);
  assert.deepEqual(found("иогурт"), ["/c/"]);
});
