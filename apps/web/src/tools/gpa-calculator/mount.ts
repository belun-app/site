import {
  type CourseLevel,
  type GpaScale,
  type GradeSystem,
  calculateGpa,
  creditsToReach,
  cumulativeGpa,
  gpaToLetter,
  isAboveScale,
  requiredGpa,
} from "@belun/tool-engines/math/gpa-calculator";
import { bindArrowStep, formatNumber, readNum } from "../../lib/num";

const INVALID_RING = "ring-2";
const INVALID_COLOR = "ring-red-400";

interface ExampleCourse {
  name: string;
  grade: string;
  credits: string;
  level: string;
}

const EXAMPLE: ExampleCourse[] = [
  { name: "Calculus", grade: "A-", credits: "4", level: "regular" },
  { name: "Biology", grade: "B+", credits: "3", level: "honors" },
  { name: "US History", grade: "A", credits: "3", level: "ap" },
  { name: "Spanish", grade: "B", credits: "3", level: "regular" },
  { name: "Art", grade: "A", credits: "1", level: "regular" },
];

/**
 * The page's own example: `data-example-courses="Физика|4|4;История|5|2"` (name, grade,
 * credits, optional level). Null without it: the American high school term above.
 */
function pageExample(container: HTMLElement): ExampleCourse[] | null {
  const own = container.dataset.exampleCourses?.trim();
  if (!own) return null;
  return own.split(";").map((course) => {
    const [name = "", grade = "", credits = "", level = "regular"] = course.trim().split("|");
    return { name, grade, credits, level };
  });
}

interface RowEls {
  root: HTMLElement;
  name: HTMLInputElement | null;
  grade: HTMLInputElement | null;
  credits: HTMLInputElement | null;
  level: HTMLSelectElement | null;
  points: HTMLElement | null;
  /** Retake: the old grade this course replaces (present only when the page has the column). */
  replaces: HTMLInputElement | null;
}

/** Fill `{name}` placeholders of a message kept in the page's markup (so it is translatable). */
function fill(template: string | undefined, vars: Record<string, string>): string {
  return (template ?? "").replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);
}

