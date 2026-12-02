/**
 * Reference tables for the JSON formatter pages. Every message, line:column and repaired
 * result printed on those pages comes out of the real engine at build time, so the table and
 * the tool above it cannot disagree. A snippet that stops failing (or stops being repairable)
 * fails the build instead of shipping a wrong row.
 */
import {
  type JsonErrorCode,
  fillErrorTemplate,
  formatJSON,
  locateError,
  repairJSON,
} from "@belun/tool-engines/dev/json-formatter";
import { ERROR_TEMPLATES, FIX_LABELS, type Lang } from "../tools/json-formatter/strings";

export interface ErrorRow {
  code: JsonErrorCode;
  /** The broken JSON as typed. */
  broken: string;
  /** "1:9" — where the formatter puts the caret. */
  at: string;
  /** The formatter's message in the page language. */
  message: string;
  /** What Fix JSON turns it into (compact). */
  fixed: string;
  /** The Fix JSON change list in the page language. */
  changes: string;
}

/** Real mistakes, one per row: what people paste from JS code, Python, configs and LLM chats. */
const BROKEN: string[] = [
  '{"name": "Ann", "age": 30,}',
  "{'name': 'Ann'}",
  '{name: "Ann"}',
  '{"a": 1 "b": 2}',
  '{"ok": True, "boss": None}',
  '{"ratio": NaN}',
  '{"port": 8080} // dev',
  '{"zip": 01234}',
  '{"note": "line 1\nline 2"}',
  '{"tags": ["a", "b"}',
  '{"user": {"id": 1}',
  "{“name”: “Ann”}",
];

export function errorRows(lang: Lang): ErrorRow[] {
  return BROKEN.map((broken) => {
    const error = locateError(broken);
    if (!error) throw new Error(`json-tables: ${JSON.stringify(broken)} is valid`);
    const repaired = repairJSON(broken, 0);
    if (!repaired.isValid || repaired.repaired === null)
      throw new Error(`json-tables: ${JSON.stringify(broken)} is not repairable`);
    return {
      code: error.code,
      broken,
      at: `${error.line}:${error.column}`,
      message: fillErrorTemplate(ERROR_TEMPLATES[lang][error.code], error),
      fixed: repaired.repaired,
      changes: repaired.fixes.map((f) => FIX_LABELS[lang][f.code]).join("; "),
    };
  });
}

export interface IndentRow {
  label: string;
  text: string;
  bytes: number;
}

/** One small API response laid out four ways, with the UTF-8 size of each. */
export function indentRows(lang: Lang): IndentRow[] {
  const sample = '{"id":7,"name":"Ann","roles":["admin","dev"],"active":true}';
  const ways: [string, number | string][] =
    lang === "ru"
      ? [
          ["2 пробела", 2],
          ["4 пробела", 4],
          ["Табуляция", "\t"],
          ["Минификация", 0],
        ]
      : [
          ["2 spaces", 2],
          ["4 spaces", 4],
          ["Tab", "\t"],
          ["Minified", 0],
        ];
  return ways.map(([label, indent]) => {
    const text = formatJSON(sample, indent).formatted;
    if (text === null) throw new Error("json-tables: sample is invalid");
    return { label, text, bytes: new TextEncoder().encode(text).length };
  });
}

/** JSON.parse loses digits past 2^53; the formatter keeps the lexeme. Shown on the page. */
export function bigNumberDemo(): { input: string; viaParse: string; ours: string } {
  const input = '{"id": 12345678901234567890}';
  const viaParse = JSON.stringify(JSON.parse(input));
  const ours = formatJSON(input, 0).formatted ?? "";
  if (viaParse === ours) throw new Error("json-tables: big-number demo no longer differs");
  return { input, viaParse, ours };
}
