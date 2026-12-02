import {
  type ColumnAlign,
  generateMarkdownTable,
  isColumnAlign,
  parseTable,
} from "@belun/tool-engines/dev/markdown-table-generator";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const CELL_CLASS =
  "w-full min-w-24 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";
const HEADER_CELL_CLASS = `${CELL_CLASS} font-semibold`;
const ALIGN_SELECT_CLASS =
  "w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";
const DROP_BTN_CLASS =
  "rounded-md px-1.5 py-0.5 text-xs text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 transition-colors";

const MAX_COLUMNS = 12;
const MAX_ROWS = 60;

const ALIGN_OPTIONS: ColumnAlign[] = ["none", "left", "center", "right"];

export function mount(container: HTMLElement): void {
  const grid = container.querySelector<HTMLElement>("[data-grid]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  if (!grid || !output) return;

  const sizeLabel = container.querySelector<HTMLElement>("[data-size]");
  const addRowBtn = container.querySelector<HTMLButtonElement>("[data-add-row]");
  const addColBtn = container.querySelector<HTMLButtonElement>("[data-add-col]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const importArea = container.querySelector<HTMLTextAreaElement>("[data-import]");
  const importBtn = container.querySelector<HTMLButtonElement>("[data-import-btn]");
  const importStatus = container.querySelector<HTMLElement>("[data-import-status]");
  const prettyBox = container.querySelector<HTMLInputElement>("[data-pretty]");
  const outerBox = container.querySelector<HTMLInputElement>("[data-outer-pipes]");
  const escapeBox = container.querySelector<HTMLInputElement>("[data-escape-pipes]");

  const labels = {
    align: {
      none: container.dataset.alignNone ?? "Default",
      left: container.dataset.alignLeft ?? "Left",
      center: container.dataset.alignCenter ?? "Center",
      right: container.dataset.alignRight ?? "Right",
    },
    copied: container.dataset.copiedText,
    copy: copyBtn?.textContent?.trim() ?? "Copy Markdown",
    header: container.dataset.headerPlaceholder ?? "Header",
    cell: container.dataset.cellPlaceholder ?? "Cell",
    removeColumn: container.dataset.removeColumnLabel ?? "Remove column",
    removeRow: container.dataset.removeRowLabel ?? "Remove row",
    imported: container.dataset.importedText ?? "Table loaded into the editor.",
    importFailed: container.dataset.importFailedText ?? "Could not read a table from that text.",
    columnLabel: container.dataset.columnLabel ?? "Column",
    rowLabel: container.dataset.rowLabel ?? "Row",
    sizeTemplate: container.dataset.sizeTemplate ?? "{rows} rows × {cols} columns",
  };

  // Starter table, supplied per-locale as semicolon-separated CSV rows.
  const sample = parseTable((container.dataset.sample ?? "").split(";").join("\n"));
  let rows: string[][] =
    sample.rows.length > 0
      ? sample.rows
      : [
          ["", "", ""],
          ["", "", ""],
        ];
  let aligns: ColumnAlign[] =
    sample.aligns.length > 0 ? sample.aligns : rows[0].map((): ColumnAlign => "none");

  function columnCount(): number {
    return rows[0]?.length ?? 0;
  }

  function render(): void {
    if (!grid) return;
    grid.textContent = "";

    const cols = columnCount();
    const table = document.createElement("table");
    table.className = "w-full border-separate border-spacing-1 text-left";

    const colgroupHead = document.createElement("thead");
    const alignRow = document.createElement("tr");
    for (let c = 0; c < cols; c += 1) {
      const th = document.createElement("th");
      th.className = "align-bottom";
      const wrap = document.createElement("div");
      wrap.className = "flex items-center gap-1";

      const select = document.createElement("select");
      select.className = ALIGN_SELECT_CLASS;
      select.setAttribute("aria-label", `${labels.columnLabel} ${c + 1} alignment`);
      for (const option of ALIGN_OPTIONS) {
        const opt = document.createElement("option");
        opt.value = option;
        opt.textContent = labels.align[option];
        if (aligns[c] === option) opt.selected = true;
        select.appendChild(opt);
      }
      select.addEventListener("change", () => {
        if (isColumnAlign(select.value)) aligns[c] = select.value;
        update();
      });
      wrap.appendChild(select);

      if (cols > 1) {
        const drop = document.createElement("button");
        drop.type = "button";
        drop.className = DROP_BTN_CLASS;
        drop.textContent = "×";
        drop.title = `${labels.removeColumn} ${c + 1}`;
        drop.setAttribute("aria-label", `${labels.removeColumn} ${c + 1}`);
        drop.addEventListener("click", () => {
          rows = rows.map((row) => row.filter((_, i) => i !== c));
          aligns = aligns.filter((_, i) => i !== c);
          render();
          update();
        });
        wrap.appendChild(drop);
      }

      th.appendChild(wrap);
      alignRow.appendChild(th);
    }
    alignRow.appendChild(document.createElement("th"));
    colgroupHead.appendChild(alignRow);
    table.appendChild(colgroupHead);

    const tbody = document.createElement("tbody");
    rows.forEach((row, r) => {
      const tr = document.createElement("tr");
      row.forEach((value, c) => {
        const td = document.createElement("td");
        const input = document.createElement("input");
        input.type = "text";
        input.value = value;
        input.className = r === 0 ? HEADER_CELL_CLASS : CELL_CLASS;
        input.placeholder = r === 0 ? labels.header : labels.cell;
        input.setAttribute(
          "aria-label",
          `${labels.rowLabel} ${r + 1} ${labels.columnLabel} ${c + 1}`,
        );
        input.addEventListener("input", () => {
          rows[r][c] = input.value;
          update();
        });
        td.appendChild(input);
        tr.appendChild(td);
      });

      const actions = document.createElement("td");
      if (rows.length > 2 && r > 0) {
        const drop = document.createElement("button");
        drop.type = "button";
        drop.className = DROP_BTN_CLASS;
        drop.textContent = "×";
        drop.title = `${labels.removeRow} ${r + 1}`;
        drop.setAttribute("aria-label", `${labels.removeRow} ${r + 1}`);
        drop.addEventListener("click", () => {
          rows = rows.filter((_, i) => i !== r);
          render();
          update();
        });
        actions.appendChild(drop);
      }
      tr.appendChild(actions);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    grid.appendChild(table);

    if (addRowBtn) addRowBtn.disabled = rows.length >= MAX_ROWS;
    if (addColBtn) addColBtn.disabled = columnCount() >= MAX_COLUMNS;
  }

  function update(): void {
    if (!output) return;
    const result = generateMarkdownTable({
      rows,
      aligns,
      pretty: prettyBox?.checked ?? true,
      outerPipes: outerBox?.checked ?? true,
      escapePipes: escapeBox?.checked ?? true,
    });
    output.textContent = result.markdown;
    if (sizeLabel) {
      sizeLabel.textContent = labels.sizeTemplate
        .replace("{rows}", formatInt(Math.max(0, result.rowCount - 1)))
        .replace("{cols}", formatInt(result.columnCount));
    }
    if (copyBtn) copyBtn.disabled = !result.valid;
  }

  addRowBtn?.addEventListener("click", () => {
    if (rows.length >= MAX_ROWS) return;
    rows.push(new Array(columnCount()).fill(""));
    render();
    update();
  });

  addColBtn?.addEventListener("click", () => {
    if (columnCount() >= MAX_COLUMNS) return;
    rows = rows.map((row) => [...row, ""]);
    aligns.push("none");
    render();
    update();
  });

  clearBtn?.addEventListener("click", () => {
    rows = rows.map((row) => row.map(() => ""));
    render();
    update();
  });

  bindCopy(copyBtn, () => output.textContent ?? "", {
    copiedLabel: labels.copied,
    duration: 1600,
  });

  importBtn?.addEventListener("click", () => {
    if (!importArea) return;
    const parsed = parseTable(importArea.value);
    if (parsed.source === "empty" || parsed.rows.length === 0) {
      if (importStatus) importStatus.textContent = labels.importFailed;
      return;
    }
    rows = parsed.rows.slice(0, MAX_ROWS).map((row) => row.slice(0, MAX_COLUMNS));
    aligns = parsed.aligns.slice(0, MAX_COLUMNS);
    while (aligns.length < columnCount()) aligns.push("none");
    if (importStatus) importStatus.textContent = labels.imported;
    render();
    update();
  });

  for (const box of [prettyBox, outerBox, escapeBox]) {
    box?.addEventListener("change", update);
  }

  render();
  update();
}
