import {
  GRADE_SCALES,
  type GradeBand,
  type GradeScaleId,
  calculateGrade,
  gradeFromPercent,
  gradeThresholds,
  wholePercentMark,
} from "@belun/tool-engines/math/grade-calculator";

/**
 * Reference tables for the grade-calculator pages. Every number printed on those pages is
 * computed here by the real engine at build time, so a table cannot disagree with the
 * calculator above it.
 *
 * They answer concrete questions such as "what grade is 12/15", "how many questions can
 * you miss on a 50 question test to get 80" or "grading scale for 60 questions", so the
 * answer is in the HTML, not behind a form.
 */

/** Test lengths in the short table at the top of the page. */
export const COMMON_LENGTHS = [10, 15, 20, 25, 30, 40, 50, 100] as const;

/** Every length from `from` to `to` inclusive. */
export function lengths(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export interface MissRow {
  total: number;
  /** Most questions you can miss and keep the letter, by letter. null = out of reach. */
  maxWrong: Record<string, number | null>;
}

/** "How many can you miss" for each test length, on one scale (whole questions, no curve). */
export function missTable(totals: readonly number[], scale: GradeScaleId): MissRow[] {
  const bands = GRADE_SCALES[scale];
  return totals.map((total) => {
    const maxWrong: Record<string, number | null> = {};
    for (const t of gradeThresholds({ total, bands })) maxWrong[t.letter] = t.maxWrong;
    return { total, maxWrong };
  });
}

/** The passing letters of a scale (everything but the lowest band), top first. */
export function passingLetters(scale: GradeScaleId): GradeBand[] {
  const bands = [...GRADE_SCALES[scale]].sort((a, b) => b.min - a.min);
  return bands.slice(0, -1);
}

/** Score of `correct` out of `total` on a scale: percent (2 decimals) and letter. */
export function scoreOf(correct: number, total: number, scale: GradeScaleId = "standard") {
  const r = calculateGrade({ total, wrong: total - correct, bands: GRADE_SCALES[scale] });
  return { percent: r.percent, letter: r.letter, points: r.gradePoints };
}

/** "90–100", "80–89", "below 60" for band `i` of a scale sorted high to low. */
export function bandRange(scale: GradeScaleId, i: number, below = "below"): string {
  const bands = [...GRADE_SCALES[scale]].sort((a, b) => b.min - a.min);
  const band = bands[i];
  if (!band) return "—";
  if (band.min === 0) return `${below} ${bands[i - 1]?.min ?? 0}`;
  return i === 0 ? `${band.min}–100` : `${band.min}–${(bands[i - 1]?.min ?? 101) - 1}`;
}

/**
 * The plus/minus band of one letter as "A- 90, A 93, A+ 97" — the three sub-grades
 * that share the letter, lowest first.
 */
export function plusMinusOf(letter: string): string {
  return [...GRADE_SCALES["plus-minus"]]
    .filter((b) => b.letter.replace(/[+-]$/, "") === letter && b.min > 0)
    .sort((a, b) => a.min - b.min)
    .map((b) => `${b.letter} ${b.min}`)
    .join(", ");
}

// ---------------------------------------------------------------------------
// RU page: «13 из 20 — какая оценка», «со скольки процентов начинается 5».
// ---------------------------------------------------------------------------

export interface MarkRange {
  letter: string;
  /** Lowest and highest whole score with this mark; null when no whole score gets it. */
  from: number | null;
  to: number | null;
}

/** Which whole scores out of `total` get each mark of a scale, top mark first. */
export function markRanges(total: number, scale: GradeScaleId): MarkRange[] {
  let top = total;
  return gradeThresholds({ total, bands: GRADE_SCALES[scale] }).map((t) => {
    const from = t.minCorrect;
    if (t.maxWrong === null || from > top) return { letter: t.letter, from: null, to: null };
    const row = { letter: t.letter, from, to: top };
    top = from - 1;
    return row;
  });
}

export interface ScoreRow {
  correct: number;
  percent: number;
  marks: Array<{
    letter: string /** Higher mark after rounding to a whole percent */;
    up: boolean;
  }>;
}

/**
 * Every whole score out of `total` with its percent and its mark on each scale, highest first.
 * Stops where all scales already give their lowest mark; `restTo` is the last of those scores.
 */
export function scoreRows(total: number, scales: readonly GradeScaleId[]) {
  const lowest = scales.map((id) => [...GRADE_SCALES[id]].sort((a, b) => a.min - b.min)[0]?.letter);
  const rows: ScoreRow[] = [];
  for (let correct = total; correct >= 0; correct--) {
    const marks = scales.map((id) => {
      const input = { total, wrong: total - correct, bands: GRADE_SCALES[id] };
      return {
        letter: calculateGrade(input).letter,
        up: wholePercentMark(input) !== null,
      };
    });
    if (marks.every((m, i) => m.letter === lowest[i] && !m.up)) return { rows, restTo: correct };
    rows.push({
      correct,
      percent: calculateGrade({ total, wrong: total - correct }).percent,
      marks,
    });
  }
  return { rows, restTo: -1 };
}

export interface PercentBand {
  from: number;
  to: number;
  /** Mark on each scale, in the order given. */
  letters: string[];
}

/** Whole-percent ranges inside which no scale changes its mark, highest first. */
export function percentBands(scales: readonly GradeScaleId[]): PercentBand[] {
  const mins = [...new Set(scales.flatMap((id) => GRADE_SCALES[id].map((b) => b.min)))].sort(
    (a, b) => b - a,
  );
  return mins.map((from, i) => ({
    from,
    to: i === 0 ? 100 : (mins[i - 1] ?? 101) - 1,
    letters: scales.map((id) =>
      gradeFromPercent(
        from,
        [...GRADE_SCALES[id]].sort((a, b) => b.min - a.min),
      ),
    ),
  }));
}
