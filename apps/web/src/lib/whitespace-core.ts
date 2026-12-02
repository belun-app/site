import {
  DEFAULT_OPTIONS,
  FILLER_CODE_POINTS,
  UNICODE_CODE_POINTS,
  type WhitespaceOptions,
  cleanWhitespace,
} from "@belun/tool-engines/text/whitespace-remover";

/** Shared by the Russian and English whitespace tables: everything here runs the real engine. */

export const ch = (cp: number): string => String.fromCodePoint(cp);

export const codeOf = (cp: number): string => `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;

export const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** "U+2000–200A" for a run of code points, "U+00A0" for one. */
export const codeRange = (cps: number[]): string =>
  cps.length > 1 ? `${codeOf(cps[0])}–${codeOf(cps[cps.length - 1]).slice(2)}` : codeOf(cps[0]);

export function same<T>(values: T[], label: string): T {
  if (new Set(values).size !== 1) throw new Error(`whitespace-tables: mixed row ${label}`);
  return values[0];
}

/** Clean an example and fail the build if the mode does nothing to it. */
export function exampleOf(label: string, before: string, options: WhitespaceOptions): string {
  const after = cleanWhitespace(before, options);
  if (after === before) throw new Error(`whitespace-tables: mode ${label} changes nothing`);
  return after;
}

const NOTHING: WhitespaceOptions = {
  ...DEFAULT_OPTIONS,
  collapseSpaces: false,
  trimLines: false,
  collapseBlankLines: false,
  normalizeUnicode: false,
};

/** What one rule does to a character between two letters. */
export function actionOf(
  cp: number,
  rule: "normalizeUnicode" | "removeFillers",
): "space" | "delete" {
  const out = cleanWhitespace(`x${ch(cp)}y`, { ...NOTHING, [rule]: true });
  if (out === "x y") return "space";
  if (out === "xy") return "delete";
  throw new Error(`whitespace-tables: ${codeOf(cp)} → ${JSON.stringify(out)}`);
}

/** Fail the build when a table and the rule it describes list different characters. */
export function assertListed(cps: number[], rule: "normalizeUnicode" | "removeFillers"): void {
  const known = rule === "normalizeUnicode" ? UNICODE_CODE_POINTS : FILLER_CODE_POINTS;
  const sorted = (list: readonly number[]) => [...list].sort((a, b) => a - b).join();
  if (sorted(cps) !== sorted(known))
    throw new Error("whitespace-tables: the character table and the engine disagree");
}
