import { formatNumber } from "@belun/tool-engines/_num";
import {
  AGE_NORMS,
  type AgeId,
  type NightRow,
  calculateSleep,
  checkNight,
  formatClock,
  nightTimeline,
  parseClock,
  sleepExactly,
} from "@belun/tool-engines/math/sleep-calculator";

/**
 * Reference tables for the sleep-calculator pages. Every clock time printed on those pages
 * comes out of the real engine at build time rather than being typed in, so a table cannot
 * silently disagree with the calculator sitting above it.
 *
 * They answer concrete questions such as "when to go to bed to get up at 7" or "when
 * will I wake up if I go to bed at 23:00". Someone asking that wants the number, not a
 * form to fill in, so the answer is in the HTML.
 */

/** Cycle length and fall-asleep buffer the tables assume — the calculator's own defaults. */
export const TABLE_CYCLE_MINUTES = 90;
export const TABLE_FALL_ASLEEP_MINUTES = 15;

/** Cycle counts the tables show, in the order the columns appear. */
export const BEDTIME_CYCLES = [6, 5, 4] as const;
export const WAKEUP_CYCLES = [4, 5, 6] as const;

export interface SleepRow {
  /** The anchor the reader knows — a wake-up time, or a bedtime. Always "HH:MM". */
  anchor: string;
  /** Answers keyed by cycle count, each an "HH:MM" clock time. */
  byCycles: Record<number, string>;
}

/** Build "HH:MM" anchors from `fromMinutes` to `toMinutes` inclusive, every `stepMinutes`. */
function anchors(fromMinutes: number, toMinutes: number, stepMinutes: number): string[] {
  const out: string[] = [];
  for (let m = fromMinutes; m <= toMinutes; m += stepMinutes) out.push(formatClock(m));
  return out;
}

function rowsFor(anchorList: string[], mode: "bedtime" | "wakeup", cycles: number[]): SleepRow[] {
  const minCycles = Math.min(...cycles);
  const maxCycles = Math.max(...cycles);
  return anchorList.map((anchor) => {
    const result = calculateSleep({
      mode,
      time: anchor,
      cycleMinutes: TABLE_CYCLE_MINUTES,
      fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
      minCycles,
      maxCycles,
    });
    if (!result.valid) throw new Error(`sleep-tables: engine rejected anchor ${anchor}`);
    const byCycles: Record<number, string> = {};
    for (const option of result.options) byCycles[option.cycles] = option.time;
    for (const c of cycles) {
      if (!byCycles[c]) throw new Error(`sleep-tables: no ${c}-cycle option for ${anchor}`);
    }
    return { anchor, byCycles };
  });
}

/**
 * "I must be up at X — when do I switch off the light?" Alarm times from 05:00 to 10:00 in
 * half-hour steps, which covers the alarm times people actually set.
 */
export const BEDTIME_ROWS: SleepRow[] = rowsFor(anchors(5 * 60, 10 * 60, 30), "bedtime", [
  ...BEDTIME_CYCLES,
]);

/**
 * "I am going to bed at X — when should the alarm go off?" Bedtimes from 21:00 through
 * 02:00 the next morning, again in half-hour steps.
 */
export const WAKEUP_ROWS: SleepRow[] = rowsFor(anchors(21 * 60, 26 * 60, 30), "wakeup", [
  ...WAKEUP_CYCLES,
]);

/** Pull one row out of a table, so the copy of the pages quotes the engine. */
export function rowFor(rows: SleepRow[], anchor: string): SleepRow {
  const found = rows.find((r) => r.anchor === anchor);
  if (!found) throw new Error(`sleep-tables: no row for ${anchor}`);
  return found;
}

/** Hours of sleep a given number of 90-minute cycles buys: "7,5" on RU, "7.5" on EN. */
export function cycleHours(cycles: number, lang: "en" | "ru"): string {
  return formatNumber((cycles * TABLE_CYCLE_MINUTES) / 60, lang, { maxDecimals: 1 });
}

/** The night between a bedtime and an alarm, with the tables' fall-asleep buffer. */
export function nightBetween(bed: string, wake: string) {
  const night = checkNight({ bed, wake, fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES });
  if (!night.valid) throw new Error(`sleep-tables: no night for ${bed}-${wake}`);
  return {
    restMinutes: night.restMinutes,
    hours: Math.floor(night.sleepMinutes / 60),
    minutes: night.sleepMinutes % 60,
  };
}

