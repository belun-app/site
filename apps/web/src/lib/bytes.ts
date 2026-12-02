/**
 * File sizes in the language of the page: "1.5 MB" on EN, "1,5 МБ" on RU.
 * Wrapper over the unit-tested `@belun/tool-engines/_bytes`.
 */
import { type FormatBytesOptions, formatBytes as fmtBytes } from "@belun/tool-engines/_bytes";
import { pageLang } from "./num";

export function formatBytes(bytes: number, options?: FormatBytesOptions): string {
  return fmtBytes(bytes, pageLang(), options);
}
