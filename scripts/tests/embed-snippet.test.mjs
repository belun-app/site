// node --test "scripts/tests/*.test.mjs"
// Pure helpers of the embed widgets (apps/web/src/lib/embed-snippet.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  attributionText,
  autoHeightScript,
  buildSnippet,
  clampHeight,
  embedPath,
  embedUrl,
  escapeHtml,
  normalizeTheme,
  normalizeWidth,
  toolPath,
  widgetLinkUrl,
} from "../../apps/web/src/lib/embed-snippet.mjs";

const SW = { lang: "en", category: "utility", slug: "stopwatch-timer" };
const SW_RU = { ...SW, lang: "ru" };

test("embed: paths and URLs for both languages", () => {
  assert.equal(toolPath(SW), "/utility/stopwatch-timer/");
  assert.equal(toolPath(SW_RU), "/ru/utility/stopwatch-timer/");
  assert.equal(embedPath(SW), "/embed/utility/stopwatch-timer/");
  assert.equal(embedPath(SW_RU), "/ru/embed/utility/stopwatch-timer/");
  assert.equal(embedUrl(SW), "https://belun.app/embed/utility/stopwatch-timer/?theme=auto");
  assert.equal(
    embedUrl({ ...SW_RU, theme: "dark", compact: true }),
    "https://belun.app/ru/embed/utility/stopwatch-timer/?theme=dark&compact=1",
  );
  assert.equal(
    widgetLinkUrl(SW),
    "https://belun.app/utility/stopwatch-timer/?utm_source=embed&utm_medium=widget&utm_campaign=stopwatch-timer",
  );
  assert.ok(widgetLinkUrl(SW_RU).startsWith("https://belun.app/ru/utility/stopwatch-timer/?"));
});

test("embed: option normalisation", () => {
  assert.equal(normalizeTheme("dark"), "dark");
  assert.equal(normalizeTheme("light"), "light");
  assert.equal(normalizeTheme("neon"), "auto");
  assert.equal(normalizeTheme(undefined), "auto");
  assert.equal(clampHeight("420", 480), 420);
  assert.equal(clampHeight(50, 480), 200);
  assert.equal(clampHeight(99999, 480), 2000);
  assert.equal(clampHeight("abc", 480), 480);
  assert.equal(clampHeight(-5, 480), 480);
  assert.equal(normalizeWidth(undefined), "100%");
  assert.equal(normalizeWidth("100%"), "100%");
  assert.equal(normalizeWidth("480"), 480);
  assert.equal(normalizeWidth(10), 240);
  assert.equal(normalizeWidth(5000), 1200);
  assert.equal(normalizeWidth("wide"), "100%");
  assert.equal(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
});

test("embed: default snippet is a responsive iframe plus a nofollow brand link", () => {
  const html = buildSnippet({
    ...SW,
    name: "Stopwatch / Timer",
    defaultHeight: 420,
    allow: ["fullscreen", "screen-wake-lock"],
  });
  const [iframe, link, ...rest] = html.split("\n");
  assert.equal(rest.length, 0, "no script without auto-height");
  assert.equal(
    iframe,
    '<iframe src="https://belun.app/embed/utility/stopwatch-timer/?theme=auto" title="Stopwatch / Timer — belun.app" height="420" style="width:100%;max-width:640px;border:0" loading="lazy" allow="fullscreen; screen-wake-lock"></iframe>',
  );
  assert.equal(
    link,
    '<p style="font:12px sans-serif;margin:4px 0"><a href="https://belun.app/utility/stopwatch-timer/" rel="nofollow">Stopwatch / Timer by belun.app</a></p>',
  );
});

test("embed: options change the snippet; no allow attribute when nothing is needed", () => {
  const html = buildSnippet({
    ...SW_RU,
    category: "math",
    slug: "grade-calculator",
    name: "Калькулятор оценок",
    theme: "dark",
    compact: true,
    width: "480",
    height: 610,
  });
  assert.match(
    html,
    /src="https:\/\/belun\.app\/ru\/embed\/math\/grade-calculator\/\?theme=dark&amp;compact=1"/,
  );
  assert.match(html, / width="480" height="610" style="border:0" /);
  assert.doesNotMatch(html, /allow=/);
  assert.match(
    html,
    /href="https:\/\/belun\.app\/ru\/math\/grade-calculator\/" rel="nofollow">Калькулятор оценок от belun\.app</,
  );
  assert.equal(attributionText("ru", "X"), "X от belun.app");
  assert.equal(attributionText("en", "X"), "X by belun.app");
});

test("embed: names and permissions cannot inject markup", () => {
  const html = buildSnippet({
    ...SW,
    name: `Evil"><script>alert(1)</script>`,
    allow: ["fullscreen", 'camera" onload="x', "fullscreen"],
  });
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /allow="fullscreen"/);
});

test("embed: auto-height script checks the origin, the message type and the sender", () => {
  const html = buildSnippet({ ...SW, name: "Stopwatch", autoHeight: true });
  const script = html.split("\n")[2];
  assert.equal(script, autoHeightScript());
  assert.match(script, /e\.origin!=="https:\/\/belun\.app"/);
  assert.match(script, /e\.data\.type!=="belun:height"/);
  assert.match(script, /contentWindow===e\.source/);
  assert.match(script, /window\.belunEmbedResize/);

  // Run it against a fake host page.
  const listeners = [];
  const frames = [
    { contentWindow: { id: 1 }, style: {} },
    { contentWindow: { id: 2 }, style: {} },
  ];
  const fakeWindow = { addEventListener: (type, fn) => listeners.push({ type, fn }) };
  const fakeDocument = { getElementsByTagName: () => frames };
  const body = script.replace(/^<script>|<\/script>$/g, "");
  new Function("window", "document", body)(fakeWindow, fakeDocument);
  new Function("window", "document", body)(fakeWindow, fakeDocument); // a second widget
  assert.equal(listeners.length, 1, "installs once");
  const fire = (data, origin = "https://belun.app", source = frames[1].contentWindow) =>
    listeners[0].fn({ origin, data, source });
  fire({ type: "belun:height", height: 512.3 });
  assert.equal(frames[1].style.height, "513px");
  assert.equal(frames[0].style.height, undefined);
  fire({ type: "belun:height", height: 900 }, "https://evil.example");
  fire({ type: "other", height: 900 });
  fire({ type: "belun:height", height: "1e9" });
  fire({ type: "belun:height", height: -1 });
  fire(null);
  assert.equal(frames[1].style.height, "513px");
});
