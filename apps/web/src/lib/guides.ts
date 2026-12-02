import { getCollection } from "astro:content";

/**
 * The few reference articles that remain in the blog after the 2026-11 guide
 * consolidation (each former per-tool guide now 301s to its tool). A tool page
 * links to an article only when the article names that tool in `relatedTool`.
 */

export interface GuideRef {
  slug: string;
  title: string;
  description: string;
  category: string;
  tool?: string;
}

const cache = new Map<string, GuideRef[]>();

/** All articles of a language, sorted by slug. */
export async function allGuides(lang: string): Promise<GuideRef[]> {
  const hit = cache.get(lang);
  if (hit) return hit;
  const prefix = `${lang}/`;
  const entries = await getCollection("blog", (e) => e.id.startsWith(prefix));
  const guides = entries
    .map((e) => ({
      slug: e.id.slice(prefix.length).replace(/\.md$/, ""),
      title: e.data.title,
      description: e.data.description,
      category: e.data.relatedToolCategory ?? "other",
      tool: e.data.relatedTool,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  cache.set(lang, guides);
  return guides;
}

/** Slugs of the articles that exist in a language (for hreflang pairs). */
export async function guideSlugs(lang: string): Promise<Set<string>> {
  return new Set((await allGuides(lang)).map((g) => g.slug));
}

/** The article that belongs to a tool, if there is one. */
export async function toolGuide(
  lang: string,
  category: string,
  toolSlug: string,
): Promise<GuideRef | undefined> {
  const all = await allGuides(lang);
  return (
    all.find((g) => g.tool === toolSlug && g.category === category) ??
    all.find((g) => g.tool === toolSlug)
  );
}
