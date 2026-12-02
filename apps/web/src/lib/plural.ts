/**
 * Plural forms in the language of the page, on `Intl.PluralRules`.
 * Forms come from the page (`data-*`), "one|few|many" on RU, "one|other" on EN:
 *
 *   <div data-unit-cycle="цикл|цикла|циклов">     plural(5, el.dataset.unitCycle) -> "циклов"
 *   <div data-unit-cycle="cycle|cycles">          plural(5, el.dataset.unitCycle) -> "cycles"
 *
 * `countOf(5, forms)` -> "5 циклов" / "5 cycles", with the number formatted
 * for the page language.
 */
import { pluralForm } from "@belun/tool-engines/_plural";
import { formatNumber, pageLang } from "./num";

export { pluralCategory, pluralForm, ruPlural } from "@belun/tool-engines/_plural";

export function plural(n: number, forms: string | readonly string[] | undefined): string {
  if (!forms) return "";
  return pluralForm(n, forms, pageLang());
}

export function countOf(
  n: number,
  forms: string | readonly string[] | undefined,
  maxDecimals = 2,
): string {
  const num = formatNumber(n, { maxDecimals });
  const word = plural(n, forms);
  return word ? `${num}\u00a0${word}` : num;
}
