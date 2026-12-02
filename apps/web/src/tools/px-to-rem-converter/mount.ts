import {
  type CssUnit,
  DEFAULT_ROOT_FONT_SIZE,
  buildConversionTable,
  convertCssUnits,
  formatCssNumber,
} from "@belun/tool-engines/dev/px-to-rem-converter";
import { bindArrowStep, readNum } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const valueInput = container.querySelector<HTMLInputElement>("[data-value]");
  const unitSelect = container.querySelector<HTMLSelectElement>("[data-unit]");
  const rootInput = container.querySelector<HTMLInputElement>("[data-root]");
  const outPx = container.querySelector<HTMLElement>("[data-out-px]");
  const outRem = container.querySelector<HTMLElement>("[data-out-rem]");
  const outEm = container.querySelector<HTMLElement>("[data-out-em]");
  const tableBody = container.querySelector<HTMLElement>("[data-table]");
  if (!valueInput || !unitSelect || !rootInput) return;

  function readRoot(): number {
    const root = readNum(rootInput);
    return Number.isFinite(root) && root > 0 ? root : DEFAULT_ROOT_FONT_SIZE;
  }

  function renderTable(root: number): void {
    if (!tableBody) return;
    const rows = buildConversionTable(root);
    tableBody.innerHTML = "";
    for (const row of rows) {
      const tr = document.createElement("tr");
      tr.className = "border-t border-zinc-100 dark:border-zinc-800";

      const pxCell = document.createElement("td");
      pxCell.className = "px-4 py-1.5 font-mono";
      pxCell.textContent = `${formatCssNumber(row.px)}px`;

      const remCell = document.createElement("td");
      remCell.className = "px-4 py-1.5 font-mono";
      remCell.textContent = `${formatCssNumber(row.rem)}rem`;

      tr.append(pxCell, remCell);
      tableBody.appendChild(tr);
    }
  }

  function update(): void {
    const root = readRoot();
    const value = readNum(valueInput);
    const unit = (unitSelect?.value ?? "px") as CssUnit;
    const result = convertCssUnits(Number.isFinite(value) ? value : 0, unit, root);

    if (outPx) outPx.textContent = `${formatCssNumber(result.px)}px`;
    if (outRem) outRem.textContent = `${formatCssNumber(result.rem)}rem`;
    if (outEm) outEm.textContent = `${formatCssNumber(result.em)}em`;
    renderTable(root);
  }

  valueInput.addEventListener("input", update);
  unitSelect.addEventListener("change", update);
  rootInput.addEventListener("input", update);
  bindArrowStep(valueInput);
  bindArrowStep(rootInput, { min: 1 });
  update();
}
