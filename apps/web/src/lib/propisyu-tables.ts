import {
  type CurrencyCode,
  type NumberToWordsOptions,
  type NumberToWordsResult,
  RU_CASES,
  type RuCase,
  contractLine,
  numberToWords,
  ruWordsToNumber,
  vatInWords,
} from "@belun/tool-engines/convert/number-to-words-converter";

/**
 * Reference tables for the Russian «сумма прописью» pages. Every phrase printed on those
 * pages comes out of the real converter at build time rather than being typed in, so a table
 * cannot silently disagree with the tool sitting above it. A bad entry fails the build.
 */

/** A conversion, or a build failure if the engine refuses the value. */
function convert(value: string | number, options: NumberToWordsOptions = {}): NumberToWordsResult {
  const result = numberToWords(String(value), { lang: "ru", ...options });
  if (!result.ok) throw new Error(`propisyu-tables: ${value} → ${result.error}`);
  return result;
}

/** Plain reading of a whole number, or the amount in a currency. */
function words(n: number, currency: CurrencyCode = "none"): string {
  const result = convert(n, { currency });
  return currency === "none" ? result.words : result.currencyWords;
}

/** First letter upper-cased, the way an amount is opened in a document. */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface WordsRow {
  n: number;
  /** Digits with thin group separators: "360 000". */
  digits: string;
  words: string;
}

function row(n: number, currency: CurrencyCode = "none"): WordsRow {
  return { n, digits: n.toLocaleString("ru-RU"), words: words(n, currency) };
}

/** 1–100 in words, the table people need most often. */
export const ONE_TO_100: WordsRow[] = Array.from({ length: 100 }, (_, i) => row(i + 1));

/** Round hundreds, where «четыреста» and «девятьсот» trip people up. */
export const HUNDREDS: WordsRow[] = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) =>
  row(n),
);

/** Compound numbers after one hundred: «450 прописью» and its neighbours. */
export const AFTER_HUNDRED: WordsRow[] = [101, 111, 125, 150, 250, 350, 450, 550, 750, 999].map(
  (n) => row(n),
);

export interface ScaleRow {
  digits: string;
  words: string;
  zeros: number;
  /** After five: «пять миллионов». */
  five: string;
}

/** Scale names up to the largest the converter reads, with the count of zeros. */
export const SCALES: ScaleRow[] = [3, 6, 9, 12, 15, 18].map((zeros) => {
  const one = convert(`1${"0".repeat(zeros)}`);
  const five = convert(`5${"0".repeat(zeros)}`);
  return {
    digits: one.grouped,
    words: one.words.replace(/^од(?:ин|на) /, ""),
    zeros,
    five: five.words,
  };
});

/** Ordinals: 1–20, then the round ones. */
export const ORDINALS: WordsRow[] = [
  ...Array.from({ length: 20 }, (_, i) => i + 1),
  30,
  40,
  50,
  60,
  70,
  80,
  90,
  100,
  200,
  300,
  400,
  500,
  1_000,
  2_000,
  10_000,
  1_000_000,
].map((n) => ({ n, digits: n.toLocaleString("ru-RU"), words: convert(n).ordinal }));

export interface SpellingRow {
  digits: string;
  right: string;
  wrong: string;
}

/**
 * Common misspellings next to the right form. The right one comes from the converter, and the
 * wrong one must be refused by its reader, so a typo in this list fails the build.
 */
export const SPELLING: SpellingRow[] = (
  [
    [11, "одинадцать"],
    [12, "двенацать"],
    [16, "шестьнадцать"],
    [17, "семьнадцать"],
    [19, "девятьнадцать"],
    [50, "пятдесят"],
    [60, "шестьдесять"],
    [80, "восемдесят"],
    [200, "двесте"],
    [300, "тристо"],
    [400, "четыресто"],
    [500, "пятсот"],
    [600, "шессот"],
    [900, "девятсот"],
  ] as const
).map(([n, wrong]) => {
  if (ruWordsToNumber(wrong).ok) throw new Error(`propisyu-tables: «${wrong}» is a real form`);
  return { digits: String(n), right: words(n), wrong };
});

