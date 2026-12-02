import {
  type QuarterScheme,
  parseMarks,
  parseWorks,
  quarterMark,
  requiredFinal,
} from "@belun/tool-engines/math/grade-calculator";
import { formatNumber, readNum } from "../../lib/num";

const INVALID_RING = ["ring-2", "ring-red-400"];

/**
 * The quarter-mark panel (Kazakhstan: formative marks, СОР, СОЧ). Only the RU page has it.
 * Every text comes from the page through data attributes.
 */
export function mountQuarter(panel: HTMLElement): void {
  const schemeEl = panel.querySelector<HTMLSelectElement>("[data-q-scheme]");
  const formativeEl = panel.querySelector<HTMLInputElement>("[data-q-formative]");
  const worksEl = panel.querySelector<HTMLInputElement>("[data-q-works]");
  const worksLabelEl = panel.querySelector<HTMLElement>("[data-q-works-label]");
  const finalEl = panel.querySelector<HTMLInputElement>("[data-q-final]");
  const finalMaxEl = panel.querySelector<HTMLInputElement>("[data-q-final-max]");
  const finalBoxes = [...panel.querySelectorAll<HTMLElement>("[data-q-final-box]")];
  const percentEl = panel.querySelector<HTMLElement>("[data-q-percent]");
  const letterEl = panel.querySelector<HTMLElement>("[data-q-letter]");
  const partsEl = panel.querySelector<HTMLElement>("[data-q-parts]");
  const noteEl = panel.querySelector<HTMLElement>("[data-q-note]");
  const needBoxEl = panel.querySelector<HTMLElement>("[data-q-need-box]");
  const needEl = panel.querySelector<HTMLElement>("[data-q-need]");
  const clearEl = panel.querySelector<HTMLButtonElement>("[data-q-clear]");

  if (!schemeEl || !formativeEl || !worksEl) return;

  const text = (name: string) => panel.getAttribute(`data-q-text-${name}`) ?? "";
  const n = (v: number) => formatNumber(v, { maxDecimals: 2 });
  const flag = (el: HTMLElement | null, on: boolean) => {
    for (const cls of INVALID_RING) el?.classList.toggle(cls, on);
    el?.setAttribute("aria-invalid", String(on));
  };

  function update() {
    if (!schemeEl || !formativeEl || !worksEl) return;
    const scheme: QuarterScheme = schemeEl.value === "2-4" ? "2-4" : "5-11";
    const young = scheme === "2-4";
    for (const box of finalBoxes) box.classList.toggle("hidden", young);
    if (worksLabelEl) worksLabelEl.textContent = text(young ? "works-2-4" : "works-5-11");

    const marks = parseMarks(formativeEl.value);
    const works = parseWorks(worksEl.value);
    const score = readNum(finalEl);
    const max = readNum(finalMaxEl);
    const finalTyped = (finalEl?.value.trim() ?? "") !== "";

    flag(formativeEl, marks.invalid.length > 0);
    flag(worksEl, works.invalid.length > 0);
    const maxTyped = (finalMaxEl?.value.trim() ?? "") !== "";
    const badMax = maxTyped && !(max > 0);
    const badScore = finalTyped && !(score >= 0);
    const over = finalTyped && !badMax && score > max;
    flag(finalMaxEl, badMax);
    flag(finalEl, badScore || over);

    const formative = marks.invalid.length ? [] : marks.marks;
    const list = works.invalid.length ? [] : works.works;
    const result = quarterMark({ scheme, formative, works: list, final: { score, max } });

    if (percentEl) percentEl.textContent = result.percent === null ? "—" : `${n(result.percent)}%`;
    if (letterEl) letterEl.textContent = result.letter ?? "—";

    if (partsEl) {
      const parts = [
        ["formative", result.formativePercent, result.contribution.formative],
        [young ? "intermediate" : "works", result.worksPercent, result.contribution.works],
        ["final", result.finalPercent, result.contribution.final],
      ] as const;
      partsEl.textContent = parts
        .filter(([, percent]) => percent !== null)
        .map(([name, percent, adds]) =>
          text("part")
            .replace("{name}", text(`name-${name}`))
            .replace("{percent}", n(percent ?? 0))
            .replace("{adds}", n(adds ?? 0)),
        )
        .join(" · ");
    }

    if (noteEl) {
      let note = "";
      if (marks.invalid.length) {
        note = text("bad-marks").replace("{bad}", marks.invalid.join(", "));
      } else if (works.invalid.length) {
        // Name the actual problem: the first kind found, not "write it as 13/20" for 21/20.
        const [name, bad] = works.over.length
          ? ["works-over", works.over]
          : works.zero.length
            ? ["works-zero", works.zero]
            : ["bad-works", works.invalid];
        note = text(name).replace("{bad}", bad.join(", "));
      } else if (!young && badMax) {
        note = text("final-zero");
      } else if (!young && badScore) {
        note = text("final-score");
      } else if (!young && over) {
        note = text("final-over").replace("{score}", n(score)).replace("{max}", n(max));
      } else if (!young && finalTyped && !maxTyped) {
        note = text("final-no-max");
      } else if (result.missing.length) {
        const names = result.missing.map((m) =>
          text(`name-${m === "works" && young ? "intermediate" : m}`),
        );
        note = text("missing").replace("{parts}", names.join(", "));
      } else if (result.roundedLetter) {
        note = text("rounded").replace("{mark}", result.roundedLetter);
      }
      noteEl.textContent = note;
      noteEl.classList.toggle("hidden", note === "");
    }

    const need = young ? [] : requiredFinal({ formative, works: list, finalMax: max });
    needBoxEl?.classList.toggle("hidden", need.length === 0);
    needEl?.replaceChildren(
      ...need.map((row) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-200 dark:border-zinc-800";
        const points =
          row.minScore === null
            ? text("unreachable")
            : row.minScore === 0
              ? text("already")
              : text("points").replace("{points}", n(row.minScore)).replace("{max}", n(max));
        for (const [i, value] of [row.letter, points].entries()) {
          const td = document.createElement("td");
          td.className =
            i === 0
              ? "py-1.5 pr-4 font-semibold"
              : "py-1.5 tabular-nums text-zinc-600 dark:text-zinc-400";
          td.textContent = value;
          tr.appendChild(td);
        }
        return tr;
      }),
    );
  }

  for (const el of [formativeEl, worksEl, finalEl, finalMaxEl]) {
    el?.addEventListener("input", update);
  }
  schemeEl.addEventListener("change", () => {
    // The example values of the other scheme make no sense here, the user's own do.
    for (const el of [worksEl, formativeEl]) {
      const sample = el.dataset[schemeEl.value === "2-4" ? "qSampleYoung" : "qSample"];
      const other = el.dataset[schemeEl.value === "2-4" ? "qSample" : "qSampleYoung"];
      if (sample !== undefined && el.value === other) el.value = sample;
    }
    update();
  });
  clearEl?.addEventListener("click", () => {
    for (const el of [formativeEl, worksEl, finalEl, finalMaxEl]) if (el) el.value = "";
    update();
    formativeEl.focus();
  });

  update();
}
