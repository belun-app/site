import { formatNumber, formatPercent } from "@belun/tool-engines/_num";
import {
  HAND_TIMING_ERROR_MS,
  formatDuration,
  formatMark,
  handTimedMark,
  handTimingErrorPercent,
  lapPace,
  splitSeconds,
} from "@belun/tool-engines/utility/stopwatch-timer";

/**
 * Reference tables for the stopwatch pages. Every number in them comes out of the engine at
 * build time, so a table cannot disagree with the tool above it.
 */
type Lang = "en" | "ru";

const sep = (lang: Lang) => (lang === "ru" ? "," : ".");

/** "45 с", "1 мин 30 с", "1 ч 30 мин". */
export function spellTime(seconds: number, lang: Lang): string {
  const { h, m, s } = splitSeconds(seconds);
  const [hu, mu, su] = lang === "ru" ? ["ч", "мин", "с"] : ["h", "min", "s"];
  return [h ? `${h} ${hu}` : "", m ? `${m} ${mu}` : "", s ? `${s} ${su}` : ""]
    .filter(Boolean)
    .join(" ");
}

/** What a 0.3 s error of the finger means for measurements of different lengths. */
export function handErrorRows(lang: Lang): { measured: string; percent: string }[] {
  return [10, 30, 60, 300, 1800, 3600].map((s) => {
    const percent = handTimingErrorPercent(s * 1000);
    return {
      measured: spellTime(s, lang),
      percent: formatPercent(percent, lang, { maxDecimals: percent < 0.05 ? 3 : 2 }),
    };
  });
}

export const handErrorSeconds = (lang: Lang) =>
  formatNumber(HAND_TIMING_ERROR_MS / 1000, lang, { maxDecimals: 1 });

/** Stopwatch reading → what goes into the results sheet. */
const STADIUM_MS = [10_110, 12_300, 14_010, 59_930, 119_840];
const ROAD_MS = [1_230_020, 7_784_300];

export function markRows(lang: Lang): { reading: string; mark: string; stadium: boolean }[] {
  const row = (ms: number, stadium: boolean) => {
    const venue = stadium ? "stadium" : "road";
    return {
      reading: formatDuration(ms, true, sep(lang)).display,
      mark: formatMark(handTimedMark(ms, venue), venue, sep(lang)),
      stadium,
    };
  };
  return [...STADIUM_MS.map((ms) => row(ms, true)), ...ROAD_MS.map((ms) => row(ms, false))];
}

const KM_PER_MILE = 1.609344;

/** "6:26" from seconds. */
const clock = (seconds: number) =>
  formatDuration(Math.round(seconds) * 1000, false).display.replace(/^0/, "");

/** A 400 m lap → pace per km and mile, speed and the finish time of 5 and 10 km. */
export function lapPaceRows(lang: Lang) {
  return [75, 80, 84, 90, 96, 108, 120, 132, 144, 168].map((lapS) => {
    const pace = lapPace(lapS * 1000, 400);
    if (!pace) throw new Error(`no pace for a ${lapS} s lap`);
    const run = (km: number) =>
      formatDuration(Math.round(pace.secondsPerKm * km) * 1000, false).display;
    return {
      lap: clock(lapS),
      pace: pace.display,
      mile: clock(pace.secondsPerKm * KM_PER_MILE),
      kmh: formatNumber(pace.kmh, lang, { minDecimals: 1, maxDecimals: 1 }),
      run5: run(5),
      run10: run(10),
    };
  });
}

/** The lap the page uses in its worked example: 400 m in 1:36. */
export function exampleLap(lang: Lang) {
  const pace = lapPace(96_000, 400);
  if (!pace) throw new Error("no pace for the example lap");
  return {
    pace: pace.display,
    mile: clock(pace.secondsPerKm * KM_PER_MILE),
    kmh: formatNumber(pace.kmh, lang, { maxDecimals: 1 }),
  };
}

export interface CountdownRow {
  ru: string;
  en: string;
  /** Countdown lengths in seconds; every one becomes a link that sets the timer. */
  seconds: number[];
}

/** Countdown lengths people set most often: common practice, not a standard. */
const COUNTDOWNS: CountdownRow[] = [
  { ru: "Планка, стойка у стены", en: "Plank, wall sit", seconds: [30, 45, 60] },
  { ru: "Отдых между подходами", en: "Rest between sets", seconds: [90, 120, 180] },
  { ru: "Чистка зубов", en: "Brushing teeth", seconds: [120] },
  { ru: "Зелёный чай", en: "Green tea", seconds: [120, 180] },
  { ru: "Чёрный чай", en: "Black tea", seconds: [240, 300] },
  { ru: "Кофе во френч-прессе", en: "French press coffee", seconds: [240] },
  {
    ru: "Яйцо: всмятку, в мешочек, вкрутую",
    en: "Egg: runny, soft, hard",
    seconds: [240, 360, 600],
  },
  { ru: "Паста аль денте", en: "Pasta al dente", seconds: [480, 660] },
  { ru: "Доклад с регламентом", en: "Talk with a time slot", seconds: [420, 900, 1200] },
  { ru: "Помидор: работа, перерыв", en: "Pomodoro: work, break", seconds: [1500, 300] },
  { ru: "Урок", en: "School lesson", seconds: [2400, 2700] },
];

export interface CountdownLink {
  href: string;
  label: string;
}

const link = (seconds: number, lang: Lang): CountdownLink => ({
  href: `#timer=${seconds}`,
  label: spellTime(seconds, lang),
});

export function countdownRows(lang: Lang): { what: string; links: CountdownLink[] }[] {
  return COUNTDOWNS.map((row) => ({
    what: row[lang],
    links: row.seconds.map((s) => link(s, lang)),
  }));
}

/** Ready countdowns for the first screen. */
export function quickCountdowns(lang: Lang): CountdownLink[] {
  return [60, 120, 300, 600, 900, 1200, 1800, 3600].map((s) => link(s, lang));
}