export interface CaseInfo {
  code: RuCase;
  name: string;
  short: string;
  question: string;
}

export const CASES: CaseInfo[] = [
  { code: "nom", name: "Именительный", short: "Им.", question: "что?" },
  { code: "gen", name: "Родительный", short: "Род.", question: "чего?" },
  { code: "dat", name: "Дательный", short: "Дат.", question: "чему?" },
  { code: "acc", name: "Винительный", short: "Вин.", question: "что?" },
  { code: "ins", name: "Творительный", short: "Тв.", question: "чем?" },
  { code: "prep", name: "Предложный", short: "Предл.", question: "о чём?" },
];
if (CASES.some((c, i) => c.code !== RU_CASES[i])) throw new Error("propisyu-tables: case order");

/** Declension of the key numerals; every other number is assembled from these. */
export const DECLENSION: { digits: string; forms: string[] }[] = [
  1, 2, 3, 4, 5, 8, 11, 20, 40, 50, 80, 90, 100, 200, 300, 400, 500, 800, 1_000, 1_000_000,
].map((n) => ({
  digits: n.toLocaleString("ru-RU"),
  forms: CASES.map((c) => convert(n, { ruCase: c.code }).words.replace(/^од\S+ (?=тыс|милл)/, "")),
}));

/** The typical turn of phrase a contract uses each case in. */
const CASE_CONTEXT: Record<RuCase, string> = {
  nom: "Цена договора —",
  gen: "не более",
  dat: "штраф равен",
  acc: "уплатить",
  ins: "ограничивается",
  prep: "речь идёт о",
};

/** One document amount in all six cases. */
export const AMOUNT_IN_CASES = CASES.map((c) => ({
  name: c.name,
  question: c.question,
  context: CASE_CONTEXT[c.code],
  line: convert("2543.21", { currency: "rub", ruCase: c.code }).cheque,
}));
export const CASE_FIGURE = convert("2543.21", { currency: "rub" }).groupedMoney;

const money = (value: string): string => convert(value, { currency: "rub" }).groupedMoney;

/** Amounts with VAT already inside: the figure, the tax, and the finished wording. */
export const VAT_RATE = 22;
export const VAT_ROWS = ["10000", "50000", "100000", "122000", "360000", "1000000"].map((gross) => {
  const vat = vatInWords(gross, { currency: "rub", mode: "included", rate: VAT_RATE });
  if (!vat.ok) throw new Error(`propisyu-tables: VAT of ${gross}`);
  return {
    gross: money(vat.gross),
    tax: money(vat.tax),
    line: capitalise(vat.line.slice(vat.line.indexOf("в том числе"))),
  };
});

/** The complete line for one amount, VAT inside and VAT on top. */
export const VAT_EXAMPLE = (() => {
  const options = { currency: "rub", rate: VAT_RATE } as const;
  const inside = vatInWords("120000", { ...options, mode: "included" });
  const onTop = vatInWords("120000", { ...options, mode: "added" });
  if (!inside.ok || !onTop.ok) throw new Error("propisyu-tables: VAT example");
  return {
    figure: money("120000"),
    inside: capitalise(inside.line),
    onTop: capitalise(onTop.line),
  };
})();

/**
 * Round amounts people commonly need in words, in rubles: salaries, deposits, prices and
 * contract sums.
 */
export const ROUND_AMOUNTS: WordsRow[] = [
  1_000, 2_000, 5_000, 10_000, 15_000, 16_000, 20_000, 25_000, 30_000, 50_000, 60_000, 70_000,
  100_000, 120_000, 150_000, 160_000, 200_000, 250_000, 280_000, 300_000, 360_000, 400_000, 500_000,
  900_000, 1_000_000, 100_000_000,
].map((n) => row(n, "rub"));

export interface AgreementRow {
  n: number;
  digits: string;
  /** The amount with its unit: "двадцать один рубль". */
  phrase: string;
  /** Just the unit word, for the "which form" column: "рубль". */
  unit: string;
}

