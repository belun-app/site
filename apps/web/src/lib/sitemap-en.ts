/**
 * English wording and engine-computed reference tables of the EN XML sitemap generator page.
 *
 * Labels marked `google` are quoted from the Sitemaps report help page
 * (https://support.google.com/webmasters/answer/7451001, read on 2026-11-24); the other names
 * are ours. Which error the checker finds and what becomes of it in the rebuilt file is not
 * typed by hand: every row but the 50 MB one has a broken sample that goes through the engine.
 */

import {
  MAX_URLS_PER_FILE,
  type SitemapCheckCode,
  type SitemapInput,
  escapeXml,
  generateSitemap,
  priorityForDepth,
} from "@belun/tool-engines/seo/xml-sitemap-generator";
import { type ErrorAfter, type ErrorSample, errorOutcome } from "./sitemap-errors";

const build = (o: Partial<SitemapInput>) =>
  generateSitemap({
    urls: "",
    baseUrl: "",
    lastmodMode: "none",
    lastmodValue: "",
    changefreq: "",
    priorityMode: "none",
    priorityValue: "",
    today: "2026-11-24",
    partner: "bing",
    ...o,
  });

/** Wording of the checker's report; `{value}` is the first offending value. */
export const AUDIT_EN: Record<SitemapCheckCode, { label: string; text: string; google?: true }> = {
  "empty-file": { label: "Empty file", text: "there is nothing in it" },
  ampersand: {
    label: "Parsing error",
    text: "unescaped ampersand: “{value}”. Inside the file it has to be &amp;",
    google: true,
  },
  "before-declaration": {
    label: "Leading whitespace",
    text: "something sits before the <?xml declaration. Google reads past blank lines, but any other text there is a parsing error",
    google: true,
  },
  "broken-xml": {
    label: "Parsing error",
    text: "an unclosed or stray tag, or markup that breaks off: “{value}”",
    google: true,
  },
  "undeclared-prefix": {
    label: "Parsing error",
    text: "the prefix of {value} is not declared in the root tag",
    google: true,
  },
  encoding: { label: "Not UTF-8", text: "the file is in another encoding: {value}" },
  root: {
    label: "Unsupported format",
    text: "expected urlset or sitemapindex, found {value}",
    google: true,
  },
  namespace: {
    label: "Incorrect namespace",
    text: "the xmlns value is missing or misspelled: {value}",
    google: true,
  },
  "unknown-tag": { label: "Unknown tag", text: "{value} does not belong here" },
  "duplicate-tag": {
    label: "Invalid XML: too many tags",
    text: "{value} is repeated inside one entry",
    google: true,
  },
  "missing-loc": { label: "Missing XML tag", text: "an entry {value} has no loc", google: true },
  "empty-tag": { label: "Invalid tag value", text: "{value} is empty", google: true },
  "nested-tag": { label: "Tag inside a tag", text: "there is another tag inside {value}" },
  "bad-url": {
    label: "Invalid URL",
    text: "“{value}” is not a full address with a protocol and no spaces",
    google: true,
  },
  location: {
    label: "URL not allowed",
    text: "{value} is outside the sitemap's own folder",
    google: true,
  },
  "long-url": { label: "URL too long", text: "2,048 characters or more: {value}" },
  "too-many-urls": {
    label: "Too many URLs",
    text: "more than 50,000 in one file: {value}",
    google: true,
  },
  "too-big": {
    label: "Sitemap file size error",
    text: "more than 50 MB uncompressed",
    google: true,
  },
  "too-many-sitemaps": {
    label: "Too many sitemaps",
    text: "the index lists more than 50,000: {value}",
    google: true,
  },
  "nested-index": {
    label: "Incorrect sitemap index format: Nested sitemap indexes",
    text: "{value} looks like another index",
    google: true,
  },
  "no-urls": { label: "Empty sitemap", text: "no entry has an address", google: true },
  "missing-attribute": {
    label: "Missing XML attribute",
    text: "{value} is missing from the tag",
    google: true,
  },
  "bad-attribute": {
    label: "Invalid attribute value",
    text: "{value} is not a language code Google accepts (en, en-GB, x-default)",
    google: true,
  },
  "ignored-tag": { label: "Tag Google ignores", text: "{value}; the new file leaves it out" },
  "ignored-text": { label: "Text outside the tags", text: "“{value}”" },
  "ignored-attribute": { label: "Attribute nobody reads", text: "{value}" },
  "bad-lastmod": {
    label: "Invalid date",
    text: "“{value}” is not a W3C date that exists",
    google: true,
  },
  "bad-priority": {
    label: "Invalid tag value",
    text: "priority “{value}” is not a number from 0.0 to 1.0",
    google: true,
  },
  "bad-changefreq": {
    label: "Invalid tag value",
    text: "changefreq “{value}” is not one of the seven values, all in lower case",
    google: true,
  },
  "duplicate-url": { label: "Repeated URL", text: "{value}" },
  fragment: { label: "Fragment in a URL", text: "{value}: crawlers drop everything after #" },
  insecure: { label: "http:// URLs", text: "{value}" },
  "mixed-host": {
    label: "URL not allowed",
    text: "more than one host in the file: {value}",
    google: true,
  },
  "future-lastmod": { label: "Date in the future", text: "{value}" },
  "same-lastmod": {
    label: "One date for the whole site",
    text: "every page says {value}, and Google stops trusting dates like that",
  },
  "too-many-images": { label: "More than 1,000 images on a page", text: "{value}" },
  "hreflang-return": {
    label: "hreflang without a return link",
    text: "{value} is missing, so Google drops the pair",
  },
};