export function mount(container: HTMLElement): void {
  const rowsEl = container.querySelector<HTMLElement>("[data-rows]");
  const template = container.querySelector<HTMLTemplateElement>("[data-row-template]");
  if (!rowsEl || !template) return;

  const addBtn = container.querySelector<HTMLButtonElement>("[data-add]");
  const exampleBtn = container.querySelector<HTMLButtonElement>("[data-example]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-reset]");
  const scaleEl = container.querySelector<HTMLSelectElement>("[data-scale]");
  const systemEl = container.querySelector<HTMLSelectElement>("[data-system]");
  const fiveAvgEl = container.querySelector<HTMLElement>("[data-five-avg]");
  const fiveAvgRowEl = container.querySelector<HTMLElement>("[data-five-avg-row]");
  const ru5NoteEl = container.querySelector<HTMLElement>("[data-ru5-note]");
  const scaleNoteEl = container.querySelector<HTMLElement>("[data-scale-note]");

  const gpaEl = container.querySelector<HTMLElement>("[data-gpa]");
  const gpaLabelEl = container.querySelector<HTMLElement>("[data-gpa-label]");
  const unweightedEl = container.querySelector<HTMLElement>("[data-unweighted-gpa]");
  const unweightedRowEl = container.querySelector<HTMLElement>("[data-unweighted-row]");
  const letterEl = container.querySelector<HTMLElement>("[data-letter]");
  const creditsEl = container.querySelector<HTMLElement>("[data-total-credits]");
  const qualityEl = container.querySelector<HTMLElement>("[data-quality-points]");

  const priorGpaEl = container.querySelector<HTMLInputElement>("[data-prior-gpa]");
  const priorCreditsEl = container.querySelector<HTMLInputElement>("[data-prior-credits]");
  const cumulativeGpaEl = container.querySelector<HTMLElement>("[data-cumulative-gpa]");
  const cumulativeCreditsEl = container.querySelector<HTMLElement>("[data-cumulative-credits]");

  // Optional parts: present only when the page's markup has them.
  const retakeToggle = container.querySelector<HTMLInputElement>("[data-retake-toggle]");
  const retakeNoteEl = container.querySelector<HTMLElement>("[data-retake-note]");
  const replacesHeadEl = container.querySelector<HTMLElement>("[data-replaces-head]");
  const plannerEl = container.querySelector<HTMLElement>("[data-planner]");
  const targetEl = container.querySelector<HTMLInputElement>("[data-target-gpa]");
  const nextCreditsEl = container.querySelector<HTMLInputElement>("[data-next-credits]");
  const planBaseEl = container.querySelector<HTMLElement>("[data-plan-base]");
  const planEl = container.querySelector<HTMLElement>("[data-plan]");
  const planAsEl = container.querySelector<HTMLElement>("[data-plan-as]");
  // RU page: the previous record and the target may be a 5-point average instead of a GPA.
  const recordScaleEl = container.querySelector<HTMLSelectElement>("[data-record-scale]");

  function scale(): GpaScale {
    return scaleEl?.value === "4.3" ? "4.3" : "4.0";
  }

  function system(): GradeSystem {
    return systemEl?.value === "ru5" ? "ru5" : "us";
  }

  function fivePointRecord(): boolean {
    return recordScaleEl?.value === "five";
  }

  function rows(): RowEls[] {
    return Array.from(rowsEl.querySelectorAll<HTMLElement>("[data-row]")).map((root) => ({
      root,
      name: root.querySelector<HTMLInputElement>("[data-name]"),
      grade: root.querySelector<HTMLInputElement>("[data-grade]"),
      credits: root.querySelector<HTMLInputElement>("[data-credits]"),
      level: root.querySelector<HTMLSelectElement>("[data-level]"),
      points: root.querySelector<HTMLElement>("[data-points]"),
      replaces: root.querySelector<HTMLInputElement>("[data-replaces]"),
    }));
  }

  function addRow(values?: ExampleCourse) {
    const fragment = template.content.cloneNode(true) as DocumentFragment;
    const row = fragment.querySelector<HTMLElement>("[data-row]");
    if (!row) return;
    bindArrowStep(row.querySelector<HTMLInputElement>("[data-credits]"), { min: 0 });

    if (values) {
      const name = row.querySelector<HTMLInputElement>("[data-name]");
      const grade = row.querySelector<HTMLInputElement>("[data-grade]");
      const credits = row.querySelector<HTMLInputElement>("[data-credits]");
      const level = row.querySelector<HTMLSelectElement>("[data-level]");
      if (name) name.value = values.name;
      if (grade) grade.value = values.grade;
      if (credits) credits.value = values.credits;
      if (level) level.value = values.level;
    }

    rowsEl.appendChild(fragment);
  }

  function reset(count: number) {
    rowsEl.replaceChildren();
    for (let i = 0; i < count; i++) addRow();
  }

  function update() {
    const all = rows();
    const retakes = retakeToggle?.checked ?? false;
    replacesHeadEl?.classList.toggle("hidden", !retakes);
    const courses = all.map((row) => {
      row.replaces?.classList.toggle("hidden", !retakes);
      return {
        name: row.name?.value ?? "",
        grade: row.grade?.value ?? "",
        credits: row.credits?.value ?? "",
        level: (row.level?.value as CourseLevel) ?? "regular",
        replaces: retakes ? (row.replaces?.value ?? "") : "",
      };
    });

    const result = calculateGpa(courses, scale(), { system: system() });

    let looksRussian = false;
    let aboveScale = "";
    result.courses.forEach((course, i) => {
      const row = all[i];
      const blank = !courses[i].grade.trim() && !String(courses[i].credits).trim();
      const flagged = !course.valid && !blank;

      row.grade?.classList.toggle(INVALID_RING, flagged);
      row.grade?.classList.toggle(INVALID_COLOR, flagged);
      row.grade?.setAttribute("aria-invalid", String(flagged));
      const oldFlagged = retakes && course.replacesInvalid;
      row.replaces?.classList.toggle(INVALID_RING, oldFlagged);
      row.replaces?.classList.toggle(INVALID_COLOR, oldFlagged);
      row.replaces?.setAttribute("aria-invalid", String(oldFlagged));

      // Say why a number above the scale (4.5, 5, 8) is refused, for the first such grade.
      for (const raw of [flagged ? courses[i].grade : "", oldFlagged ? courses[i].replaces : ""]) {
        if (!isAboveScale(raw, scale(), system())) continue;
        if (raw.trim() === "5") looksRussian = true;
        else aboveScale ||= raw.trim();
      }
      if (row.points) {
        // Excluded rows (P, W, «зачёт», 0 credits) are fine, they just add nothing.
        row.points.textContent =
          course.valid && !course.excluded ? formatNumber(course.points, { decimals: 2 }) : "—";
      }
    });
    // "5" typed while the US system is on: a Russian mark or an A in an AP class.
    ru5NoteEl?.classList.toggle("hidden", !looksRussian);
    if (scaleNoteEl) {
      const { msgUs, msgRu5 } = scaleNoteEl.dataset;
      scaleNoteEl.textContent = aboveScale
        ? fill(system() === "ru5" ? msgRu5 : msgUs, {
            value: aboveScale,
            scale: formatNumber(scale() === "4.3" ? 4.3 : 4, { decimals: 1 }),
          })
        : "";
      scaleNoteEl.classList.toggle("hidden", aboveScale === "");
    }

    const five = result.fivePointAverage;
    if (fiveAvgEl)
      fiveAvgEl.textContent = five === null ? "—" : formatNumber(five, { decimals: 2 });
    fiveAvgRowEl?.classList.toggle("hidden", five === null);

    const gpa = result.valid ? result.gpa : null;
    if (gpaEl) gpaEl.textContent = gpa === null ? "—" : formatNumber(gpa, { decimals: 2 });
    if (letterEl) letterEl.textContent = gpa === null ? "—" : gpaToLetter(result.unweightedGpa);
    if (creditsEl)
      creditsEl.textContent = result.valid
        ? formatNumber(result.totalCredits, { maxDecimals: 2 })
        : "—";
    if (qualityEl)
      qualityEl.textContent = result.valid
        ? formatNumber(result.totalQualityPoints, { decimals: 2 })
        : "—";

    if (unweightedEl)
      unweightedEl.textContent = result.valid
        ? formatNumber(result.unweightedGpa, { decimals: 2 })
        : "—";
    unweightedRowEl?.classList.toggle("hidden", !result.weighted);
    gpaLabelEl?.classList.toggle("hidden", !result.weighted);

    updateRecordScale();
    const combined = fivePointRecord()
      ? updateCumulative(five, result.fivePointCredits, result.replacedMarks)
      : updateCumulative(gpa, result.totalCredits, result.replaced);
    updatePlanner(combined.valid ? combined : null, result.weighted);
  }

  /** Labels and placeholders that depend on the scale of the previous record. */
  function updateRecordScale() {
    if (!recordScaleEl) return;
    const five = fivePointRecord();
    for (const el of container.querySelectorAll<HTMLElement>("[data-for-record]"))
      el.classList.toggle("hidden", el.dataset.forRecord !== (five ? "five" : "gpa"));
    for (const el of [priorGpaEl, targetEl])
      if (el) el.placeholder = (five ? el.dataset.phFive : el.dataset.phGpa) ?? el.placeholder;
  }

  function updateCumulative(
    termGpa: number | null,
    termCredits: number,
    replaced: { credits: number; qualityPoints: number },
  ) {
    // type="text" ignores min/max, so the field's own bounds are enforced here.
    const priorRaw = readNum(priorGpaEl);
    const priorMax = Number.parseFloat(priorGpaEl?.max ?? "");
    // The lowest mark of the 5-point scale is 1, of a GPA 0.
    const priorMin = fivePointRecord() ? 1 : 0;
    const prior =
      priorRaw < priorMin || (Number.isFinite(priorMax) && priorRaw > priorMax)
        ? Number.NaN
        : priorRaw;
    const priorCreditsRaw = readNum(priorCreditsEl);
    const priorCredits = priorCreditsRaw < 0 ? Number.NaN : priorCreditsRaw;

    const combined = cumulativeGpa(
      prior,
      priorCredits,
      termGpa ?? Number.NaN,
      termCredits,
      replaced,
    );

    if (retakeNoteEl) {
      const hasPrior = Number.isFinite(prior) && Number.isFinite(priorCredits) && priorCredits > 0;
      let msg = "";
      if (combined.replaced === "applied") msg = retakeNoteEl.dataset.msgApplied ?? "";
      else if (combined.replaced === "ignored")
        msg = (hasPrior ? retakeNoteEl.dataset.msgOverflow : retakeNoteEl.dataset.msgNoPrior) ?? "";
      retakeNoteEl.textContent = fill(msg, {
        credits: formatNumber(replaced.credits, { maxDecimals: 2 }),
        points: formatNumber(replaced.qualityPoints, { maxDecimals: 2 }),
      });
      retakeNoteEl.classList.toggle("hidden", msg === "");
    }

    if (cumulativeGpaEl)
      cumulativeGpaEl.textContent = combined.valid
        ? formatNumber(combined.gpa, { decimals: 2 })
        : "—";
    if (cumulativeCreditsEl)
      cumulativeCreditsEl.textContent = combined.valid
        ? formatNumber(combined.credits, { maxDecimals: 2 })
        : "—";
    return combined;
  }

  /** Target GPA: the average needed over the next credits, from the cumulative figure. */
  function updatePlanner(base: { gpa: number; credits: number } | null, weighted: boolean) {
    if (!plannerEl || !planEl) return;
    const five = fivePointRecord();
    const scaleMax = five ? 5 : scale() === "4.3" ? 4.3 : 4;
    // AP As are worth 5.0 on a weighted transcript, so a weighted target can pass 4.0.
    const max = weighted && !five ? scaleMax + 1 : scaleMax;
    const targetRaw = readNum(targetEl);
    const nextRaw = readNum(nextCreditsEl);
    const targetTyped = (targetEl?.value.trim() ?? "") !== "";
    const nextTyped = (nextCreditsEl?.value.trim() ?? "") !== "";
    const targetOk = targetRaw > 0 && targetRaw <= max;
    const nextOk = nextRaw > 0;
    for (const [el, bad] of [
      [targetEl, targetTyped && !targetOk],
      [nextCreditsEl, nextTyped && !nextOk],
    ] as const) {
      el?.classList.toggle(INVALID_RING, bad);
      el?.classList.toggle(INVALID_COLOR, bad);
      el?.setAttribute("aria-invalid", String(bad));
    }

    const two = (n: number) => formatNumber(n, { decimals: 2 });
    const msgs = plannerEl.dataset;
    /** The 5-point wording of a message when the page has one. */
    const msg = (key: string) => (five ? msgs[`${key}Five`] : undefined) ?? msgs[key];
    if (planBaseEl)
      planBaseEl.textContent = base
        ? fill(msg("msgBase"), {
            gpa: two(base.gpa),
            credits: formatNumber(base.credits, { maxDecimals: 2 }),
          })
        : (msgs.msgEmpty ?? "");

    const plan =
      base && targetOk && nextOk
        ? requiredGpa(base.gpa, base.credits, targetRaw, nextRaw, max, five ? 2 : 0)
        : null;
    const vars = {
      target: two(targetRaw),
      credits: formatNumber(nextRaw, { maxDecimals: 2 }),
      max: two(max),
    };
    if (targetRaw > max) {
      // A weighted or 5-point target on a plain 4.0 record: refused, so say why.
      const key = weighted && !five && msgs.msgAboveWeighted ? "msgAboveWeighted" : "msgAbove";
      planEl.textContent = fill(msg(key), vars) || "—";
    } else if (!plan) {
      planEl.textContent = "—";
    } else if (plan.status === "safe") {
      planEl.textContent = fill(msg("msgSafe"), { ...vars, worst: two(plan.worst) });
    } else if (plan.status === "out-of-reach") {
      planEl.textContent = fill(msg("msgOut"), { ...vars, best: two(plan.best) });
    } else {
      planEl.textContent = fill(msg("msgNeed"), {
        ...vars,
        gpa: two(plan.required),
        letter: gpaToLetter(Math.min(plan.required, scaleMax)),
      });
    }

    if (planAsEl) {
      // Plain straight As (4.0 / 4.3, or 5 on the 5-point scale), not AP As: what most students can plan on.
      const n =
        base && targetOk ? creditsToReach(base.gpa, base.credits, targetRaw, scaleMax) : null;
      const show = n !== null && n > 0;
      planAsEl.textContent = show
        ? fill(msg("msgAs"), { ...vars, as: two(scaleMax), n: formatNumber(n) })
        : "";
      planAsEl.classList.toggle("hidden", !show);
    }
  }

  rowsEl.addEventListener("input", update);
  rowsEl.addEventListener("change", update);
  rowsEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const removeBtn = target.closest<HTMLButtonElement>("[data-remove]");
    if (!removeBtn) return;

    const row = removeBtn.closest<HTMLElement>("[data-row]");
    if (!row) return;

    if (rowsEl.querySelectorAll("[data-row]").length > 1) {
      row.remove();
    } else {
      for (const input of row.querySelectorAll<HTMLInputElement>("input")) input.value = "";
      const level = row.querySelector<HTMLSelectElement>("[data-level]");
      if (level) level.value = "regular";
    }
    update();
  });

  addBtn?.addEventListener("click", () => {
    addRow();
    update();
    const inputs = rowsEl.querySelectorAll<HTMLInputElement>("[data-name]");
    inputs[inputs.length - 1]?.focus();
  });

  exampleBtn?.addEventListener("click", () => {
    rowsEl.replaceChildren();
    const own = pageExample(container);
    // A page's own example is written for the page's default grade system.
    const byDefault = Array.from(systemEl?.options ?? []).find((o) => o.defaultSelected);
    if (own && systemEl && byDefault) systemEl.value = byDefault.value;
    for (const course of own ?? EXAMPLE) addRow(course);
    update();
  });

  resetBtn?.addEventListener("click", () => {
    reset(4);
    if (priorGpaEl) priorGpaEl.value = "";
    if (priorCreditsEl) priorCreditsEl.value = "";
    if (targetEl) targetEl.value = "";
    if (nextCreditsEl) nextCreditsEl.value = "";
    if (retakeToggle) retakeToggle.checked = false;
    update();
  });

  scaleEl?.addEventListener("change", update);
  systemEl?.addEventListener("change", update);
  recordScaleEl?.addEventListener("change", update);
  priorGpaEl?.addEventListener("input", update);
  priorCreditsEl?.addEventListener("input", update);
  bindArrowStep(priorGpaEl, { step: 0.1, min: 0, max: 5 });
  bindArrowStep(priorCreditsEl, { min: 0 });
  retakeToggle?.addEventListener("change", update);
  targetEl?.addEventListener("input", update);
  nextCreditsEl?.addEventListener("input", update);
  bindArrowStep(targetEl, { step: 0.1, min: 0, max: 5 });
  bindArrowStep(nextCreditsEl, { min: 0 });

  reset(4);
  update();
}