/**
 * Why «21 рубль» but «25 рублей» — the form follows the last one or two digits, not the size
 * of the number. This is the answer to «как правильно писать прописью».
 */
export const RUBLE_AGREEMENT: AgreementRow[] = [
  1, 2, 3, 4, 5, 10, 11, 12, 14, 20, 21, 22, 25, 31, 100, 101, 111, 1_000, 1_001, 1_002,
].map((n) => {
  const phrase = words(n, "rub");
  const parts = phrase.split(" ");
  return { n, digits: n.toLocaleString("ru-RU"), phrase, unit: parts[parts.length - 1] };
});

/** The handful of agreement cases worth showing above the tool, before the full table. */
export const AGREEMENT_HIGHLIGHTS: AgreementRow[] = RUBLE_AGREEMENT.filter((r) =>
  [1, 2, 5, 11, 21, 22, 25].includes(r.n),
);

export interface CurrencyFormsRow {
  label: string;
  code: CurrencyCode;
  /** Unit word after 1, 2 and 5 — the three Russian plural slots. */
  forms: [string, string, string];
  /** Minor unit word after 5: "копеек", "центов". */
  minor: string;
}

function unitOf(n: number, code: CurrencyCode): string {
  // The contract line keeps the unit apart from the number, two-word units included.
  const { contract } = convert(n, { currency: code, omitZeroMinor: true });
  if (!contract) throw new Error(`propisyu-tables: unit of ${code}`);
  return contract.unit;
}

function minorOf(code: CurrencyCode): string {
  const parts = convert("1.05", { currency: code }).currencyWords.split(" ");
  return parts[parts.length - 1];
}

/** Each currency declines on its own pattern — «две гривны» but «два рубля», евро never changes. */
export const CURRENCY_FORMS: CurrencyFormsRow[] = (
  [
    { label: "Рубли", code: "rub" },
    { label: "Белорусские рубли", code: "byn" },
    { label: "Тенге", code: "kzt" },
    { label: "Сомы", code: "kgs" },
    { label: "Узбекские сумы", code: "uzs" },
    { label: "Гривны", code: "uah" },
    { label: "Доллары США", code: "usd" },
    { label: "Евро", code: "eur" },
    { label: "Фунты стерлингов", code: "gbp" },
    { label: "Юани", code: "cny" },
  ] as const
).map(({ label, code }) => ({
  label,
  code: code as CurrencyCode,
  forms: [unitOf(1, code), unitOf(2, code), unitOf(5, code)] as [string, string, string],
  minor: minorOf(code),
}));

export interface DocExample {
  amount: string;
  /** Field 6 of a paper payment order. */
  field6: string;
  /** Field 7 of the same order: "1234-56", "45000=". */
  field7: string;
  /** The contract line with the words in brackets. */
  contract: string;
}

/**
 * Finished document lines. A whole amount appears twice, because Bank of Russia Regulation
 * 762-П allows it both with «00 копеек» and without (then field 7 closes with "=").
 */
export const DOC_EXAMPLES: DocExample[] = (
  [
    ["1234.56", false],
    ["45000", false],
    ["45000", true],
    ["7800.5", false],
    ["120000.09", false],
  ] as const
).map(([amount, omitZeroMinor]) => {
  const result = convert(amount, { currency: "rub", omitZeroMinor });
  if (!result.contract) throw new Error(`propisyu-tables: doc ${amount}`);
  return {
    amount: result.groupedMoney,
    field6: capitalise(result.cheque),
    field7: result.bankFigure,
    contract: contractLine(result.contract),
  };
});

/** The direct answer above the tool, built from the converter so it can never drift. */
export const LEAD = (() => {
  const result = convert("1234.56", { currency: "rub" });
  if (!result.contract) throw new Error("propisyu-tables: lead");
  return {
    digits: result.groupedMoney,
    words: capitalise(result.cheque),
    contract: contractLine(result.contract),
    whole: convert(1234).grouped,
    wholeWords: convert(1234).words,
  };
})();
