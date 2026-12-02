import { dayOffset } from "@belun/tool-engines/utility/pomodoro-timer";
import { clockTime, dateTime, fill } from "../../lib/pomodoro-format";
import type { PomodoroScriptStrings } from "../../lib/pomodoro-strings";

type Lang = "en" | "ru";

/** "at 4:55 PM", "at 4:55 AM tomorrow", "at 4:55 AM on November 27". */
export function momentOf(ms: number, now: number, lang: Lang, s: PomodoroScriptStrings): string {
  const days = dayOffset(ms, now);
  return fill(days <= 0 ? s.at : days === 1 ? s.atTomorrow : s.atDate, {
    time: clockTime(ms, lang),
    date: dateTime(ms, lang, { month: "long", day: "numeric" }),
  });
}

/** "Thursday, November 26" */
export function dayName(ms: number, lang: Lang): string {
  return dateTime(ms, lang, { weekday: "long", month: "long", day: "numeric" });
}
