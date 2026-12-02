// @ts-check
/**
 * Pure helpers for the "Embed on your site" widgets: the widget URL, the link
 * back to the full tool page and the HTML snippet a site owner pastes.
 *
 * Plain JS (with JSDoc types) so the same module runs in the browser (the
 * Embed dialog on a tool page), in Astro at build time and in the node tests
 * (scripts/tests/embed-snippet.test.mjs) without a TypeScript step.
 */

export const SITE = "https://belun.app";

/** Widget themes: `auto` follows the visitor's OS setting. */
export const THEMES = /** @type {const} */ (["auto", "light", "dark"]);

export const MIN_HEIGHT = 200;
export const MAX_HEIGHT = 2000;
export const MIN_WIDTH = 240;
export const MAX_WIDTH = 1200;
/** Default `max-width` of a responsive (100 %) widget. */
export const RESPONSIVE_MAX_WIDTH = 640;

/** Type of the auto-height message the widget posts to its parent page. */
export const HEIGHT_MESSAGE = "belun:height";

/**
 * @typedef {"en" | "ru"} Lang
 * @typedef {"auto" | "light" | "dark"} Theme
 * @typedef {{ lang: string, category: string, slug: string }} ToolRef
 */

/** @param {string} lang */
const prefix = (lang) => (lang === "ru" ? "/ru" : "");

/**
 * Escapes text for an HTML attribute or element body.
 * @param {unknown} s
 */
export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** @param {unknown} theme @returns {Theme} */
export function normalizeTheme(theme) {
  return theme === "light" || theme === "dark" ? theme : "auto";
}

/**
 * Height in px, clamped to a sane range; anything unparsable gives `fallback`.
 * @param {unknown} value @param {number} fallback
 */
export function clampHeight(value, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, n));
}

/**
 * Width: `"100%"` (responsive, the default) or a whole number of px in range.
 * @param {unknown} value @returns {"100%" | number}
 */
export function normalizeWidth(value) {
  if (value === undefined || value === null || value === "" || value === "100%") return "100%";
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return "100%";
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, n));
}

/**
 * Path of the full tool page, e.g. `/ru/utility/stopwatch-timer/`.
 * @param {ToolRef} tool
 */
export function toolPath({ lang, category, slug }) {
  return `${prefix(lang)}/${category}/${slug}/`;
}

/**
 * Path of the widget page, e.g. `/embed/utility/stopwatch-timer/`.
 * @param {ToolRef} tool
 */
export function embedPath({ lang, category, slug }) {
  return `${prefix(lang)}/embed/${category}/${slug}/`;
}

/**
 * Query string of a widget URL: theme, padding and whatever state the tool itself
 * wants to carry over (`query`, e.g. the list of a prize wheel).
 * @param {{ theme?: unknown, compact?: boolean, query?: string }} opts
 */
export function embedParams({ theme, compact = false, query = "" }) {
  const params = new URLSearchParams({ theme: normalizeTheme(theme) });
  if (compact) params.set("compact", "1");
  for (const [key, value] of new URLSearchParams(query)) {
    if (key !== "theme" && key !== "compact") params.set(key, value);
  }
  return params;
}

/**
 * Absolute widget URL with its options.
 * @param {ToolRef & { theme?: unknown, compact?: boolean, query?: string, site?: string }} opts
 */
export function embedUrl({ site = SITE, theme, compact = false, query = "", ...tool }) {
  return `${site}${embedPath(tool)}?${embedParams({ theme, compact, query })}`;
}

/**
 * The link from inside the widget back to the full tool page. UTM-tagged so
 * analytics can tell widget clicks apart from other referrals.
 * @param {ToolRef & { site?: string }} opts
 */
export function widgetLinkUrl({ site = SITE, ...tool }) {
  const params = new URLSearchParams({
    utm_source: "embed",
    utm_medium: "widget",
    utm_campaign: tool.slug,
  });
  return `${site}${toolPath(tool)}?${params}`;
}

/**
 * Tiny resize listener for the host page: sets the iframe height from the
 * widget's `belun:height` messages. It accepts messages only from `origin` and
 * only for an iframe whose window sent them, and installs itself once however
 * many widgets a page has.
 * @param {string} [origin]
 */
export function autoHeightScript(origin = SITE) {
  const o = JSON.stringify(origin);
  return [
    "<script>",
    "if(!window.belunEmbedResize){window.belunEmbedResize=1;",
    'window.addEventListener("message",function(e){',
    `if(e.origin!==${o}||!e.data||e.data.type!==${JSON.stringify(HEIGHT_MESSAGE)})return;`,
    `var h=Math.ceil(Number(e.data.height));if(!(h>0&&h<=${MAX_HEIGHT * 2}))return;`,
    'var f=document.getElementsByTagName("iframe");',
    'for(var i=0;i<f.length;i++)if(f[i].contentWindow===e.source)f[i].style.height=h+"px"})}',
    "</script>",
  ].join("");
}

/**
 * Anchor text of the attribution link under the widget: tool name plus brand,
 * no extra keywords.
 * @param {string} lang @param {string} name
 */
export function attributionText(lang, name) {
  return lang === "ru" ? `${name} от belun.app` : `${name} by belun.app`;
}

/**
 * The HTML a site owner pastes.
 *
 * @param {ToolRef & {
 *   name: string,
 *   theme?: unknown,
 *   compact?: boolean,
 *   query?: string,
 *   width?: unknown,
 *   height?: unknown,
 *   defaultHeight?: number,
 *   autoHeight?: boolean,
 *   allow?: readonly string[],
 *   site?: string,
 * }} opts
 * @returns {string}
 */
export function buildSnippet({
  site = SITE,
  name,
  theme,
  compact = false,
  query = "",
  width,
  height,
  defaultHeight = 480,
  autoHeight = false,
  allow = [],
  ...tool
}) {
  const w = normalizeWidth(width);
  const h = clampHeight(height, clampHeight(defaultHeight, 480));
  const src = embedUrl({ site, theme, compact, query, ...tool });
  const title = `${name} — belun.app`;
  // HTML wants a whole number in the width attribute, so the responsive form
  // sets the width in CSS instead.
  const style =
    w === "100%" ? `width:100%;max-width:${RESPONSIVE_MAX_WIDTH}px;border:0` : "border:0";
  const attrs = [
    `src="${escapeHtml(src)}"`,
    `title="${escapeHtml(title)}"`,
    ...(w === "100%" ? [] : [`width="${w}"`]),
    `height="${h}"`,
    `style="${style}"`,
    'loading="lazy"',
  ];
  const features = [...new Set(allow)].filter((f) => /^[a-z-]+$/.test(f));
  if (features.length) attrs.push(`allow="${features.join("; ")}"`);

  // The attribution link under the iframe is optional for the site owner and is
  // rel="nofollow" on purpose. Google's link-spam policy names "keyword-rich,
  // hidden, or low-quality links embedded in widgets that are distributed across
  // various sites", and its 2016 "reminder about widget links" asks for nofollow
  // on them. So the anchor is just the tool name plus the brand, and the value of
  // the link is the visitors it brings and the mention, not link equity.
  const link = `<p style="font:12px sans-serif;margin:4px 0"><a href="${escapeHtml(
    `${site}${toolPath(tool)}`,
  )}" rel="nofollow">${escapeHtml(attributionText(tool.lang, name))}</a></p>`;

  const lines = [`<iframe ${attrs.join(" ")}></iframe>`, link];
  if (autoHeight) lines.push(autoHeightScript(site));
  return lines.join("\n");
}
