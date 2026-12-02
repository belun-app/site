// node --test "scripts/tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { stripComments } from "../../apps/web/scripts/strip-comments.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("comments between tags go", () => {
  const r = stripComments("<main><!-- keyword\n here --><p>a</p><!--x--></main>");
  assert.equal(r.html, "<main><p>a</p></main>");
  assert.equal(r.removed.length, 2);
});

test("comments that are content stay", () => {
  for (const html of [
    '<input placeholder="<!-- sample --> >" /><p>b</p>',
    "<textarea><!-- sample --></textarea>",
    "<pre><code><!-- x --></code></pre>",
    "<script>const a = '<!-- x -->';</script>",
    "<style>/* <!-- x --> */</style>",
    "<!doctype html><p>1 < 2 and 3 > 2</p>",
    "<div><!--astro:end--></div>",
    "<p>&lt;!-- escaped --&gt;</p>",
  ])
    assert.deepEqual(stripComments(html), { html, removed: [] }, html);
});

test("the build strips before it checks", () => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, "apps/web/package.json"), "utf8"));
  const at = (s) => scripts.build.indexOf(s);
  assert.ok(at("strip-comments.mjs") > at("astro.mjs build"));
  assert.ok(at("strip-comments.mjs") < at("check-experience.mjs"));
});
