import { annualMark } from "@belun/tool-engines/math/grade-calculator";
import { formatNumber } from "../../lib/num";

/**
 * The annual-mark panel (Kazakhstan: the mean of the quarter marks, rounded). Only the RU page
 * has it. Every text comes from the page through data attributes.
 */
export function mountAnnual(panel: HTMLElement): void {
  const quarterEls = [...panel.querySelectorAll<HTMLSelectElement>("[data-a-quarter]")];
  const meanEl = panel.querySelector<HTMLElement>("[data-a-mean]");
  const markEl = panel.querySelector<HTMLElement>("[data-a-mark]");
  const noteEl = panel.querySelector<HTMLElement>("[data-a-note]");
  const needBoxEl = panel.querySelector<HTMLElement>("[data-a-need-box]");
  const needEl = panel.querySelector<HTMLElement>("[data-a-need]");
  const clearEl = panel.querySelector<HTMLButtonElement>("[data-a-clear]");

  if (!quarterEls.length) return;

  const text = (name: string) => panel.getAttribute(`data-a-text-${name}`) ?? "";
  const n = (v: number) => formatNumber(v, { maxDecimals: 2 });
  /** 5, 4 and 4 → «5, 4 и 4». */
  const list = (marks: number[]) =>
    marks.length < 2
      ? marks.join("")
      : `${marks.slice(0, -1).join(", ")}${text("and")}${marks[marks.length - 1]}`;

  function update() {
    const result = annualMark(quarterEls.map((el) => (el.value ? Number(el.value) : null)));

    if (meanEl) meanEl.textContent = result.mean === null ? "—" : n(result.mean);
    if (markEl) markEl.textContent = result.mark === null ? "—" : String(result.mark);

    if (noteEl) {
      const note =
        result.mark !== null && result.half
          ? text("half")
              .replace("{mean}", n(result.mean ?? 0))
              .replace("{mark}", `${result.mark}`)
          : "";
      noteEl.textContent = note;
      noteEl.classList.toggle("hidden", note === "");
    }

    needBoxEl?.classList.toggle("hidden", result.needs.length === 0);
    needEl?.replaceChildren(
      ...result.needs.map((need) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-200 dark:border-zinc-800";
        const what =
          need.minSum === null
            ? text("unreachable")
            : need.any
              ? text("any")
              : result.remaining === 1
                ? text("need-one").replace("{mark}", `${need.minSum}`)
                : text("need-sum")
                    .replace("{sum}", `${need.minSum}`)
                    .replace("{marks}", list(need.example));
        for (const [i, value] of [`${need.mark}`, what].entries()) {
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

  for (const el of quarterEls) {
    el.addEventListener("input", update);
    el.addEventListener("change", update);
  }
  clearEl?.addEventListener("click", () => {
    for (const el of quarterEls) el.value = "";
    update();
    quarterEls[0]?.focus();
  });

  update();
}