const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const IMAGE = ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"';
const XHTML = ' xmlns:xhtml="http://www.w3.org/1999/xhtml"';
const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
const HOME = "<url><loc>https://example.com/</loc></url>";
const map = (body: string, attrs = "") => `${DECL}<urlset ${NS}${attrs}>${body}</urlset>`;
const index = (body: string) => `${DECL}<sitemapindex ${NS}>${body}</sitemapindex>`;
const item = (extra: string, attrs = "") =>
  map(`<url><loc>https://example.com/</loc>${extra}</url>`, attrs);
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i));
const version = (lang: string, href: string) =>
  `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`;

interface ErrorSource extends ErrorSample {
  /** Where the page shows another label than the checker's own for this code. */
  label?: string;
  cause: string;
  /** Fragment shown under the label; empty when it would be too long to show. */
  shown: string;
}

const ERROR_SOURCES: ErrorSource[] = [
  {
    code: "ampersand",
    cause: "The XML cannot be read. The usual culprit is a raw & in a URL with two parameters.",
    shown: "<loc>https://example.com/?id=1&p=2</loc>",
    sample: map("<url><loc>https://example.com/?id=1&p=2</loc></url>"),
  },
  {
    code: "undeclared-prefix",
    cause: "The same label, another reason: an extension tag whose xmlns is not declared.",
    shown: "<image:image>…",
    sample: item("<image:image><image:loc>https://example.com/1.jpg</image:loc></image:image>"),
  },
  {
    code: "before-declaration",
    cause:
      "A blank line or template output before the declaration. Google reads past whitespace; strict parsers do not.",
    shown: "\\n<?xml version=…",
    sample: `\n${map(HOME)}`,
  },
  {
    code: "root",
    cause: "The sitemap address serves something else, such as a 404 page or a login form.",
    shown: "<!doctype html>…",
    sample: "<!doctype html><html><body>404</body></html>",
  },
  {
    code: "namespace",
    cause: "The xmlns on the root tag is missing or misspelled. https instead of http is enough.",
    shown: "<urlset>",
    sample: `${DECL}<urlset>${HOME}</urlset>`,
  },
  {
    code: "bad-url",
    cause: "A relative path, a raw space, or an address without a protocol.",
    shown: "<loc>/pricing</loc>",
    sample: map(`${HOME}<url><loc>/pricing</loc></url>`),
  },
  {
    code: "bad-url",
    label: "Invalid URL in sitemap index file: incomplete URL",
    cause: "The same mistake inside an index: it has to list full addresses.",
    shown: "<sitemap><loc>/s1.xml</loc>",
    sample: index("<sitemap><loc>/s1.xml</loc></sitemap>"),
  },
  {
    code: "bad-lastmod",
    cause: "Not the W3C format, or a day the calendar does not have.",
    shown: "<lastmod>09/20/2026</lastmod>",
    sample: item("<lastmod>09/20/2026</lastmod>"),
  },
  {
    code: "bad-priority",
    cause: "A priority above 1, with a decimal comma, or in words.",
    shown: "<priority>high</priority>",
    sample: item("<priority>high</priority>"),
  },
  {
    code: "duplicate-tag",
    cause: "One tag twice in one entry, usually after two lists were merged.",
    shown: "<lastmod>…</lastmod><lastmod>…</lastmod>",
    sample: item("<lastmod>2026-10-01</lastmod><lastmod>2026-10-02</lastmod>"),
  },
  {
    code: "missing-loc",
    cause: "An entry without the one tag it must have.",
    shown: "<url><lastmod>…</lastmod></url>",
    sample: map(`${HOME}<url><lastmod>2026-10-01</lastmod></url>`),
  },
  {
    code: "missing-attribute",
    cause: "A language link without hreflang, href or rel.",
    shown: '<xhtml:link rel="alternate" href="…"/>',
    sample: item('<xhtml:link rel="alternate" href="https://example.com/de"/>', XHTML),
  },
  {
    code: "bad-attribute",
    cause: "A language code that does not exist. The United Kingdom is GB, Japanese is ja.",
    shown: 'hreflang="en-UK"',
    sample: item(version("en-UK", "https://example.com/uk"), XHTML),
  },
  {
    code: "no-urls",
    cause: "The file is well formed and lists nothing.",
    shown: "<urlset></urlset>",
    sample: map(""),
  },
  {
    code: "too-many-urls",
    cause: "More than 50,000 URLs in one file.",
    shown: "",
    sample: map(
      many(MAX_URLS_PER_FILE + 1, (i) => `<url><loc>https://example.com/${i}</loc></url>`).join(""),
    ),
  },
  {
    code: "too-big",
    cause: "More than 50 MB uncompressed. Gzip does not change that.",
    shown: "",
    sample: "",
    // The split by size is covered by the engine's own test; a 50 MB sample is not worth a build.
    after: "fixed",
  },
  {
    code: "too-many-sitemaps",
    cause: "An index that lists more than 50,000 sitemaps.",
    shown: "",
    sample: index(
      many(
        MAX_URLS_PER_FILE + 1,
        (i) => `<sitemap><loc>https://example.com/${i}.xml</loc></sitemap>`,
      ).join(""),
    ),
  },
  {
    code: "nested-index",
    cause: "An index that points at another index or at itself.",
    shown: "<loc>…/sitemap_index.xml</loc>",
    sample: index("<sitemap><loc>https://example.com/sitemap_index.xml</loc></sitemap>"),
  },
  {
    code: "mixed-host",
    label: "URL not allowed; Path mismatch: Missing www / Includes www",
    cause: "URLs on another domain, or a list that mixes www and non-www.",
    shown: "example.com, www.example.com",
    sample: map(`${HOME}<url><loc>https://www.example.com/a</loc></url>`),
  },
  {
    code: "location",
    cause:
      "The sitemap sits in /blog/ and lists pages above it. Where the file lives decides that.",
    shown: "example.com/blog/sitemap.xml → /pricing",
    sample: map("<url><loc>https://example.com/pricing</loc></url>"),
    sitemapUrl: "https://example.com/blog/sitemap.xml",
  },
  {
    code: "encoding",
    cause: "The file was saved as Windows-1252 or UTF-16.",
    shown: 'encoding="windows-1252"',
    sample: map(HOME).replace("UTF-8", "windows-1252"),
  },
  {
    code: "unknown-tag",
    cause: "A tag the protocol does not have.",
    shown: "<title>Home</title>",
    sample: item("<title>Home</title>"),
  },
  {
    code: "ignored-tag",
    cause: "Image captions, titles and licences: Google removed them from its documentation.",
    shown: "<image:caption>…",
    sample: item(
      "<image:image><image:loc>https://example.com/1.jpg</image:loc><image:caption>x</image:caption></image:image>",
      IMAGE,
    ),
  },
  {
    code: "hreflang-return",
    cause: "Page A names page B as its German version, and B does not name A.",
    shown: "/en → /de, /de → nothing",
    sample: map(
      `<url><loc>https://example.com/en</loc>${version("en", "https://example.com/en")}${version("de", "https://example.com/de")}</url><url><loc>https://example.com/de</loc></url>`,
      XHTML,
    ),
  },
  {
    code: "duplicate-url",
    cause: "The same address listed twice.",
    shown: "",
    sample: map(HOME + HOME),
  },
  {
    code: "same-lastmod",
    cause: "Every page has the date of the last build.",
    shown: "",
    sample: map(
      many(
        5,
        (i) => `<url><loc>https://example.com/${i}</loc><lastmod>2026-11-24</lastmod></url>`,
      ).join(""),
    ),
  },
  {
    code: "future-lastmod",
    cause: "A date that has not come yet.",
    shown: "<lastmod>2126-01-01</lastmod>",
    sample: item("<lastmod>2126-01-01</lastmod>"),
  },
];

