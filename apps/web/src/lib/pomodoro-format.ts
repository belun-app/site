/** Spelled lengths and clock times, shared by the timer and the tables of its pages. */

export interface TimeUnits {
  hour: string;
  minute: string;
}

export const TIME_UNITS: Record<"en" | "ru", TimeUnits> = {
  en: { hour: "h", minute: "min" },
  ru: { hour: "ч", minute: "мин" },
};

const NBSP = " ";

/** 175 -> "2 h 55 min", 60 -> "1 h", 0 -> "0 min". */
export function spellMinutes(minutes: number, units: TimeUnits): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h}${NBSP}${units.hour}`);
  if (m || !h) parts.push(`${m}${NBSP}${units.minute}`);
  return parts.join(" ");
}

/** The reader's own format; the page language decides for a foreign browser. */
export function dateTime(
  ms: number,
  lang: "en" | "ru",
  options: Intl.DateTimeFormatOptions,
): string {
  const own = typeof navigator === "undefined" ? "" : navigator.language;
  const locale = own.toLowerCase().startsWith(lang) ? own : lang === "ru" ? "ru-RU" : "en-US";
  return new Intl.DateTimeFormat(locale, options).format(ms);
}

export function clockTime(ms: number, lang: "en" | "ru"): string {
  return dateTime(ms, lang, { hour: "numeric", minute: "2-digit" });
}

/** "{done} of {total}" with the values put in. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}
