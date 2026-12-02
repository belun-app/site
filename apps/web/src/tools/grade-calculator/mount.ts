import {
  type CustomScaleProblem,
  GRADE_SCALES,
  type GradeBand,
  type GradeChartRow,
  type GradeScaleId,
  type ScoreProblem,
  buildGradeChart,
  calculateGrade,
  customScale,
  gradeChartLength,
  gradeThresholds,
  nextMark,
  parseScore,
  wholePercentMark,
} from "@belun/tool-engines/math/grade-calculator";
import { bindCopy } from "../../lib/copy";
import { bindArrowStep, formatNumber, readNum, writeNum } from "../../lib/num";

/** Scales whose letters have 4.0 grade points worth showing. */
const GPA_SCALES = new Set(["standard", "plus-minus", "seven-point", "custom"]);

const INVALID_RING = ["ring-2", "ring-red-400"];

export function mount(container: HTMLElement): void {
  const totalEl = container.querySelector<HTMLInputElement>("[data-total]");
  const wrongEl = container.querySelector<HTMLInputElement>("[data-wrong]");
  const rightEl = container.querySelector<HTMLInputElement>("[data-right]");
  const curveEl = container.querySelector<HTMLInputElement>("[data-curve]");
  const scaleEl = container.querySelector<HTMLSelectElement>("[data-scale]");
  const decimalsEl = container.querySelector<HTMLSelectElement>("[data-decimals]");
  const resetEl = container.querySelector<HTMLButtonElement>("[data-reset]");
  // Optional controls: a page without them works as before.
  const quickEl = container.querySelector<HTMLInputElement>("[data-quick]");
  const quickNoteEl = container.querySelector<HTMLElement>("[data-quick-note]");
  const stepEl = container.querySelector<HTMLSelectElement>("[data-step]");
  const fieldNoteEl = container.querySelector<HTMLElement>("[data-field-note]");
  const customEl = container.querySelector<HTMLElement>("[data-custom]");
  const customNoteEl = container.querySelector<HTMLElement>("[data-custom-note]");
  const customInputs = [...container.querySelectorAll<HTMLInputElement>("[data-custom-min]")];
  const pointsEl = container.querySelector<HTMLElement>("[data-points]");
  const copyChartEl = container.querySelector<HTMLButtonElement>("[data-copy-chart]");
  const nextEl = container.querySelector<HTMLElement>("[data-next]");
  const alsoEl = container.querySelector<HTMLElement>("[data-also]");
  const roundNoteEl = container.querySelector<HTMLElement>("[data-round-note]");

  const percentEl = container.querySelector<HTMLElement>("[data-percent]");
  const letterEl = container.querySelector<HTMLElement>("[data-letter]");
  const scoreEl = container.querySelector<HTMLElement>("[data-score]");
  const rawEl = container.querySelector<HTMLElement>("[data-raw-percent]");
  const rawRowEl = container.querySelector<HTMLElement>("[data-raw-row]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const thresholdsEl = container.querySelector<HTMLElement>("[data-thresholds]");
  const chartEl = container.querySelector<HTMLElement>("[data-chart]");
  const chartNoteEl = container.querySelector<HTMLElement>("[data-chart-note]");

  if (!totalEl || !wrongEl) return;

  const label = (name: string, fallback: string) =>
    container.getAttribute(`data-label-${name}`) ?? fallback;

  const PASS = label("pass", "Passing");
  const FAIL = label("fail", "Failing");
  const OF = label("of", "of");
  const CHART_NOTE = label("chart-note", "Showing the first {n} rows.");
  const ANY = label("any", "any");
  const POINTS = label("points", "{p} grade points on a 4.0 scale");
  const QUICK_FORMAT = label("quick-format", "Write it as 12/15, 12 out of 15 or -3/20.");
  const QUICK_ERRORS: Partial<Record<ScoreProblem, string>> = {
    range: label("quick-range", "The score is larger than the total."),
    "wrong-range": label("quick-wrong-range", "More wrong answers than questions."),
    zero: label("quick-zero", "The total must be greater than zero."),
  };
  const CUSTOM_PROBLEMS: Record<CustomScaleProblem["reason"], string> = {
    empty: label("custom-empty", "{letter} has no percentage."),
    range: label("custom-range", "{letter} must be above 0 and at most 100%."),
    order: label("custom-order", "{letter} must be below {above} ({min}%)."),
  };
  const CUSTOM_LEFT_OUT = label("custom-left-out", "Left out of the scale: {letters}.");
  const BAD_TOTAL = label("bad-total", "The total must be a number above 0.");
  const BAD_WRONG = label("bad-wrong", "Number wrong must be from 0 to {total}.");
  const BAD_RIGHT = label("bad-right", "Number right must be from 0 to {total}.");
  // Marks that are words (Pass / Fail) come from the page in its language:
  // data-letter-pass="Зачёт". Number and letter marks are shown as they are.
  const mark = (letter: string) =>
    container.getAttribute(`data-letter-${letter.toLowerCase()}`) ?? letter;

  const num = (el: HTMLInputElement | null): number => readNum(el);
  // Engine values are already rounded to the chosen decimals; this only localises them.
  // The page text writes percentages without a space ("88,57%"), so the tool does too.
  const n = (v: number) => formatNumber(v, { maxDecimals: 6 });
  const pc = (v: number) => `${n(v)}%`;

  /** The teacher's own cut-offs; impossible ones are marked, explained and left out. */
  function customBands(): GradeBand[] {
    const letters = customInputs.map((input) => input.dataset.customMin ?? "");
    const mins: Record<string, number> = {};
    for (const input of customInputs) mins[input.dataset.customMin ?? ""] = num(input);
    const { bands: scale, problems } = customScale(mins, letters, customEl?.dataset.customLowest);
    const invalid = problems.map((p) => p.letter);
    for (const input of customInputs) {
      flag(input, invalid.includes(input.dataset.customMin ?? ""));
    }
    const lines = problems.map((p) =>
      CUSTOM_PROBLEMS[p.reason]
        .replace("{letter}", p.letter)
        .replace("{above}", p.above?.letter ?? "")
        .replace("{min}", n(p.above?.min ?? 0)),
    );
    if (lines.length) lines.push(CUSTOM_LEFT_OUT.replace("{letters}", invalid.join(", ")));
    say(customNoteEl, lines.join(" "));
    return scale;
  }

  function bands(): GradeBand[] {
    const id = scaleEl?.value ?? "standard";
    if (id === "custom") return customBands();
    return GRADE_SCALES[id as GradeScaleId] ?? GRADE_SCALES.standard;
  }

  function step(): number {
    const value = Number.parseFloat(stepEl?.value ?? "1");
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  function decimals(): number {
    const value = Number.parseInt(decimalsEl?.value ?? "2", 10);
    return Number.isFinite(value) ? value : 2;
  }

  function flag(el: HTMLElement | null, invalid: boolean) {
    for (const cls of INVALID_RING) el?.classList.toggle(cls, invalid);
    if (invalid) el?.setAttribute("aria-invalid", "true");
    else el?.removeAttribute("aria-invalid");
  }

  /** Text of a note, hidden when there is nothing to say. */
  function say(el: HTMLElement | null, text: string) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("hidden", text === "");
  }

  /**
   * A text field (inputmode="decimal") accepts any key, unlike type="number":
   * drop letters as they are typed so "abc" never sits in a number box.
   * Digits, separators, grouping spaces and a minus sign stay.
   */
  function keepNumeric(el: HTMLInputElement) {
    const pattern = /[^\d.,\s −-]/g;
    const value = el.value;
    const clean = value.replace(pattern, "");
    if (clean === value) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(pattern, "").length;
    el.value = clean;
    try {
      el.setSelectionRange(before, before);
    } catch {
      // Not focusable right now; the value is what matters.
    }
  }

  /** Keep the wrong/right pair consistent after whichever field the user touched. */
  function sync(source: "total" | "wrong" | "right") {
    const total = num(totalEl);
    if (!Number.isFinite(total) || total <= 0) return;

    if (source === "right") {
      const right = num(rightEl);
      if (Number.isFinite(right)) writeNum(wrongEl, total - clamp(right, total));
      rightBad = Number.isFinite(right) && right !== clamp(right, total);
      return;
    }

    rightBad = false;
    const wrong = num(wrongEl);
    // An empty "wrong" box scores as 0 wrong, so "right" shows the full total.
    if (rightEl) writeNum(rightEl, Number.isFinite(wrong) ? total - clamp(wrong, total) : total);
  }

  /** The engine scores a count outside 0…total as the nearest end; the fields follow it. */
  function clamp(value: number, total: number): number {
    return Math.min(Math.max(value, 0), total);
  }

  /** The number right is outside 0…total. */
  let rightBad = false;
  /** The score box holds a score that was rejected: nothing to show until it is fixed. */
  let quickBad = false;

  function renderThresholds(total: number, curve: number, scale: GradeBand[]) {
    if (!thresholdsEl) return;
    thresholdsEl.replaceChildren();

    const rows = gradeThresholds({
      total,
      curve,
      decimals: decimals(),
      bands: scale,
      step: step(),
    });

    for (const row of rows) {
      const tr = document.createElement("tr");
      tr.className = "border-t border-zinc-200 dark:border-zinc-800";

      const cells = [
        mark(row.letter),
        `${pc(row.minPercent)}+`,
        n(row.minCorrect),
        row.maxWrong === null ? "—" : row.maxWrong >= total ? ANY : n(row.maxWrong),
      ];

      cells.forEach((text, i) => {
        const td = document.createElement("td");
        td.className =
          i === 0
            ? "py-1.5 pr-4 font-semibold"
            : "py-1.5 pr-4 tabular-nums text-zinc-600 dark:text-zinc-400";
        td.textContent = text;
        tr.appendChild(td);
      });

      thresholdsEl.appendChild(tr);
    }
  }

  function renderChart(total: number, curve: number, currentWrong: number, scale: GradeBand[]) {
    if (!chartEl) return;
    chartEl.replaceChildren();

    const rows = buildGradeChart({
      total,
      curve,
      decimals: decimals(),
      bands: scale,
      step: step(),
    });
    chartRows = rows;

    for (const row of rows) {
      const tr = document.createElement("tr");
      const current = row.wrong === currentWrong;
      tr.className = current
        ? "border-t border-zinc-200 dark:border-zinc-800 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "border-t border-zinc-200 dark:border-zinc-800";

      const cells = [n(row.wrong), n(row.correct), pc(row.percent), mark(row.letter)] as const;

      cells.forEach((text, i) => {
        const td = document.createElement("td");
        td.className = `py-1 pr-4 tabular-nums${i === 3 ? " font-semibold" : ""}`;
        td.textContent = text;
        tr.appendChild(td);
      });

      chartEl.appendChild(tr);
    }

    const truncated = rows.length > 0 && rows.length < gradeChartLength(total, step());
    if (chartNoteEl) {
      chartNoteEl.textContent = truncated ? CHART_NOTE.replace("{n}", String(rows.length)) : "";
      chartNoteEl.classList.toggle("hidden", !truncated);
    }
  }

  let chartRows: GradeChartRow[] = [];

  /** The chart as tab-separated text: it pastes into a spreadsheet as a table. */
  function chartText(): string {
    if (!chartRows.length || !chartEl) return "";
    const head = [...(chartEl.closest("table")?.querySelectorAll("thead th") ?? [])].map(
      (th) => th.textContent?.trim() ?? "",
    );
    const lines = chartRows.map((r) =>
      [n(r.wrong), n(r.correct), pc(r.percent), mark(r.letter)].join("\t"),
    );
    return [head.join("\t"), ...lines].join("\n");
  }

  /** "12/15", "-3/20" or "3 wrong out of 20" typed in one box fills the two fields. */
  function applyQuick(final: boolean) {
    if (!quickEl) return;
    const parsed = parseScore(quickEl.value);
    let error = "";
    if (parsed.ok) {
      writeNum(totalEl, parsed.total);
      writeNum(wrongEl, parsed.wrong);
    } else if (parsed.reason !== "empty") {
      // Half-typed "12/" is not an error yet; it becomes one when the field is left.
      error = QUICK_ERRORS[parsed.reason] ?? (final ? QUICK_FORMAT : "");
    }
    quickBad = error !== "";
    flag(quickEl, quickBad);
    say(quickNoteEl, error);
    update(parsed.ok ? "wrong" : "other");
  }

  function clearQuick() {
    if (!quickEl || quickEl.value === "") return;
    quickEl.value = "";
    quickBad = false;
    flag(quickEl, false);
    say(quickNoteEl, "");
  }

  /** Optional lines under the result: the next mark, other scales, rounding. */
  function renderHints(wrong: number, total: number, curve: number, scale: GradeBand[]) {
    const input = { total, wrong, curve, decimals: decimals(), bands: scale };
    if (nextEl) {
      const next = nextMark({ ...input, step: step() });
      say(
        nextEl,
        next
          ? (nextEl.dataset.next ?? "")
              .replace("{mark}", mark(next.letter))
              .replace("{missing}", n(next.missing))
              .replace("{needed}", n(next.needed))
              .replace("{total}", n(total))
          : "",
      );
    }

    if (alsoEl) {
      // data-also-scales="five-point=85/70/50|kz-sor-soch=СОР/СОЧ"
      const parts = (alsoEl.dataset.alsoScales ?? "")
        .split("|")
        .map((pair) => pair.split("="))
        .filter(([id]) => id && id in GRADE_SCALES && id !== scaleEl?.value)
        .map(([id, name]) => {
          const other = calculateGrade({ ...input, bands: GRADE_SCALES[id as GradeScaleId] });
          return `${name} — ${mark(other.letter)}`;
        });
      say(alsoEl, parts.length ? `${alsoEl.dataset.also ?? ""} ${parts.join(", ")}` : "");
    }

    const whole = wholePercentMark(input);
    say(
      roundNoteEl,
      whole ? (roundNoteEl?.dataset.roundNote ?? "").replace("{mark}", mark(whole)) : "",
    );
  }

  function clearHints() {
    for (const el of [nextEl, alsoEl, roundNoteEl]) el?.classList.add("hidden");
  }

  function update(source: "total" | "wrong" | "right" | "other" = "other") {
    if (source !== "other") sync(source);

    const total = num(totalEl);
    const wrong = num(wrongEl);
    const curve = Number.isFinite(num(curveEl)) ? num(curveEl) : 0;

    const scale = bands();
    const result = calculateGrade({
      total,
      wrong: Number.isFinite(wrong) ? wrong : 0,
      curve,
      decimals: decimals(),
      bands: scale,
    });

    const badTotal = totalEl.value.trim() !== "" && !result.valid;
    flag(totalEl, badTotal);
    flag(wrongEl, result.clamped);
    flag(rightEl, result.valid && rightBad);
    const fieldNote = badTotal
      ? BAD_TOTAL
      : result.clamped
        ? BAD_WRONG
        : result.valid && rightBad
          ? BAD_RIGHT
          : "";
    say(fieldNoteEl, fieldNote.replace("{total}", n(result.total)));

    // A rejected score must not leave the previous test's grade on screen.
    const shown = result.valid && !quickBad;
    if (percentEl) percentEl.textContent = shown ? pc(result.percent) : "—";
    if (letterEl) letterEl.textContent = shown ? mark(result.letter) : "—";
    if (pointsEl) {
      const show = shown && GPA_SCALES.has(scaleEl?.value ?? "standard");
      pointsEl.textContent = show ? POINTS.replace("{p}", result.gradePoints.toFixed(1)) : "";
      pointsEl.classList.toggle("hidden", !show);
    }
    if (scoreEl)
      scoreEl.textContent = shown ? `${n(result.correct)} ${OF} ${n(result.total)}` : "—";

    const curved = shown && curve !== 0;
    if (rawEl) rawEl.textContent = curved ? pc(result.rawPercent) : "—";
    rawRowEl?.classList.toggle("hidden", !curved);

    if (statusEl) {
      statusEl.textContent = shown ? (result.passed ? PASS : FAIL) : "";
      statusEl.className = shown
        ? `inline-block rounded-lg px-2.5 py-1 text-xs font-medium ${
            result.passed
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
              : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300"
          }`
        : "hidden";
    }

    if (shown) {
      renderThresholds(result.total, curve, scale);
      renderChart(result.total, curve, result.wrong, scale);
      renderHints(result.wrong, result.total, curve, scale);
    } else {
      clearHints();
      chartRows = [];
      thresholdsEl?.replaceChildren();
      chartEl?.replaceChildren();
      chartNoteEl?.classList.add("hidden");
    }
  }

  for (const el of [totalEl, wrongEl, rightEl, curveEl]) {
    el?.addEventListener("input", () => keepNumeric(el));
  }
  totalEl.addEventListener("input", () => {
    clearQuick();
    update("total");
  });
  wrongEl.addEventListener("input", () => {
    clearQuick();
    update("wrong");
  });
  rightEl?.addEventListener("input", () => {
    clearQuick();
    update("right");
  });
  quickEl?.addEventListener("input", () => applyQuick(false));
  quickEl?.addEventListener("change", () => applyQuick(true));
  for (const input of customInputs) {
    input.addEventListener("input", () => {
      keepNumeric(input);
      update();
    });
    bindArrowStep(input, { min: 1, max: 100 });
  }
  stepEl?.addEventListener("change", () => update());
  bindCopy(copyChartEl, chartText);
  curveEl?.addEventListener("input", () => update());
  bindArrowStep(totalEl, { min: 1 });
  bindArrowStep(wrongEl, { min: 0 });
  bindArrowStep(rightEl, { min: 0 });
  // A curve can be negative (points taken off), so no lower bound.
  bindArrowStep(curveEl);
  function showCustom() {
    customEl?.classList.toggle("hidden", scaleEl?.value !== "custom");
  }
  scaleEl?.addEventListener("change", () => {
    showCustom();
    update();
  });
  decimalsEl?.addEventListener("change", () => update());

  resetEl?.addEventListener("click", () => {
    totalEl.value = "20";
    wrongEl.value = "3";
    if (curveEl) curveEl.value = "";
    if (scaleEl) scaleEl.value = container.getAttribute("data-default-scale") ?? "standard";
    if (decimalsEl) decimalsEl.value = "2";
    if (stepEl) stepEl.value = "1";
    clearQuick();
    for (const input of customInputs) input.value = input.defaultValue;
    showCustom();
    update("wrong");
  });

  showCustom();
  update("wrong");
}
