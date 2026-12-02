import {
  arabicToRoman,
  romanToArabic,
  romanToTyped,
} from "@belun/tool-engines/convert/roman-numeral-converter";

/**
 * Reference tables for the Roman numeral pages. Every numeral printed on those pages comes out
 * of the real engine at build time rather than being typed in, so a table cannot silently
 * disagree with the converter sitting above it. A bad entry fails the build, not the reader.
 */

/** Roman form of a number, or a build failure if the engine refuses it. */
function toRoman(n: number): string {
  const result = arabicToRoman(n);
  if (!result.ok) throw new Error(`roman-tables: ${n} → ${result.error}`);
  return result.roman;
}

/** Arabic value of a numeral, or a build failure if the engine refuses it. */
function toArabic(roman: string): number {
  const result = romanToArabic(roman);
  if (!result.ok || result.arabic === null)
    throw new Error(`roman-tables: ${roman} → ${result.error}`);
  return result.arabic;
}

function range(from: number, to: number, step = 1): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n += step) out.push(n);
  return out;
}

export interface RomanRow {
  arabic: number;
  roman: string;
}

const row = (arabic: number): RomanRow => ({ arabic, roman: toRoman(arabic) });

/** The seven letters the whole system is built from. */
export const SYMBOLS: RomanRow[] = ["I", "V", "X", "L", "C", "D", "M"].map((roman) => ({
  roman,
  arabic: toArabic(roman),
}));

export interface SubtractiveRow extends RomanRow {
  /** The arithmetic the pair stands for, e.g. "5 − 1". */
  math: string;
  /** The form the rule exists to avoid. */
  instead: string;
}

/** The six pairs where a smaller letter in front means subtract. */
export const SUBTRACTIVE: SubtractiveRow[] = [
  { roman: "IV", math: "5 − 1", instead: "IIII" },
  { roman: "IX", math: "10 − 1", instead: "VIIII" },
  { roman: "XL", math: "50 − 10", instead: "XXXX" },
  { roman: "XC", math: "100 − 10", instead: "LXXXX" },
  { roman: "CD", math: "500 − 100", instead: "CCCC" },
  { roman: "CM", math: "1000 − 100", instead: "DCCCC" },
].map((p) => ({ ...p, arabic: toArabic(p.roman) }));

/** How many subtractive pairs (CM, XC, …) the canonical numeral of a number holds. */
export function subtractivePairs(n: number): number {
  return toRoman(n).match(/CM|CD|XC|XL|IX|IV/g)?.length ?? 0;
}

/** 1–100, the table every reference page carries. */
export const ONE_TO_100: RomanRow[] = range(1, 100).map(row);

/** Hundreds and thousands, where the subtractive pairs get big. */
export const ROUND_NUMBERS: RomanRow[] = [
  ...range(100, 900, 100),
  1000,
  1500,
  2000,
  2500,
  3000,
  3500,
  3999,
].map(row);

/** Years carved on things people then try to read. Labels live on the pages, not here. */
export const NOTABLE_YEARS: RomanRow[] = [
  1066, 1492, 1776, 1812, 1861, 1914, 1917, 1945, 1961, 1969, 1991, 1999,
].map(row);

/** Every year from 2000 on — the copyright-line range. */
export const RECENT_YEARS: RomanRow[] = range(2000, 2030).map(row);

/** Decades across the twentieth century. */
export const DECADES: RomanRow[] = range(1900, 1990, 10).map(row);

export interface LookupRow extends RomanRow {
  /** How the numeral splits, e.g. "M + M". */
  breakdown: string;
}

/** Worked readings: the split into parts, which the plain charts do not show. */
export const NUMERAL_LOOKUPS: LookupRow[] = [
  "XIX",
  "XLIV",
  "XCIX",
  "CDXLIV",
  "ML",
  "MM",
  "MCMXCIX",
  "MMXIV",
  "MMXXVI",
  "MMMCMXCIX",
].map((roman) => {
  const result = romanToArabic(roman);
  if (!result.ok || result.arabic === null) throw new Error(`roman-tables: ${roman}`);
  return {
    roman,
    arabic: result.arabic,
    breakdown: result.breakdown.map((p) => p.roman).join(" + "),
  };
});

/** Months, for writing a date the way a monument or a tattoo does. */
export const MONTHS: RomanRow[] = range(1, 12).map(row);

export interface CenturyRow extends RomanRow {
  /** The years the century covers, e.g. "1901–2000". */
  years: string;
}

/** Centuries — in Russian schooling this is where Roman numerals are used most. */
export const CENTURIES: CenturyRow[] = range(15, 21).map((n) => ({
  ...row(n),
  years: `${(n - 1) * 100 + 1}–${n * 100}`,
}));

export interface VinculumRow {
  arabic: number;
  /** With the combining overline U+0305: V̅. */
  roman: string;
  /** The same typed without an overline key, as the converter also accepts it: _V. */
  typed: string;
  /** en-US grouping, 1,000,000; RU pages format `arabic` themselves. */
  formatted: string;
}

/** Above 3999: a bar over a letter multiplies it by 1000. Computed by the engine like the rest. */
export const VINCULUM: VinculumRow[] = [
  4000, 5000, 6000, 10_000, 12_500, 50_000, 100_000, 500_000, 1_000_000, 3_999_999,
].map((arabic) => {
  const result = arabicToRoman(arabic, { vinculum: true });
  if (!result.ok) throw new Error(`roman-tables: ${arabic} → ${result.error}`);
  return {
    arabic,
    roman: result.roman,
    typed: romanToTyped(result.roman),
    formatted: arabic.toLocaleString("en-US"),
  };
});

export type InvalidReason = "repeat" | "order" | "skip";

export interface InvalidRow {
  input: string;
  meant: number;
  correct: string;
  reason: InvalidReason;
}

/** Forms the converter rejects, and what the writer almost certainly meant. */
const INVALID_SOURCE: Array<{ input: string; meant: number; reason: InvalidReason }> = [
  { input: "IIII", meant: 4, reason: "repeat" },
  { input: "VIIII", meant: 9, reason: "repeat" },
  { input: "XXXX", meant: 40, reason: "repeat" },
  { input: "IC", meant: 99, reason: "skip" },
  { input: "IL", meant: 49, reason: "skip" },
  { input: "MIM", meant: 1999, reason: "skip" },
  { input: "VX", meant: 5, reason: "order" },
];

export const INVALID_FORMS: InvalidRow[] = INVALID_SOURCE.map((f) => ({
  ...f,
  correct: toRoman(f.meant),
}));

/** A short list in columns, read down each one; the missing last cells are null. */
export function inColumns<T>(rows: T[], columns: number): (T | null)[][] {
  const height = Math.ceil(rows.length / columns);
  return Array.from({ length: height }, (_, r) =>
    Array.from({ length: columns }, (_, c) => rows[c * height + r] ?? null),
  );
}

/** A date split into its three numerals, for the worked date examples. */
export function romanDate(
  day: number,
  month: number,
  year: number,
): {
  day: string;
  month: string;
  year: string;
  /** Day first: IV.VII.MCMLXXVI. */
  dotted: string;
  /** Month first, as in the US: VII.IV.MCMLXXVI. */
  monthFirst: string;
} {
  const d = toRoman(day);
  const m = toRoman(month);
  const y = toRoman(year);
  return { day: d, month: m, year: y, dotted: `${d}.${m}.${y}`, monthFirst: `${m}.${d}.${y}` };
}
