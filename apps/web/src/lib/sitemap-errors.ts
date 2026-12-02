/**
 * Runs a broken sitemap through the engine at build time: does the checker find the error, and
 * is it still there in the file the generator writes instead. Shared by the RU and EN tables.
 */

import {
  MAX_URLS_PER_FILE,
  type Partner,
  type SitemapCheckCode,
  checkSitemap,
  generateSitemap,
  readSource,
} from "@belun/tool-engines/seo/xml-sitemap-generator";

/** What happens to the error in the rebuilt file. */
export type ErrorAfter = "fixed" | "warned" | "refused" | "absent" | "no";

export interface ErrorSample {
  code: SitemapCheckCode;
  sample: string;
  sitemapUrl?: string;
  /** Set only where running the sample at build time would cost more than it proves. */
  after?: ErrorAfter;
}

/** The day the samples were written; anything later counts as a date in the future. */
const TODAY = "2026-11-24";

export function errorOutcome(
  { code, sample, sitemapUrl, after }: ErrorSample,
  partner: Partner,
): { found: boolean; after: ErrorAfter } {
  if (after) return { found: true, after };
  const has = (xml: string) =>
    checkSitemap(xml, { sitemapUrl, partner, today: TODAY }).issues.some((i) => i.code === code);
  const old = readSource(sample, { partner, today: TODAY });
  // An index is not rebuilt from an index: the generator writes its own from a long list.
  const urls =
    old.kind === "index"
      ? Array.from({ length: MAX_URLS_PER_FILE + 1 }, (_, i) => `${old.base}/${i}`).join("\n")
      : old.lines.join("\n");
  const fresh = generateSitemap({
    urls,
    baseUrl: old.base,
    lastmodMode: "none",
    lastmodValue: "",
    changefreq: "",
    priorityMode: "none",
    priorityValue: "",
    today: TODAY,
    partner,
  });
  const found = has(sample);
  if (fresh.files.length === 0) return { found, after: "refused" };
  const still = fresh.files.some((file) => has(file.content));
  if (old.kind === "index") return { found, after: still ? "no" : "absent" };
  if (!still) return { found, after: "fixed" };
  return { found, after: fresh.issues.some((i) => i.level !== "info") ? "warned" : "no" };
}
