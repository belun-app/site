/**
 * Tool pages kept online but out of the index (`noindex,follow`, not in the
 * sitemap). Paths with a trailing slash. Read by layouts/ToolPage.astro and by
 * the sitemap filter in astro.config.ts, so the two can never disagree.
 *
 * Use it only for a page whose topic does not exist for its audience (for example
 * a local rule with no counterpart in the other language), never for a core tool.
 */
export const noindexPaths: ReadonlySet<string> = new Set<string>([]);
