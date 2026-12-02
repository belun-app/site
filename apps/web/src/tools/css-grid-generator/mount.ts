import {
  type GridAlign,
  type GridItemPlacement,
  type GridOptions,
  type GridTrack,
  type TrackUnit,
  buildGridCss,
  buildItemDeclarations,
} from "@belun/tool-engines/dev/css-grid-generator";
import { bindCopy } from "../../lib/copy";
import { formatNumber, readNum } from "../../lib/num";

const ACTIVE_CLASSES = ["bg-zinc-900", "dark:bg-zinc-100", "text-white", "dark:text-zinc-900"];
const INACTIVE_CLASSES = ["text-zinc-600", "dark:text-zinc-400"];
const ITEM_COLORS = [
  "bg-indigo-500",
  "bg-pink-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-rose-500",
  "bg-teal-500",
];
const SELECTED_CLASSES = ["ring-2", "ring-zinc-900", "dark:ring-zinc-100"];

const FIELD_CLASS =
  "w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";

const UNITS: TrackUnit[] = ["fr", "px", "%", "auto"];

type TrackKind = "columns" | "rows";

function defaultTrack(): GridTrack {
  return { value: 1, unit: "fr" };
}

export function mount(container: HTMLElement): void {
  const preview = container.querySelector<HTMLElement>("[data-preview]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  if (!preview || !output) return;

  const colCount = container.querySelector<HTMLInputElement>("[data-col-count]");
  const colCountValue = container.querySelector<HTMLElement>("[data-col-count-value]");
  const rowCount = container.querySelector<HTMLInputElement>("[data-row-count]");
  const rowCountValue = container.querySelector<HTMLElement>("[data-row-count-value]");
  const colTracks = container.querySelector<HTMLElement>("[data-col-tracks]");
  const rowTracks = container.querySelector<HTMLElement>("[data-row-tracks]");
  const colGap = container.querySelector<HTMLInputElement>("[data-col-gap]");
  const colGapValue = container.querySelector<HTMLElement>("[data-col-gap-value]");
  const rowGap = container.querySelector<HTMLInputElement>("[data-row-gap]");
  const rowGapValue = container.querySelector<HTMLElement>("[data-row-gap-value]");
  const selectedLabel = container.querySelector<HTMLElement>("[data-selected-label]");
  const itemFields = container.querySelector<HTMLElement>("[data-item-fields]");
  const itemColStart = container.querySelector<HTMLInputElement>("[data-item-col-start]");
  const itemColSpan = container.querySelector<HTMLInputElement>("[data-item-col-span]");
  const itemRowStart = container.querySelector<HTMLInputElement>("[data-item-row-start]");
  const itemRowSpan = container.querySelector<HTMLInputElement>("[data-item-row-span]");
  const resetItemBtn = container.querySelector<HTMLButtonElement>("[data-reset-item]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");

  const columnWord = container.dataset.columnWord ?? "Column";
  const rowWord = container.dataset.rowWord ?? "Row";
  const itemWord = container.dataset.itemWord ?? "Item";
  const noSelectionText = container.dataset.noSelectionText ?? "Click a cell to place it";
  const sizeWord = container.dataset.sizeWord ?? "size";
  const unitWord = container.dataset.unitWord ?? "unit";

  const state: GridOptions = {
    columns: [defaultTrack(), defaultTrack(), defaultTrack()],
    rows: [defaultTrack(), defaultTrack()],
    columnGap: 12,
    rowGap: 12,
    justifyItems: "stretch",
    alignItems: "stretch",
    items: [],
  };

  const placements = new Map<number, GridItemPlacement>();
  let selected = -1;

  function cellCount(): number {
    return state.columns.length * state.rows.length;
  }

  function setToggle(attr: string, value: string): void {
    for (const btn of container.querySelectorAll<HTMLButtonElement>(`[${attr}]`)) {
      const active = btn.getAttribute(attr) === value;
      btn.classList.remove(...ACTIVE_CLASSES, ...INACTIVE_CLASSES);
      btn.classList.add(...(active ? ACTIVE_CLASSES : INACTIVE_CLASSES));
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function syncItems(): void {
    const count = cellCount();
    for (const index of [...placements.keys()]) {
      if (index >= count) placements.delete(index);
    }
    if (selected >= count) selected = -1;
    state.items = [...placements.values()].sort((a, b) => a.index - b.index);
  }

  function renderItemPanel(): void {
    const placement = selected >= 0 ? placements.get(selected) : undefined;
    if (selectedLabel) {
      selectedLabel.textContent = selected >= 0 ? `${itemWord} ${selected + 1}` : noSelectionText;
    }
    if (itemFields) itemFields.hidden = selected < 0;
    if (resetItemBtn) resetItemBtn.hidden = selected < 0;
    if (itemColStart) itemColStart.value = String(placement?.columnStart ?? 0);
    if (itemColSpan) itemColSpan.value = String(placement?.columnSpan ?? 1);
    if (itemRowStart) itemRowStart.value = String(placement?.rowStart ?? 0);
    if (itemRowSpan) itemRowSpan.value = String(placement?.rowSpan ?? 1);
  }

  function renderPreview(): void {
    if (!preview) return;
    preview.textContent = "";
    const count = cellCount();
    for (let i = 0; i < count; i++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `${ITEM_COLORS[i % ITEM_COLORS.length]} flex min-h-12 items-center justify-center rounded-lg text-sm font-semibold text-white transition-transform hover:scale-[1.02]`;
      cell.textContent = String(i + 1);
      cell.setAttribute("aria-label", `${itemWord} ${i + 1}`);

      const placement = placements.get(i);
      if (placement) {
        const declarations = buildItemDeclarations(placement);
        for (const declaration of declarations) {
          const [property, value] = declaration.replace(/;$/, "").split(": ");
          if (property === "grid-column") cell.style.gridColumn = value;
          if (property === "grid-row") cell.style.gridRow = value;
        }
      }
      if (i === selected) cell.classList.add(...SELECTED_CLASSES);

      cell.addEventListener("click", () => {
        selected = selected === i ? -1 : i;
        renderPreview();
        renderItemPanel();
      });
      preview.append(cell);
    }
  }

  function update(): void {
    if (!preview || !output) return;
    syncItems();
    const result = buildGridCss(state);
    preview.style.display = "grid";
    preview.style.gridTemplateColumns = result.columnTemplate;
    preview.style.gridTemplateRows = result.rowTemplate === "none" ? "" : result.rowTemplate;
    preview.style.columnGap = `${state.columnGap}px`;
    preview.style.rowGap = `${state.rowGap}px`;
    preview.style.justifyItems = state.justifyItems;
    preview.style.alignItems = state.alignItems;
    output.textContent = result.css;
  }

  function renderTracks(kind: TrackKind): void {
    const host = kind === "columns" ? colTracks : rowTracks;
    if (!host) return;
    const tracks = state[kind];
    const word = kind === "columns" ? columnWord : rowWord;
    host.textContent = "";

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      const row = document.createElement("div");
      row.className = "flex items-center gap-2";

      const label = document.createElement("span");
      label.className = "w-20 flex-none truncate text-xs text-zinc-500 dark:text-zinc-400";
      label.textContent = `${word} ${i + 1}`;

      const size = document.createElement("input");
      size.type = "text";
      size.inputMode = "decimal";
      size.autocomplete = "off";
      size.value = formatNumber(track.value, { maxDecimals: 4, grouping: false });
      size.disabled = track.unit === "auto";
      // min-w-0: a flex item input keeps its intrinsic ~150 px width otherwise.
      size.className = `${FIELD_CLASS} min-w-0 flex-1 disabled:opacity-40`;
      size.setAttribute("aria-label", `${word} ${i + 1} ${sizeWord}`);
      size.addEventListener("input", () => {
        const n = readNum(size);
        if (!Number.isFinite(n)) return;
        track.value = Math.max(0, n);
        update();
      });

      const unit = document.createElement("select");
      // FIELD_CLASS starts with w-full, which beat w-20 and pushed the row 82 px past a
      // 320 px screen; the unit select gets a fixed width only.
      unit.className = `${FIELD_CLASS.replace("w-full ", "")} w-20 flex-none`;
      unit.setAttribute("aria-label", `${word} ${i + 1} ${unitWord}`);
      for (const option of UNITS) {
        const opt = document.createElement("option");
        opt.value = option;
        opt.textContent = option;
        if (option === track.unit) opt.selected = true;
        unit.append(opt);
      }
      unit.addEventListener("change", () => {
        track.unit = unit.value as TrackUnit;
        size.disabled = track.unit === "auto";
        update();
      });

      row.append(label, size, unit);
      host.append(row);
    }
  }

  function resizeTracks(kind: TrackKind, count: number): void {
    const tracks = state[kind];
    while (tracks.length > count) tracks.pop();
    while (tracks.length < count) tracks.push(defaultTrack());
    renderTracks(kind);
    renderPreview();
    renderItemPanel();
    update();
  }

  function readItemPanel(): void {
    if (selected < 0) return;
    const placement: GridItemPlacement = {
      index: selected,
      columnStart: Math.max(0, Number(itemColStart?.value) || 0),
      columnSpan: Math.max(1, Number(itemColSpan?.value) || 1),
      rowStart: Math.max(0, Number(itemRowStart?.value) || 0),
      rowSpan: Math.max(1, Number(itemRowSpan?.value) || 1),
    };
    const isDefault =
      placement.columnStart === 0 &&
      placement.columnSpan === 1 &&
      placement.rowStart === 0 &&
      placement.rowSpan === 1;
    if (isDefault) placements.delete(selected);
    else placements.set(selected, placement);
    renderPreview();
    update();
  }

  colCount?.addEventListener("input", () => {
    const count = Math.max(1, Number(colCount.value) || 1);
    if (colCountValue) colCountValue.textContent = String(count);
    resizeTracks("columns", count);
  });

  rowCount?.addEventListener("input", () => {
    const count = Math.max(1, Number(rowCount.value) || 1);
    if (rowCountValue) rowCountValue.textContent = String(count);
    resizeTracks("rows", count);
  });

  colGap?.addEventListener("input", () => {
    state.columnGap = Number(colGap.value) || 0;
    if (colGapValue) colGapValue.textContent = `${state.columnGap}px`;
    update();
  });

  rowGap?.addEventListener("input", () => {
    state.rowGap = Number(rowGap.value) || 0;
    if (rowGapValue) rowGapValue.textContent = `${state.rowGap}px`;
    update();
  });

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-justify-btn]")) {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-justify-btn") as GridAlign | null;
      if (!value) return;
      state.justifyItems = value;
      setToggle("data-justify-btn", value);
      update();
    });
  }

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-align-btn]")) {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-align-btn") as GridAlign | null;
      if (!value) return;
      state.alignItems = value;
      setToggle("data-align-btn", value);
      update();
    });
  }

  for (const field of [itemColStart, itemColSpan, itemRowStart, itemRowSpan]) {
    field?.addEventListener("input", readItemPanel);
  }

  resetItemBtn?.addEventListener("click", () => {
    if (selected < 0) return;
    placements.delete(selected);
    renderItemPanel();
    renderPreview();
    update();
  });

  bindCopy(copyBtn, () => output?.textContent ?? "");

  if (colCount) colCount.value = String(state.columns.length);
  if (colCountValue) colCountValue.textContent = String(state.columns.length);
  if (rowCount) rowCount.value = String(state.rows.length);
  if (rowCountValue) rowCountValue.textContent = String(state.rows.length);
  if (colGap) colGap.value = String(state.columnGap);
  if (colGapValue) colGapValue.textContent = `${state.columnGap}px`;
  if (rowGap) rowGap.value = String(state.rowGap);
  if (rowGapValue) rowGapValue.textContent = `${state.rowGap}px`;

  setToggle("data-justify-btn", state.justifyItems);
  setToggle("data-align-btn", state.alignItems);
  renderTracks("columns");
  renderTracks("rows");
  renderPreview();
  renderItemPanel();
  update();
}
