import {
  NORMS_BY_AGE,
  NORMS_BY_FINGERS,
  NORMS_BY_SETUP,
  NORM_MEAN_WPM,
  NORM_MEDIAN_WPM,
  NORM_PAPER_MEAN_WPM,
  NORM_PARTICIPANTS,
  type NormGroup,
  PASSAGES_RU,
  SPEED_LEVELS,
  type SpeedLevel,
  charsPerWord,
  computeStats,
  scoreByRules,
  speedLevel,
  strokeCount,
  typingPercentile,
} from "@belun/tool-engines/utility/typing-speed-test";

/**
 * Reference tables for the typing-speed-test pages, computed by the engine that scores the
 * run: the same formulas, percentiles and key-press rules.
 */

export { NORM_PAPER_MEAN_WPM, NORM_PARTICIPANTS };

export const NORM_MEAN = { wpm: NORM_MEAN_WPM, cpm: Math.round(NORM_MEAN_WPM * 5) };
export const NORM_MEDIAN = { wpm: NORM_MEDIAN_WPM, cpm: Math.round(NORM_MEDIAN_WPM * 5) };

/** Characters of one standard typewritten page, spaces included. */
export const PAGE_CHARS = 1800;

export interface SpeedRow {
  wpm: number;
  cpm: number;
  percent: number;
  level: SpeedLevel;
  /** Minutes to type one page of PAGE_CHARS */
  pageMinutes: number;
  /** Real Russian words per minute at this speed */
  ruWords: number;
  /** Characters per hour, the unit of data entry jobs */
  perHour: number;
  /** Minutes to type 1,000 real English words */
  thousandMinutes: number;
}

/** Share of slower participants, rounded the way the result prints it. */
export function percentBelow(wpm: number): number {
  const p = typingPercentile(wpm);
  return p > 99 ? Math.min(99.9, Math.floor(p * 10) / 10) : Math.round(p);
}

export function speedRow(wpm: number): SpeedRow {
  const cpm = wpm * 5;
  return {
    wpm,
    cpm,
    percent: percentBelow(wpm),
    level: speedLevel(wpm),
    pageMinutes: PAGE_CHARS / cpm,
    ruWords: Math.round(cpm / charsPerWord("ru")),
    perHour: cpm * 60,
    thousandMinutes: (1000 * charsPerWord("en")) / cpm,
  };
}

/** The short table of the lead. */
export const LEAD_ROWS: SpeedRow[] = [20, 30, 40, 50, 60, 70, 80, 100].map(speedRow);

/** The full table. */
export const SPEED_ROWS: SpeedRow[] = [
  10, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120,
].map(speedRow);

export interface LevelRow {
  level: SpeedLevel;
  fromWpm: number;
  /** null for the open top band */
  toWpm: number | null;
  fromCpm: number;
  toCpm: number | null;
}

export const LEVEL_ROWS: LevelRow[] = SPEED_LEVELS.map(({ level, from }, i) => {
  const to = SPEED_LEVELS[i + 1]?.from ?? null;
  return {
    level,
    fromWpm: from,
    toWpm: to,
    fromCpm: from * 5,
    toCpm: to === null ? null : to * 5,
  };
});

/** Where a level starts, as a row of the speed table. */
export function levelStart(level: SpeedLevel): SpeedRow {
  const row = LEVEL_ROWS.find((r) => r.level === level);
  if (!row) throw new Error(`typing-tables: no level "${level}"`);
  return speedRow(row.fromWpm);
}

export interface GroupRow extends NormGroup {
  meanCpm: number;
  medianCpm: number;
  p90Cpm: number;
}

const withCpm = (g: NormGroup): GroupRow => ({
  ...g,
  meanCpm: Math.round(g.mean * 5),
  medianCpm: Math.round(g.median * 5),
  p90Cpm: Math.round(g.p90 * 5),
});

export const AGE_ROWS = NORMS_BY_AGE.map(withCpm);
export const FINGER_ROWS = NORMS_BY_FINGERS.map(withCpm);
export const SETUP_ROWS = NORMS_BY_SETUP.map(withCpm);

/** A group by key; the build fails when the copy names one that is not in the data. */
export function groupRow(rows: GroupRow[], key: string): GroupRow {
  const row = rows.find((r) => r.key === key);
  if (!row) throw new Error(`typing-tables: no group "${key}"`);
  return row;
}

export const RU_CHARS_PER_WORD = charsPerWord("ru");
export const EN_CHARS_PER_WORD = charsPerWord("en");

export interface StrokeRow {
  text: string;
  chars: number;
  strokes: number;
}

/** The same phrase bare and with capitals and punctuation, and a page of classic prose. */
export const STROKE_ROWS: StrokeRow[] = [
  "привет как дела",
  "Привет, как дела?",
  "Итого: 1 250 руб. (без НДС)",
  "ВНИМАНИЕ!",
].map((text) => ({ text, chars: text.length, strokes: strokeCount(text, "ru") }));

const prose = PASSAGES_RU.map((p) => p.text).join(" ");

/** Key presses per character of Russian prose, Shift included. */
export const STROKES_PER_CHAR = strokeCount(prose, "ru") / prose.length;

/** Characters per minute that make `strokes` key presses per minute in Russian prose. */
export const cpmFromStrokes = (strokes: number): number => Math.round(strokes / STROKES_PER_CHAR);

/**
 * One 15-second run by every rule: two letters fixed with Backspace on the way and one
 * typo left in the text.
 */
const EXAMPLE_WORDS = {
  ru: [
    ["на", "на"],
    ["набережной", "набережний"],
    ["появилось", "появилось"],
    ["новое", "новое"],
    ["лицо", "лицо"],
    ["дама", "дама"],
    ["с", "с"],
    ["собачкой", "собачкой"],
  ],
  en: [
    ["Some", "Some"],
    ["years", "years"],
    ["ago", "ago"],
    ["having", "havimg"],
    ["little", "little"],
    ["or", "or"],
    ["no", "no"],
    ["money", "money"],
    ["in", "in"],
    ["my", "my"],
    ["purse", "purse"],
  ],
} as const;

export const EXAMPLE_SECONDS = 15;
/** Letters typed and then deleted on the way */
export const EXAMPLE_FIXED = 2;

export function exampleRun(lang: "en" | "ru") {
  const attempts = EXAMPLE_WORDS[lang].map(([target, typed]) => ({ target, typed }));
  const ms = EXAMPLE_SECONDS * 1000;
  const chars = attempts.reduce((sum, a) => sum + a.typed.length + 1, 0);
  const stats = computeStats(attempts, ms);
  const wrong = attempts.find((a) => a.target !== a.typed);
  return {
    typed: attempts.map((a) => a.typed).join(" "),
    /** The word with the typo left in it */
    wrongTarget: wrong?.target ?? "",
    chars,
    stats,
    rules: scoreByRules(stats, chars + EXAMPLE_FIXED, ms),
  };
}
