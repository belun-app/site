/**
 * Number formatting and parsing for tool mounts, in the language of the page
 * (`<html lang>`). Thin wrapper over the pure, unit-tested
 * `@belun/tool-engines/_num`; see that file for the parsing rules.
 *
 *   formatNumber(1234.5)          EN "1,234.5"      RU "1 234,5"
 *   formatMoney(1062.5, "₽")      EN "₽1,062.50"    RU "1 062,50 ₽"
 *   formatPercent(16.5)           EN "16.5%"        RU "16,5 %"
 *   parseNum("3,5")               3.5 (NaN for junk, never 35)
 *
 * Inputs that take decimals should be `type="text" inputmode="decimal"`:
 * `type="number"` in a Russian-locale Chromium drops the comma, so "3,5"
 * arrives as "" or "35". Fields that accept negative values (temperatures,
 * growth rates, angles, percent change) use `inputmode="text"` instead,
 * because the iOS decimal keypad has no minus key.
 */
import {
  type FormatMoneyOptions,
  type FormatNumberOptions,
  type NumLang,
  type ParseDecimalResult,
  formatMoney as fmtMoney,
  formatNumber as fmtNumber,
  formatPercent as fmtPercent,
  normalizeLang,
  parseDecimal as parse,
} from "@belun/tool-engines/_num";

export type { FormatMoneyOptions, FormatNumberOptions, NumLang, ParseDecimalResult };

/** "ru" or "en", from `<html lang>`. */
export function pageLang(): NumLang {
  return normalizeLang(typeof document === "undefined" ? "en" : document.documentElement.lang);
}

/** BCP 47 locale for `Intl` / `toLocaleString` calls: "ru-RU" or "en-US". */
export function pageLocale(): string {
  return pageLang() === "ru" ? "ru-RU" : "en-US";
}

export function formatNumber(n: number, options?: FormatNumberOptions): string {
  return fmtNumber(n, pageLang(), options);
}

/** Integer with grouping: 12 345 / 12,345. */
export function formatInt(n: number): string {
  return fmtNumber(n, pageLang(), { maxDecimals: 0 });
}

export function formatMoney(n: number, symbol: string, options?: FormatMoneyOptions): string {
  return fmtMoney(n, symbol, pageLang(), options);
}

/** `n` is in percent units: formatPercent(16.5) -> "16.5%" / "16,5 %". */
export function formatPercent(n: number, options?: FormatNumberOptions): string {
  return fmtPercent(n, pageLang(), options);
}

export function parseDecimal(input: string | null | undefined): ParseDecimalResult {
  return parse(input, pageLang());
}

/** Drop-in for `Number.parseFloat(input)`: the number, or NaN for empty / junk input. */
export function parseNum(input: string | null | undefined): number {
  const r = parse(input, pageLang());
  return r.ok ? r.value : Number.NaN;
}

/** Reads a decimal from an input element (NaN when missing, empty or invalid). */
export function readNum(el: HTMLInputElement | HTMLTextAreaElement | null | undefined): number {
  return el ? parseNum(el.value) : Number.NaN;
}

/** Reads a decimal and falls back when the field is empty or invalid. */
export function readNumOr(
  el: HTMLInputElement | HTMLTextAreaElement | null | undefined,
  fallback: number,
): number {
  const n = readNum(el);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Writes a number into a text input the way the page writes numbers
 * (no grouping, so the user can keep editing): 3.5 -> "3,5" on RU.
 */
export function writeNum(
  el: HTMLInputElement | null | undefined,
  n: number,
  maxDecimals = 6,
): void {
  if (!el) return;
  el.value = Number.isFinite(n) ? fmtNumber(n, pageLang(), { maxDecimals, grouping: false }) : "";
}

export interface ArrowStepOptions {
  /** Increment per ArrowUp/ArrowDown press. Default 1 (Shift: ×10). */
  step?: number;
  min?: number;
  max?: number;
}

/**
 * Restores the ArrowUp/ArrowDown stepping that `type="number"` had, for a
 * `type="text" inputmode="decimal"` field. Fires an `input` event after each
 * step so the tool's existing listeners recalculate.
 */
export function bindArrowStep(
  el: HTMLInputElement | null | undefined,
  options: ArrowStepOptions = {},
): void {
  if (!el) return;
  const step = options.step ?? 1;
  const stepDecimals = (String(step).split(".")[1] ?? "").length;
  el.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const current = readNum(el);
    const delta = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
    let next = Number.isFinite(current) ? current + delta : (options.min ?? 0);
    if (options.min !== undefined) next = Math.max(options.min, next);
    if (options.max !== undefined) next = Math.min(options.max, next);
    const currentDecimals = Number.isFinite(current)
      ? (String(current).split(".")[1] ?? "").length
      : 0;
    const decimals = Math.min(6, Math.max(stepDecimals, currentDecimals));
    writeNum(el, Number(next.toFixed(decimals)), decimals);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
