// node --test "scripts/tests/*.test.mjs"
// The mass-page template check of the build (apps/web/scripts/check-template.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { isAd, problems } from "../../apps/web/scripts/check-template.mjs";
import { saysLocal } from "../../apps/web/src/lib/says-local.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const page = {
  h1: "CSV to JSON Converter",
  title: "CSV to JSON Converter | belun.app",
  description: "Convert CSV text to a JSON array.",
  intro: "Paste a table.",
  processing: "Your input is converted locally in your browser and never sent to a server.",
  html: "",
};

test("advertising only is found, descriptions of the tool are not", () => {
  for (const s of [
    "Free, Instant, In Your Browser",
    "Free Online Tool",
    "бесплатно и мгновенно в браузере",
    "Free, no signup.",
    "Бесплатно, без регистрации.",
    "Fast, Free, Secure",
    "100% Free",
    "бесплатно, быстро",
    "No sign up",
  ])
    assert.equal(isAd(s), true, s);
  for (const s of [
    "Length, Weight, Temperature & Volume",
    "Record Your Screen in the Browser",
    "Free BPM Click with Tap Tempo",
    "JPG, PNG, WebP",
    "онлайн с расчётом НДФЛ",
    "160 currencies",
    "",
  ])
    assert.equal(isAd(s), false, s);
});

test("every rule reports, a clean page does not", () => {
  assert.deepEqual(problems(page), []);
  const bad = {
    ...page,
    h1: "CSV to JSON Converter — Free, Instant",
    title: "CSV to JSON — Free Online Tool | belun.app",
    description: "Convert CSV. Free, no signup.",
    intro: "Nothing is uploaded, it runs in your browser.",
    html: '{"@type":"HowTo"}',
  };
  assert.equal(problems(bad).length, 5);
  const ad = (over) => problems({ ...page, ...over }).length;
  assert.equal(ad({ h1: "CSV to JSON - Free Online Tool" }), 1);
  assert.equal(ad({ title: "CSV to JSON: Free Online Tool | belun.app" }), 1);
  assert.equal(
    ad({ description: "See the preview live — free, no signup, runs in your browser." }),
    1,
  );
  assert.equal(ad({ processing: "" }), 1);
  assert.equal(ad({ processing: "", intro: "Nothing you type is uploaded." }), 0);
  assert.equal(ad({ h1: "" }), 1);
  assert.equal(ad({ html: '{"@type": "HowTo"}' }), 1);
  assert.equal(ad({ html: '{"@type":"FAQPage"}' }), 1);
});

test("the build runs the check", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "apps/web/package.json"), "utf8"));
  assert.match(pkg.scripts.build, /&& node scripts\/check-template\.mjs/);
});

test("only a real statement counts as privacy", () => {
  for (const t of [
    "Your files are never uploaded.",
    "Nothing is uploaded — the rotation happens on your own device.",
    "so your image is never uploaded to a server",
    "all without sending your document anywhere",
    "so your colors stay private",
    "токен никуда не отправляется",
    "файлы не покидают ваш компьютер",
    "It isn't sent anywhere.",
    "no data is ever sent to a server",
    "no dates are sent anywhere",
    "the file never travels to a server",
    "Данные не загружаются — генерация на устройстве.",
    "на сервер он не уходит",
  ])
    assert.equal(saysLocal(t), true, t);
  for (const t of [
    "The test opens your camera in the browser.",
    "It keeps time in the browser using the Web Audio clock.",
    "Everything runs in your browser.",
    "Всё считается в браузере.",
    "Ничего не нужно скачивать, и звуковой файл не загружается.",
    "The picture stays on your screen.",
    "Часы идут, даже если вкладка ушла в фон.",
    "Файл не загружается, если он больше 50 МБ?",
  ])
    assert.equal(saysLocal(t), false, t);
});
