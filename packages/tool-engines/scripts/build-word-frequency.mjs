#!/usr/bin/env node
/**
 * Builds the word-frequency list the spell checker ranks suggestions with
 * (apps/web/public/dict/{en,ru}.freq.txt; format: see _word-frequency.ts).
 *
 *   node --experimental-transform-types packages/tool-engines/scripts/build-word-frequency.mjs \
 *        <en|ru> <dict dir> <max words> <corpus.txt> [<corpus.txt> …] > apps/web/public/dict/en.freq.txt
 *
 * A corpus is a text file with one sentence per line; everything up to the last tab of a
 * line (ids, language codes) is dropped. Every corpus weighs the same: a word's frequency
 * is the mean of its frequencies per million words. Only words the dictionary knows are
 * kept, spelled the way the dictionary spells them (lower case when it can be lower case).
 *
 * The lists in the repository were built on 2026-11-25 from the sentences of Tatoeba
 * (CC BY 2.0 FR) and the 2020 news corpora of the Leipzig Corpora Collection (CC BY).
 */
import { createReadStream, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";

// The engine is TypeScript with ".js" import paths.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("./") && specifier.endsWith(".js")) {
      return next(`${specifier.slice(0, -3)}.ts`, context);
    }
    return next(specifier, context);
  },
});
const { createSpeller } = await import("../src/text/spell-checker.ts");
const { formatFrequencies, frequencyKey } = await import("../src/text/_word-frequency.ts");

const [lang, dir, maxWords, ...files] = process.argv.slice(2);
const speller = createSpeller(
  lang,
  readFileSync(join(dir, `${lang}.aff.txt`), "utf8"),
  readFileSync(join(dir, `${lang}.dic.txt`), "utf8"),
);
const WORD = lang === "ru" ? /[а-яё]+(?:-[а-яё]+)*/giu : /[a-z]+(?:['’][a-z]+)*/giu;

const perMillion = new Map();
for (const file of files) {
  const counts = new Map();
  let total = 0;
  for await (const line of createInterface({ input: createReadStream(file, "utf8") })) {
    for (const m of line.slice(line.lastIndexOf("\t") + 1).matchAll(WORD)) {
      const word = m[0].replace(/’/g, "'").toLowerCase();
      counts.set(word, (counts.get(word) ?? 0) + 1);
      total++;
    }
  }
  process.stderr.write(`${file}: ${total} words\n`);
  for (const [word, n] of counts) {
    perMillion.set(word, (perMillion.get(word) ?? 0) + (n * 1e6) / total / files.length);
  }
}

/** Share of a word's uses that must have ё for the list to spell it so; most texts skip ё. */
const YO_SHARE = 0.15;

const merged = new Map(); // key → { total, spellings }
for (const [word, f] of perMillion) {
  if (word.length < 2) continue;
  const capital = word.charAt(0).toUpperCase() + word.slice(1);
  const known = speller.correct(word) ? word : speller.correct(capital) ? capital : null;
  if (!known) continue;
  const key = frequencyKey(known);
  const entry = merged.get(key) ?? { total: 0, spellings: [] };
  entry.total += f;
  entry.spellings.push([known, f]);
  merged.set(key, entry);
}
const top = [...merged]
  .sort((a, b) => b[1].total - a[1].total)
  .slice(0, Number(maxWords))
  .map(([key, { total, spellings }]) => {
    const yo = spellings.find(([w, f]) => w !== key && f >= total * YO_SHARE);
    return [yo ? yo[0] : key, total];
  });
process.stdout.write(formatFrequencies(new Map(top)));
process.stderr.write(
  `${top.length} words, the last one at ${top.at(-1)[1].toFixed(2)} per million\n`,
);
