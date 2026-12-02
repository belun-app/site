import {
  type ChequeUnit,
  type CurrencyCode,
  type NumberToWordsOptions,
  type NumberToWordsResult,
  currencyMinorDigits,
  numberToWords,
} from "@belun/tool-engines/convert/number-to-words-converter";

/**
 * Reference tables for the English "amount in words" page. Every phrase printed on the page
 * comes out of the real converter at build time, so a table cannot disagree with the tool
 * above it (the propisyu-tables.ts pattern). A bad entry fails the build.
 */

function convert(value: string, options: NumberToWordsOptions = {}): NumberToWordsResult {
  const result = numberToWords(value, options);
  if (!result.ok) throw new Error(`amount-words-tables: ${value} → ${result.error}`);
  return result;
}

/** First letter upper-cased, the way the line opens on a cheque. */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The examples in the direct answer above the tool. */
export const LEAD = (() => {
  const usd = convert("1234.56", { currency: "usd" });
  const inr = convert("4500000", { currency: "inr", system: "indian", only: true });
  return {
    figure: `$${usd.grouped}`,
    cheque: capitalise(usd.cheque),
    words: capitalise(usd.currencyWords),
    rupeeFigure: `₹${inr.grouped}`,
    rupeeWords: capitalise(inr.currencyWords),
    usOne: convert("101").words,
    ukOne: convert("101", { andStyle: "uk" }).words,
  };
})();

export interface AmountRow {
  figure: string;
  cheque: string;
  words: string;
}

/**
 * Common amounts, plus amounts with cents written out (4462.50, 100.00). Cheque line
 * without a currency, then dollars and cents.
 */
export const COMMON_AMOUNTS: AmountRow[] = [
  "19.99",
  "100.00",
  "250",
  "500",
  "1000",
  "1234.56",
  "1500",
  "2500",
  "4462.50",
  "5000",
  "10000",
  "25000",
  "50000",
  "100000",
  "606000",
  "1000000",
].map((value) => {
  const r = convert(value, { currency: "usd" });
  return {
    figure: `$${r.grouped}`,
    cheque: capitalise(r.cheque),
    words: capitalise(r.currencyWords),
  };
});

export interface IndianRow {
  indian: string;
  indianWords: string;
  international: string;
  internationalWords: string;
}

/** Lakh and crore against million and billion, for amounts people often need converted. */
export const INDIAN_ROWS: IndianRow[] = [
  "504000",
  "640000",
  "4500000",
  "100000",
  "1000000",
  "10000000",
  "25000000",
  "100000000",
  "1000000000",
  "10000000000",
].map((value) => {
  const indian = convert(value, { system: "indian" });
  const intl = convert(value);
  return {
    indian: indian.grouped,
    indianWords: indian.words,
    international: intl.grouped,
    internationalWords: intl.words,
  };
});

export interface ScaleRow {
  name: string;
  zeros: number;
  figure: string;
}

/** Scale names the converter knows, with the number of zeros each one carries. */
export const SCALES: ScaleRow[] = [
  ...[3, 6, 9, 12, 15, 18].map((zeros) => {
    const r = convert(`1${"0".repeat(zeros)}`);
    return { name: r.words, zeros, figure: r.grouped };
  }),
  ...[5, 7].map((zeros) => {
    const r = convert(`1${"0".repeat(zeros)}`, { system: "indian" });
    return { name: `${r.words} (Indian)`, zeros, figure: r.grouped };
  }),
].sort((a, b) => a.zeros - b.zeros);

export interface CurrencyRow {
  label: string;
  /** ISO 4217 code, upper case: "KWD". */
  code: string;
  /** How the major unit divides: "100 cents", "1,000 fils", "no coins". */
  split: string;
  /** One unit and the smallest coin: 1.01, 1.001, or plain 1 for yen. */
  one: string;
  /** Two and a half units: 2.50, 2.500, or 2 for yen. */
  many: string;
  /** Cheque line for 1,234.50 (1,235 for yen). */
  cheque: string;
}

/**
 * Singular, plural and the cheque fraction of each unit, all taken from the converter's own
 * currency table, so three-decimal dinars and whole yen show exactly what the tool prints.
 */
export const CURRENCY_ROWS: CurrencyRow[] = (
  [
    { label: "Dollar (US, Canada, Australia)", code: "usd" },
    { label: "Euro", code: "eur" },
    { label: "Pound sterling", code: "gbp" },
    { label: "Swiss franc", code: "chf" },
    { label: "Indian rupee", code: "inr" },
    { label: "Pakistani rupee", code: "pkr" },
    { label: "Bangladeshi taka", code: "bdt" },
    { label: "UAE dirham", code: "aed" },
    { label: "Saudi riyal", code: "sar" },
    { label: "Qatari riyal", code: "qar" },
    { label: "Kuwaiti dinar", code: "kwd" },
    { label: "Bahraini dinar", code: "bhd" },
    { label: "Omani rial", code: "omr" },
    { label: "South African rand", code: "zar" },
    { label: "Nigerian naira", code: "ngn" },
    { label: "Kenyan shilling", code: "kes" },
    { label: "Philippine peso", code: "php" },
    { label: "Japanese yen", code: "jpy" },
    { label: "Russian ruble", code: "rub" },
    { label: "Ukrainian hryvnia", code: "uah" },
  ] as { label: string; code: CurrencyCode }[]
).map(({ label, code }) => {
  const digits = currencyMinorDigits(code);
  const one = convert(digits ? `1.${"0".repeat(digits - 1)}1` : "1", { currency: code });
  const many = convert(digits ? "2.5" : "2", { currency: code });
  return {
    label,
    code: code.toUpperCase(),
    // The plural coin name is the last word of "two dollars and fifty cents".
    split: digits
      ? `${(10 ** digits).toLocaleString("en-US")} ${many.currencyWords.split(" ").pop()}`
      : "no coins",
    one: one.currencyWords,
    many: many.currencyWords,
    cheque: capitalise(convert("1234.5", { currency: code }).cheque),
  };
});

/** "dollars and 56/100", "and 56/100 dollars", or no unit: the three cheque forms. */
export const CHEQUE_UNIT_ROWS: { form: string; line: string }[] = (
  [
    { form: "Unit before the cents (default)", unit: "before" },
    { form: "Unit after the cents", unit: "after" },
    { form: "No unit: DOLLARS is printed on the check", unit: "omit" },
  ] as { form: string; unit: ChequeUnit }[]
).map(({ form, unit }) => ({
  form,
  line: capitalise(convert("1234.56", { currency: "usd", chequeUnit: unit }).cheque),
}));

/** Three-decimal currencies: the cheque fraction is over 1,000. */
export const DINAR = (() => {
  const r = convert("1250.75", { currency: "kwd" });
  return {
    figure: `KWD ${r.groupedMoney}`,
    cheque: capitalise(r.cheque),
    words: capitalise(r.currencyWords),
  };
})();

export interface StyleRow {
  figure: string;
  us: string;
  uk: string;
}

/** Where American and British English differ: only the "and". */
export const US_UK_ROWS: StyleRow[] = ["101", "115", "1005", "2350", "1000001"].map((value) => ({
  figure: convert(value).grouped,
  us: convert(value).words,
  uk: convert(value, { andStyle: "uk" }).words,
}));

/** Where the hyphen goes: compounds 21–99 only. */
export const HYPHEN_ROWS: { figure: string; words: string }[] = ["42", "142", "200", "3465"].map(
  (value) => {
    const r = convert(value);
    return { figure: r.grouped, words: r.words };
  },
);
