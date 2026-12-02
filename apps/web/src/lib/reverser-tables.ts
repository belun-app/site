import {
  type MirrorKind,
  type ReverseOptions,
  type TextReverserMode,
  mirrorKind,
  reverseText,
} from "@belun/tool-engines/text/text-reverser";

/**
 * Reference data of the Russian reverser page. Every converted string comes from the engine at
 * build time, so a table cannot promise what the tool does not do.
 */

const run = (text: string, mode: TextReverserMode, options?: ReverseOptions): string =>
  reverseText(text, mode, options).output;

export const mirror = (s: string): string => run(s, "mirror");
export const flip = (s: string): string => run(s, "flip");
export const backwards = (s: string): string => run(s, "letter");

export const SAMPLE = "Привет, мир!";

export interface ModeRow {
  id: TextReverserMode;
  label: string;
  what: string;
  out: string;
}

const row = (id: TextReverserMode, label: string, what: string, input = SAMPLE): ModeRow => {
  const out = run(input, id, { prefer: "cyrillic" });
  if (out === input) throw new Error(`reverser-tables: mode ${id} changes nothing in «${input}»`);
  return { id, label, what, out };
};

/** Buttons of the tool in their order, with a worked example. */
export const MODES: ModeRow[] = [
  row("mirror", "Зеркально", "отражение слева направо зеркальными буквами"),
  row("letter", "Задом наперёд", "обратный порядок букв, сами буквы обычные"),
  row("flip", "Вверх ногами", "каждая буква повёрнута на 180°"),
  row("word", "Слова наоборот", "обратный порядок слов, слова целые"),
  row("eachWord", "Каждое слово", "буквы внутри слов задом наперёд, слова на местах"),
  row("line", "Строки наоборот", "последняя строка становится первой", "раз\nдва"),
  row("decode", "Расшифровать", "вернуть обычный текст", flip("Привет")),
];

const RU = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";
const RU_UPPER = RU.toUpperCase();
const EN = "abcdefghijklmnopqrstuvwxyz";

export interface GlyphPair {
  from: string;
  to: string;
  kind: MirrorKind;
}

const mirrored = (letters: string): GlyphPair[] =>
  [...letters].map((from) => {
    const to = mirror(from);
    const kind = mirrorKind(from);
    if ((kind === "twin") !== (to !== from)) {
      throw new Error(`reverser-tables: ${from} is marked ${kind} but mirrors to ${to}`);
    }
    return { from, to, kind };
  });

/** Every Russian letter: capital and lowercase next to each other. */
export const MIRROR_ALPHABET = mirrored(RU_UPPER).map((upper, i) => ({
  upper,
  lower: mirrored(RU)[i],
}));

const all = MIRROR_ALPHABET.flatMap((l) => [l.upper, l.lower]);
const count = (kind: MirrorKind): number => all.filter((l) => l.kind === kind).length;

export const MIRROR_TOTAL = all.length;
export const MIRROR_TWINS = count("twin");
export const MIRROR_SYMMETRIC = count("symmetric");
export const MIRROR_NONE = all.filter((l) => l.kind === "none").map((l) => l.from);

/** Latin letters that change in a mirror. */
export const MIRROR_LATIN = mirrored(EN.toUpperCase() + EN).filter((l) => l.kind === "twin");

const pairs = (signs: string, convert: (s: string) => string) =>
  [...new Set(signs.split(" "))].map((from) => {
    const to = convert(from);
    if (to === from) throw new Error(`reverser-tables: sign ${from} does not change`);
    return { from, to };
  });

/** Signs that have a mirrored partner. */
export const MIRROR_SIGNS = pairs("? 3 ( [ { < / « ‹ → ⇒ ▷ ◐ ☾ ≤ ∈ ⊂ ➡️ 👉", mirror);

/** Signs and digits that have a partner turned by 180°. */
export const FLIP_SIGNS = pairs("1 2 3 4 5 6 7 9 ? ! . , & ( [ { < « _ → ↑ ⇒ ▲ ▷ ≤ ∧ ⬆️ 👆", flip);

/** Upside-down alphabets: the letter and its glyph turned by 180°. */
export const FLIP_RU = [...RU].map((lower, i) => {
  const upper = RU_UPPER[i];
  return { lower, upper, lowerTo: flip(lower), upperTo: flip(upper) };
});
export const FLIP_EN = [...EN].map((lower) => {
  const upper = lower.toUpperCase();
  return { lower, upper, lowerTo: flip(lower), upperTo: flip(upper) };
});

/** Capital-letter words that read the same in a mirror: symmetric letters, palindrome order. */
export const MIRROR_WORDS = ["ШАЛАШ", "ПОТОП", "ТОПОТ", "ДОХОД", "МАДАМ"];
/** Words that read the same after a half turn. */
export const FLIP_WORDS = ["ОНО"];

for (const word of MIRROR_WORDS) {
  if (mirror(word) !== word) throw new Error(`reverser-tables: ${word} changes in a mirror`);
}
for (const word of FLIP_WORDS) {
  if (flip(word) !== word) throw new Error(`reverser-tables: ${word} changes upside down`);
}

export interface WordRow {
  word: string;
  mirror: string;
  backwards: string;
  flip: string;
}

/** Short words people try first, in the three ways. */
export const WORDS: WordRow[] = [
  "Привет",
  "Любовь",
  "Я тебя люблю",
  "С днём рождения",
  "Секрет",
].map((word) => ({ word, mirror: mirror(word), backwards: backwards(word), flip: flip(word) }));

export interface RoundTrip {
  mode: string;
  source: string;
  encoded: string;
  decoded: string;
  exact: boolean;
}

const roundTrip = (mode: TextReverserMode, label: string, source: string): RoundTrip => {
  const encoded = run(source, mode);
  const decoded = run(encoded, "decode", { prefer: "cyrillic" });
  return { mode: label, source, encoded, decoded, exact: decoded === source };
};

/** What the decode mode gives back, including the letters it cannot tell apart. */
export const ROUND_TRIPS: RoundTrip[] = [
  roundTrip("letter", "Задом наперёд", "Объём и щука"),
  roundTrip("mirror", "Зеркально", "Зимний вечер"),
  roundTrip("flip", "Вверх ногами", "Зимний вечер"),
  roundTrip("mirror", "Зеркально", "Объём и щука"),
  roundTrip("flip", "Вверх ногами", "Объём и щука"),
];

if (!ROUND_TRIPS.slice(0, 3).every((r) => r.exact)) {
  throw new Error("reverser-tables: a round trip shown as exact is not");
}
if (ROUND_TRIPS.slice(3).some((r) => r.exact)) {
  throw new Error("reverser-tables: a round trip shown as lossy is exact");
}

export interface WordOption {
  label: string;
  out: string;
}

const EACH_SAMPLE = "Шла Саша по шоссе, сосала сушку.";
export const EACH_WORD_SAMPLE = EACH_SAMPLE;

/** The options of the "each word" mode on one sentence. */
export const EACH_WORD_OPTIONS: WordOption[] = [
  { label: "Без настроек", out: run(EACH_SAMPLE, "eachWord") },
  {
    label: "Знаки препинания на месте",
    out: run(EACH_SAMPLE, "eachWord", { keepPunctuation: true }),
  },
  {
    label: "Знаки и заглавные на месте",
    out: run(EACH_SAMPLE, "eachWord", { keepPunctuation: true, keepCase: true }),
  },
  {
    label: "Каждое второе слово",
    out: run(EACH_SAMPLE, "eachWord", { share: "second", keepPunctuation: true }),
  },
];