export interface SearchConsoleRow {
  label: string;
  /** The label is Google's own. */
  google: boolean;
  cause: string;
  shown: string;
  found: boolean;
  after: ErrorAfter;
}

const ROWS: SearchConsoleRow[] = ERROR_SOURCES.map((source) => ({
  label: source.label ?? AUDIT_EN[source.code].label,
  google: AUDIT_EN[source.code].google === true,
  cause: source.cause,
  shown: source.shown,
  ...errorOutcome(source, "bing"),
}));

export const SEARCH_CONSOLE_ROWS = ROWS.filter((row) => row.google);
export const OTHER_ROWS = ROWS.filter((row) => !row.google);

/** Labels of the same report that are about the server's answer, not about the file. */
export const SERVER_ERRORS = [
  "Couldn't fetch",
  "URLs not accessible",
  "URLs not followed",
  "Compression error",
  "HTTP error",
  "General HTTP error",
  "Temporary error",
];

/** How an address from the list is written into the file; the right column is the engine's. */
export const URL_EXAMPLES_EN = (
  [
    ["Two query parameters", "https://example.com/search?q=shoes&sort=price", {}],
    ["An apostrophe", "https://example.com/it's-here", {}],
    ["A space", "https://example.com/price list.pdf", {}],
    ["Accented letters", "https://café.example/menü", {}],
    ["Capitals, a port and a fragment", "https://Example.com:443/Page#top", {}],
    ["No protocol", "example.com/contact", {}],
    ["A path, base URL https://example.com", "/contact", { baseUrl: "https://example.com" }],
    [
      "Tracking, with “Remove tracking” on",
      "https://example.com/item?utm_source=news&id=7&fbclid=1",
      { stripTracking: true },
    ],
    ["http, with “Write http as https” on", "http://example.com/page", { forceHttps: true }],
  ] as [string, string, Partial<SitemapInput>][]
).map(([what, from, options]) => ({
  what,
  from,
  to: escapeXml(build({ urls: from, ...options }).entries[0]?.loc ?? ""),
}));

