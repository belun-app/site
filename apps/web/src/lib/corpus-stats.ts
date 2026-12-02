import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  comparableWords,
  countWords,
  uniquePerWindow,
} from "@belun/tool-engines/text/word-counter";

/**
 * Averages of real text, measured on the prose of the site's own tool pages.
 *
 * Rules of thumb for «1000 знаков это сколько слов» range from 120 to 200 words for the
 * same 1000 characters. Here the ratio is measured with the very engine that runs in the
 * tool's textarea, and the page states the sample size.
 *
 * The sample used to be the blog. When the guides were merged into the tool pages two
 * articles were left, and the page went on quoting averages measured on them; MIN_PAGES now
 * fails the build instead.
 */
export interface CorpusStats {
  /** Pages in the sample (those with little prose are skipped — see MIN_WORDS). */
  files: number;
  words: number;
  charactersWithSpaces: number;
  charactersNoSpaces: number;
  /** Characters including spaces per word, over the whole sample. */
  perWordWithSpaces: number;
  /** Characters excluding spaces per word, over the whole sample. */
  perWordNoSpaces: number;
  /** Per-page 10th and 90th percentile of `perWordWithSpaces`. */
  bandWithSpaces: [number, number];
  /** Per-page 10th and 90th percentile of `perWordNoSpaces`. */
  bandNoSpaces: [number, number];
  /** Words per sentence over the whole sample, FAQ answers and paragraphs only. */
  perSentence: number;
  /** Per-page 10th and 90th percentile of words per sentence. */
  bandSentence: [number, number];
  /** Different words among the first `words` words of a page: 10th, 50th, 90th percentile. */
  unique: { words: number; pages: number; low: number; median: number; high: number }[];
  /** Different words per 100 words in a row: 10th, 50th, 90th percentile. */
  unique100: { low: number; median: number; high: number };
  /** Share of Cyrillic among all letters and digits, in percent. */
  cyrillicShare: number;
}

/** Pages with less prose than this are too small for a stable ratio. */
const MIN_WORDS = 200;

/** A sample smaller than this is not worth publishing: the build fails. */
const MIN_PAGES = 60;

const CATEGORIES = "convert dev file image math media pdf seo system text utility".split(" ");

/** Lengths of the opening fragment the unique words are counted on. */
const UNIQUE_AT = [100, 200, 300, 500, 1000];

/** Build runs with cwd at `apps/web`; a repo-root invocation is tolerated too. */
function pagesDir(): string {
  for (const candidate of ["src/pages", "apps/web/src/pages"]) {
    const dir = resolve(process.cwd(), candidate);
    if (existsSync(dir)) return dir;
  }
  throw new Error(`Pages directory not found from ${process.cwd()}`);
}

/** Tool pages of one language: every .astro in the category folders. */
function toolPages(lang: "ru" | "en"): string[] {
  const root = lang === "ru" ? resolve(pagesDir(), "ru") : pagesDir();
  const out: string[] = [];
  for (const category of CATEGORIES) {
    const dir = resolve(root, category);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).sort()) {
      if (file.endsWith(".astro") && !file.startsWith("[") && file !== "index.astro") {
        out.push(resolve(dir, file));
      }
    }
  }
  return out;
}