/** Last coffee: six hours before the five-cycle bedtime for a 07:00 alarm. */
export const LAST_COFFEE = formatClock(
  (parseClock(rowFor(BEDTIME_ROWS, "07:00").byCycles[5]) ?? 0) - 6 * 60,
);

/** 465 -> "7:45". */
export function hoursMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Bedtime the phase and accuracy tables are worked out for. */
export const NIGHT_BED = "23:00";
const NIGHT_BED_MINUTES = parseClock(NIGHT_BED) ?? 0;

/** Six cycles from `NIGHT_BED`, on the clock: "фазы сна по часам". */
export const NIGHT_ROWS: NightRow[] = nightTimeline({
  bedMinutes: NIGHT_BED_MINUTES,
  sleepMinutes: 6 * TABLE_CYCLE_MINUTES,
  cycleMinutes: TABLE_CYCLE_MINUTES,
  fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
});

/** "Сколько часов сна, если лечь в 23 и встать в 7": bedtimes against alarms. */
export const HOURS_WAKES = ["06:00", "06:30", "07:00", "07:30", "08:00"] as const;

export interface HoursRow {
  bed: string;
  cells: { wake: string; sleep: string; minutes: number; verdict: "below" | "within" | "above" }[];
}

export const HOURS_ROWS: HoursRow[] = anchors(21 * 60, 26 * 60, 30).map((bed) => ({
  bed,
  cells: HOURS_WAKES.map((wake) => {
    const night = checkNight({
      bed,
      wake,
      cycleMinutes: TABLE_CYCLE_MINUTES,
      fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
    });
    if (!night.valid) throw new Error(`sleep-tables: no night for ${bed}-${wake}`);
    return {
      wake,
      sleep: hoursMinutes(night.sleepMinutes),
      minutes: night.sleepMinutes,
      verdict: night.verdict,
    };
  }),
}));

/** Cycle lengths of the accuracy table; 96 is the measured median (Cajochen et al., 2024). */
export const SPREAD_CYCLES = [80, 90, 96, 110] as const;
export const SPREAD_COUNTS = [4, 5, 6] as const;

/** When cycles 4–6 end after going to bed at `NIGHT_BED`, for several real cycle lengths. */
export const SPREAD_ROWS = SPREAD_CYCLES.map((cycleMinutes) => {
  const result = calculateSleep({
    mode: "wakeup",
    time: NIGHT_BED,
    cycleMinutes,
    fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
    minCycles: SPREAD_COUNTS[0],
    maxCycles: SPREAD_COUNTS[SPREAD_COUNTS.length - 1],
  });
  return { cycleMinutes, ends: result.options.map((o) => o.time) };
});

/** Minutes between the earliest and the latest end of the fifth cycle in `SPREAD_ROWS`. */
export const SPREAD_FIFTH_MINUTES =
  (SPREAD_CYCLES[SPREAD_CYCLES.length - 1] - SPREAD_CYCLES[0]) * 5;

export interface NormRow {
  id: AgeId;
  /** "7–9". */
  hours: string;
  /** Bedtimes for an alarm at `NORM_WAKE`, or null where naps make a bedtime meaningless. */
  bedtimes: { earliest: string; latest: string } | null;
}

export const NORM_WAKE = "07:00";

/** Recommended sleep by age, with the bedtime window for a 07:00 alarm. */
export const NORM_ROWS: NormRow[] = AGE_NORMS.map((norm) => {
  const bedFor = (hours: number): string => {
    const exact = sleepExactly({
      mode: "bedtime",
      time: NORM_WAKE,
      sleepMinutes: hours * 60,
      fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
    });
    if (!exact) throw new Error(`sleep-tables: no bedtime for ${hours} h`);
    return exact.time;
  };
  return {
    id: norm.id,
    hours: `${norm.min}–${norm.max}`,
    bedtimes: norm.cycles ? { earliest: bedFor(norm.max), latest: bedFor(norm.min) } : null,
  };
});

/** Bedtime for exactly `hours` of sleep before an alarm. */
export function exactBedtime(wake: string, hours: number): string {
  const exact = sleepExactly({
    mode: "bedtime",
    time: wake,
    sleepMinutes: hours * 60,
    fallAsleepMinutes: TABLE_FALL_ASLEEP_MINUTES,
  });
  if (!exact) throw new Error(`sleep-tables: no bedtime for ${hours} h before ${wake}`);
  return exact.time;
}
