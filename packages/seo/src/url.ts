/**
 * Canonical URL helpers.
 *
 * `astro.config.ts` sets `trailingSlash: "always"`, so every internal URL on the
 * site has exactly one canonical form: it ends in `/`. Anything without the slash
 * answers a 308 redirect to the slashed form, which search engines treat as a
 * different, redirecting page. Build internal links through these helpers so a
 * non-canonical URL cannot be emitted in the first place.
 */

const HAS_EXTENSION = /\.[a-z0-9]+$/i;

/** Append a trailing slash unless the URL already ends in one or points at a file. */
export function ensureSlash(url: string): string {
  if (!url) return "/";
  const [base, suffix = ""] = splitSuffix(url);
  if (base.endsWith("/")) return base + suffix;
  if (HAS_EXTENSION.test(base.split("/").pop() ?? "")) return base + suffix;
  return `${base}/${suffix}`;
}

/** Split off a `?query` / `#hash` tail so the slash lands before it, not after. */
function splitSuffix(url: string): [string, string] {
  const i = url.search(/[?#]/);
  return i === -1 ? [url, ""] : [url.slice(0, i), url.slice(i)];
}

/**
 * Build a canonical site-relative path from segments.
 * `sitePath("ru", "dev", "base64")` → `/ru/dev/base64/`, `sitePath()` → `/`.
 */
export function sitePath(...segments: (string | null | undefined | false)[]): string {
  const parts = segments
    .filter((s): s is string => typeof s === "string" && s.length > 0)
    .flatMap((s) => s.split("/"))
    .filter(Boolean);
  return parts.length ? `/${parts.join("/")}/` : "/";
}

/** Same as `sitePath()` but prefixed with the language segment (`en` stays at the root). */
export function langPath(lang: string, ...segments: (string | null | undefined | false)[]): string {
  return sitePath(lang === "en" ? null : lang, ...segments);
}

/** Absolute canonical URL on the production origin. */
export function absolute(pathname: string, origin = "https://belun.app"): string {
  return `${origin}${ensureSlash(pathname.startsWith("/") ? pathname : `/${pathname}`)}`;
}