export const DEPTH_ROWS_EN = [
  "https://example.com/",
  "https://example.com/blog/",
  "https://example.com/blog/2026/",
  "https://example.com/blog/2026/11/",
  "https://example.com/blog/2026/11/launch/",
  "https://example.com/blog/2026/11/launch/notes/",
].map((url) => {
  const depth = new URL(url).pathname.split("/").filter(Boolean).length;
  return { url, depth, priority: priorityForDepth(depth) };
});

/** Real builds of lists with a date on every row, to show what the limits mean in practice. */
export const SIZE_ROWS_EN = [100, 1000, 10000, MAX_URLS_PER_FILE, 4 * MAX_URLS_PER_FILE].map(
  (n) => {
    const urls = many(n, (i) => `https://example.com/catalog/category-${i % 40}/item-${i}/`);
    const result = build({
      urls: urls.join("\n"),
      lastmodMode: "fixed",
      lastmodValue: "2026-11-10",
    });
    return { n, files: result.files.length, bytes: result.bytes };
  },
);

/** The smallest useful file, as the engine writes it. */
export const MINIMAL_EN = build({
  urls: "https://example.com/, 2026-11-10\nhttps://example.com/pricing/, 2026-10-02",
}).content.trimEnd();

/** Pictures and languages on a list row, and what the engine makes of them. */
export const IMAGE_LINE = "https://example.com/shoes, 2026-11-10, https://example.com/img/red.jpg";
export const IMAGE_EXAMPLE = build({ urls: IMAGE_LINE }).content.trimEnd();

export const HREFLANG_INPUT_EN = "en=/, de=/de/, x-default=/";
export const HREFLANG_EXAMPLE = build({
  urls: "https://example.com/pricing/\nhttps://example.com/de/pricing/",
  locales: HREFLANG_INPUT_EN,
}).content.trimEnd();

/** A list split by section: which files come out. */
export const SECTION_LIST_EN = [
  "https://example.com/",
  "https://example.com/contact/",
  "https://example.com/shop/shoes/",
  "https://example.com/shop/hats/",
  "https://example.com/blog/",
  "https://example.com/blog/sizes/",
];
const sections = build({
  urls: SECTION_LIST_EN.join("\n"),
  split: "section",
  lastmodMode: "fixed",
  lastmodValue: "2026-11-10",
});
export const SECTION_INDEX_EN = sections.content.trimEnd();
export const SECTION_FILES_EN = sections.files
  .slice(1)
  .map((f) => ({ name: f.name, urls: f.content.match(/<url>/g)?.length ?? 0 }));

/**
 * What "free" means elsewhere: read on the tools' own pages on 2026-11-24, and only what those
 * pages state.
 */
export const FREE_LIMITS: { name: string; how: string; limit: string }[] = [
  { name: "xml-sitemaps.com", how: "Crawls a domain", limit: "Up to 500 pages" },
  { name: "Backlinko", how: "Crawls a domain", limit: "No URL limit, 1 crawl a day" },
  { name: "mysitemapgenerator.com", how: "Crawls a domain", limit: "3 file requests a day" },
];
