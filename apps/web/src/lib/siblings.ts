import { type Tool, categories, categoriesRu } from "../data/categories";

/**
 * Build-time "More {category}" links from a tool page to other tools of the same
 * category, ranked by how related they are — never by the alphabet (an
 * alphabetical ring put "90 Days From Today" under the compound-interest
 * calculator). Every tool is linked from its category hub and the home catalog
 * anyway, so this block is free to pick the best neighbours.
 *
 * Score of a candidate tool C for the page of tool T (same category, same language):
 *   +6  C's page lists T among its relatedTools (a curated link the other way)
 *   +1  for every related tool T and C have in common (shared neighbourhood)
 *   +8  × the word overlap of their names and descriptions (Jaccard on stems)
 * Candidates with score 0 are not shown at all. Ties keep the category's own
 * (curated) order from data/categories.ts.
 */

/** Raw source of every tool page; only read at build time to extract relatedTools. */
const pageSources = import.meta.glob<string>(["../pages/*/*.astro", "../pages/ru/*/*.astro"], {
  query: "?raw",
  import: "default",
  eager: true,
});

type Key = string; // `${lang}/${category}/${slug}`

let relatedGraph: Map<Key, Set<Key>> | undefined;

/** lang/category/slug → the tools its page lists in relatedTools={[ … ]}. */
function graph(): Map<Key, Set<Key>> {
  if (relatedGraph) return relatedGraph;
  relatedGraph = new Map();
  for (const [path, src] of Object.entries(pageSources)) {
    const m = path.match(/pages\/(ru\/)?([a-z]+)\/([a-z0-9-]+)\.astro$/);
    if (!m) continue;
    const lang = m[1] ? "ru" : "en";
    const block = src.match(/relatedTools=\{\[([\s\S]*?)\]\}/)?.[1];
    if (!block) continue;
    const out = new Set<Key>();
    for (const item of block.matchAll(/\{[^{}]*\}/g)) {
      const slug = item[0].match(/slug:\s*"([^"]+)"/)?.[1];
      const category = item[0].match(/category:\s*"([^"]+)"/)?.[1];
      if (slug && category) out.add(`${lang}/${category}/${slug}`);
    }
    relatedGraph.set(`${lang}/${m[2]}/${m[3]}`, out);
  }
  return relatedGraph;
}

const STOP = new Set(
  (
    "a an and or the of to in on for with from by your you any one into as is it its at " +
    "free online tool tools calculator calculate converter convert generator generate " +
    "checker check test tester counter count maker create instantly browser no signup " +
    "и в во на с со по для из от до к или как это все без онлайн бесплатно инструмент " +
    "калькулятор посчитать рассчитать расчет расчёт конвертер перевести генератор " +
    "проверка проверить тест счетчик счётчик создать браузере регистрации"
  ).split(" "),
);

/** Lower-cased word stems (first 5 letters) of a tool's name and description. */
function stems(tool: Tool): Set<string> {
  const words = `${tool.name} ${tool.description}`.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5)));
}

function overlap(a: Set<string>, b: Set<string>): number {
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  const union = a.size + b.size - common;
  return union ? common / union : 0;
}

export function siblingTools(
  lang: string,
  category: string,
  slug: string,
  exclude: string[] = [],
  count = 4,
): Tool[] {
  const cats = lang === "ru" ? categoriesRu : categories;
  const list = cats.find((c) => c.slug === category)?.tools ?? [];
  const self = list.find((t) => t.slug === slug);
  if (!self) return [];
  const g = graph();
  const key = (s: string) => `${lang}/${category}/${s}`;
  const mine = g.get(key(slug)) ?? new Set<Key>();
  const myStems = stems(self);
  const skip = new Set([slug, ...exclude]);

  const scored = list
    .map((tool, order) => {
      if (skip.has(tool.slug)) return null;
      const theirs = g.get(key(tool.slug)) ?? new Set<Key>();
      let score = theirs.has(key(slug)) ? 6 : 0;
      for (const k of theirs) if (mine.has(k)) score += 1;
      score += 8 * overlap(myStems, stems(tool));
      return score > 0 ? { tool, score, order } : null;
    })
    .filter((x): x is { tool: Tool; score: number; order: number } => x !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, count).map((x) => x.tool);
}