/** String literals; an answer put together from several strings is left out. */
const ANSWER = /\banswer:\s*(["'`])((?:(?!\1)[^\\$]|\\.){40,}?)\1(?=\s*[,}])/g;
const PARAGRAPH = /<p\b[^>{}]*>([^{}]*?)<\/p>/g;

/**
 * The prose of a page: FAQ answers and paragraphs that hold no expressions, one per line.
 * Labels, table cells and code are not prose; a paragraph has to be a full sentence or more.
 */
function proseOf(source: string): string {
  const parts = [...source.matchAll(ANSWER)].map((m) => m[2].replace(/\\(.)/g, "$1"));
  for (const m of source.matchAll(PARAGRAPH)) {
    const t = m[1]
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&[a-z]+;/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (t.length >= 80 && /[.!?…]$/.test(t)) parts.push(t);
  }
  return parts.join("\n");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Linear-free percentile: good enough for a published band, and stable across builds. */
function percentile(sorted: number[], p: number): number {
  return sorted[Math.floor((sorted.length - 1) * p)];
}

export function corpusStats(lang: "ru" | "en"): CorpusStats {
  let files = 0;
  let words = 0;
  let charactersWithSpaces = 0;
  let charactersNoSpaces = 0;
  let cyrillic = 0;
  let letterAndDigit = 0;
  let sentences = 0;
  const sentenceLengths: number[] = [];
  const uniqueAt = new Map<number, number[]>(UNIQUE_AT.map((n) => [n, []]));
  const unique100: number[] = [];
  const withSpaces: number[] = [];
  const noSpaces: number[] = [];

  for (const file of toolPages(lang)) {
    const prose = proseOf(readFileSync(file, "utf8"));
    if (!prose) continue;

    // Same tokenisation as the textarea above, so the published ratio cannot
    // disagree with what the counter reports for the same text.
    const stat = countWords(prose);
    if (stat.words < MIN_WORDS) continue;

    files++;
    words += stat.words;
    charactersWithSpaces += stat.characters;
    charactersNoSpaces += stat.charactersNoSpaces;
    cyrillic += stat.cyrillic;
    letterAndDigit += stat.letters + stat.digits;
    withSpaces.push(stat.characters / stat.words);
    noSpaces.push(stat.charactersNoSpaces / stat.words);

    sentences += stat.sentences;
    sentenceLengths.push(stat.words / stat.sentences);

    const list = comparableWords(prose);
    for (const [n, values] of uniqueAt) {
      if (list.length >= n) values.push(new Set(list.slice(0, n)).size);
    }
    const per100 = uniquePerWindow(list);
    if (per100 !== null) unique100.push(per100);
  }

  if (files < MIN_PAGES) {
    throw new Error(`Only ${files} "${lang}" pages with ${MIN_WORDS}+ words of prose`);
  }

  withSpaces.sort((a, b) => a - b);
  noSpaces.sort((a, b) => a - b);
  sentenceLengths.sort((a, b) => a - b);
  unique100.sort((a, b) => a - b);

  return {
    files,
    words,
    charactersWithSpaces,
    charactersNoSpaces,
    perWordWithSpaces: round2(charactersWithSpaces / words),
    perWordNoSpaces: round2(charactersNoSpaces / words),
    bandWithSpaces: [round2(percentile(withSpaces, 0.1)), round2(percentile(withSpaces, 0.9))],
    bandNoSpaces: [round2(percentile(noSpaces, 0.1)), round2(percentile(noSpaces, 0.9))],
    perSentence: round2(words / sentences),
    bandSentence: [
      round2(percentile(sentenceLengths, 0.1)),
      round2(percentile(sentenceLengths, 0.9)),
    ],
    unique: [...uniqueAt].map(([n, values]) => {
      values.sort((a, b) => a - b);
      return {
        words: n,
        pages: values.length,
        low: percentile(values, 0.1),
        median: percentile(values, 0.5),
        high: percentile(values, 0.9),
      };
    }),
    unique100: {
      low: round2(percentile(unique100, 0.1)),
      median: round2(percentile(unique100, 0.5)),
      high: round2(percentile(unique100, 0.9)),
    },
    cyrillicShare: Math.round((cyrillic / letterAndDigit) * 100),
  };
}

/** The words of the same sample in order, for laying real prose out on a page. */
export function corpusWords(lang: "ru" | "en"): string[] {
  return toolPages(lang).flatMap((file) => {
    const words = proseOf(readFileSync(file, "utf8")).split(/\s+/).filter(Boolean);
    return words.length < MIN_WORDS ? [] : words;
  });
}
