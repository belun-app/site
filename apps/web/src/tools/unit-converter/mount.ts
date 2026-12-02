import {
  type UnitCategory,
  convertUnits,
  getUnits,
} from "@belun/tool-engines/convert/unit-converter";
import { bindArrowStep, formatNumber, readNum } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const categoryEl = container.querySelector<HTMLSelectElement>("[data-category]");
  const valueEl = container.querySelector<HTMLInputElement>("[data-value]");
  const fromUnitEl = container.querySelector<HTMLSelectElement>("[data-from-unit]");
  const resultsEl = container.querySelector<HTMLElement>("[data-results]");

  if (!categoryEl || !valueEl || !fromUnitEl || !resultsEl) return;

  // Unit names in the page language (`data-unit-labels`, by unit id); English otherwise.
  let unitLabels: Record<string, string> = {};
  try {
    unitLabels = JSON.parse(container.dataset.unitLabels ?? "{}");
  } catch {
    unitLabels = {};
  }
  const unitLabel = (id: string, fallback: string) => unitLabels[id] ?? fallback;

  function populateFromUnit(category: UnitCategory): void {
    const units = getUnits(category);
    fromUnitEl.innerHTML = units
      .map((u) => `<option value="${u.id}">${unitLabel(u.id, u.label)}</option>`)
      .join("");
  }

  // Very large / small values read better in scientific notation, with the page's decimal sign.
  function display(n: number): string {
    if (!Number.isFinite(n)) return "—";
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1_000_000 || abs < 0.0001)) {
      const [mantissa, exp] = n.toExponential(4).split("e");
      return `${formatNumber(Number(mantissa), { maxDecimals: 4 })}e${exp}`;
    }
    return formatNumber(n, { maxDecimals: 10 });
  }

  function update(): void {
    const category = categoryEl.value as UnitCategory;
    const raw = readNum(valueEl);
    const fromUnit = fromUnitEl.value;
    const rows = convertUnits(category, fromUnit, Number.isNaN(raw) ? 0 : raw);
    valueEl.setAttribute("aria-invalid", String(valueEl.value.trim() !== "" && Number.isNaN(raw)));

    resultsEl.innerHTML = rows
      .map(
        (row) => `
        <div class="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 px-4 py-3${row.unitId === fromUnit ? " ring-2 ring-zinc-900 dark:ring-zinc-100" : ""}">
          <div class="text-xs text-zinc-500 dark:text-zinc-400 mb-1">${unitLabel(row.unitId, row.label)}</div>
          <div class="text-base font-mono font-semibold text-zinc-900 dark:text-zinc-100 break-all">${display(row.amount)}</div>
        </div>`,
      )
      .join("");
  }

  categoryEl.addEventListener("change", () => {
    populateFromUnit(categoryEl.value as UnitCategory);
    update();
  });

  valueEl.addEventListener("input", update);
  bindArrowStep(valueEl);
  fromUnitEl.addEventListener("change", update);

  populateFromUnit(categoryEl.value as UnitCategory);
  update();
}
