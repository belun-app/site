import {
  type AreaUnit,
  type LengthUnit,
  type RoomInput,
  type ShapeKind,
  type SquareFootageResult,
  calculateSquareFootage,
  formatFeetInches,
} from "@belun/tool-engines/math/square-footage-calculator";
import { copyWithFeedback } from "../../lib/copy";
import { bindArrowStep, pageLang, parseDecimal, readNumOr } from "../../lib/num";

interface Labels {
  /** Dimension labels, keyed by shape then by slot a–d. */
  shapes: Record<string, Record<string, string>>;
  problems: Record<string, string>;
  /** Short unit suffix shown next to each dimension box. */
  units: Record<string, string>;
  /** "Room {n}" — the placeholder for an unnamed row. */
  roomPlaceholder: string;
  /** Copy-button confirmation; from the page (data-labels). */
  copied?: string;
  /** Words used in the copied summary. */
  summaryWaste?: string;
  summaryPacks?: string;
}

const FALLBACK: Labels = {
  shapes: {
    rectangle: { a: "Length", b: "Width" },
    lshape: { a: "Length", b: "Width", c: "Cut-out length", d: "Cut-out width" },
    circle: { a: "Diameter" },
    triangle: { a: "Side A", b: "Side B", c: "Side C" },
    trapezoid: { a: "Side A", b: "Side B", c: "Height" },
  },
  problems: {},
  units: { ft: "ft", in: "in", ftin: "ft", yd: "yd", m: "m", cm: "cm", mm: "mm" },
  roomPlaceholder: "Room {n}",
  summaryWaste: "waste",
  summaryPacks: "packs",
};

/** Dimension slots each shape reads, in the order they are shown. */
const SHAPE_DIMS: Record<ShapeKind, string[]> = {
  rectangle: ["a", "b"],
  lshape: ["a", "b", "c", "d"],
  circle: ["a"],
  triangle: ["a", "b", "c"],
  trapezoid: ["a", "b", "c"],
};

const STORAGE_KEY = "belun:square-footage";

const SQ_FT_TO_SQ_M = 0.09290304;

interface RowEls {
  root: HTMLElement;
  name: HTMLInputElement | null;
  shape: HTMLSelectElement | null;
  unit: HTMLSelectElement | null;
  quantity: HTMLInputElement | null;
  ceiling: HTMLInputElement | null;
  ceilingIn: HTMLInputElement | null;
  area: HTMLElement | null;
  areaAlt: HTMLElement | null;
  share: HTMLElement | null;
  note: HTMLElement | null;
}

export function mount(container: HTMLElement): void {
  const roomsEl = container.querySelector<HTMLElement>("[data-rooms]");
  const template = container.querySelector<HTMLTemplateElement>("[data-row-template]");
  if (!roomsEl || !template) return;

  const locale = container.dataset.locale ?? "en";
  const currency = container.dataset.currency ?? "USD";
  const metricFirst = container.dataset.metricFirst === "true";
  // Optional per-page settings; the defaults are what every page used before.
  const storageKey = container.dataset.storageKey ?? STORAGE_KEY;
  const exampleCoverage = container.dataset.exampleCoverage ?? (metricFirst ? "2.2" : "23.8");
  const examplePackPrice = container.dataset.examplePackPrice ?? "62";

  let labels = FALLBACK;
  try {
    labels = { ...FALLBACK, ...(JSON.parse(container.dataset.labels ?? "{}") as Partial<Labels>) };
  } catch {
    // A malformed label payload should not take the calculator down with it.
  }

  const num0 = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const num1 = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const num2 = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const num4 = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  });

  const out = (name: string) => container.querySelector<HTMLElement>(`[data-${name}]`);

  const wasteEl = container.querySelector<HTMLInputElement>("[data-waste]");
  const coverageEl = container.querySelector<HTMLInputElement>("[data-coverage]");
  const coverageUnitEl = container.querySelector<HTMLSelectElement>("[data-coverage-unit]");
  const packPriceEl = container.querySelector<HTMLInputElement>("[data-pack-price]");
  const areaPriceEl = container.querySelector<HTMLInputElement>("[data-area-price]");
  const priceUnitEl = container.querySelector<HTMLSelectElement>("[data-price-unit]");

  const totalSqFtEl = out("total-sqft");
  const totalSqMEl = out("total-sqm");
  const totalSqYdEl = out("total-sqyd");
  const totalSqInEl = out("total-sqin");
  const totalAcresEl = out("total-acres");
  const perimeterEl = out("total-perimeter");
  const perimeterMEl = out("total-perimeter-m");
  const wallEl = out("total-wall");
  const wallMEl = out("total-wall-m");
  const squareSideEl = out("square-side");
  const squareSideImpEl = out("square-side-imperial");
  const roomsCountedEl = out("rooms-counted");
  const averageEl = out("average-room");
  const largestEl = out("largest-room");

  // Optional metric read-outs for pages that work in square metres. Square feet are
  // converted for display only; the engine keeps its own units.
  const totalSotkaEl = out("total-sotka");
  const totalHectareEl = out("total-hectare");
  const averageMEl = out("average-room-m");
  const largestMEl = out("largest-room-m");
  const squareSideMEl = out("square-side-m");
  const wasteAreaMEl = out("waste-area-m");
  const leftoverMEl = out("leftover-area-m");
  const costPerSqMEl = out("cost-per-sqm");

  const orderSqFtEl = out("order-sqft");
  const orderSqMEl = out("order-sqm");
  const wasteAreaEl = out("waste-area");
  const packsEl = out("packs-needed");
  const leftoverEl = out("leftover-area");
  const costEl = out("total-cost");
  const costPerSqFtEl = out("cost-per-sqft");

  const packBlocks = [...container.querySelectorAll<HTMLElement>("[data-pack-block]")];
  const areaPriceBlocks = [...container.querySelectorAll<HTMLElement>("[data-area-price-block]")];
  const problemNote = out("problem-note");
  const wallBlock = out("wall-block");

  let last: SquareFootageResult | null = null;

  function rows(): RowEls[] {
    return [...roomsEl.querySelectorAll<HTMLElement>("[data-room]")].map((root) => ({
      root,
      name: root.querySelector<HTMLInputElement>("[data-name]"),
      shape: root.querySelector<HTMLSelectElement>("[data-shape]"),
      unit: root.querySelector<HTMLSelectElement>("[data-unit]"),
      quantity: root.querySelector<HTMLInputElement>("[data-quantity]"),
      ceiling: root.querySelector<HTMLInputElement>("[data-ceiling]"),
      ceilingIn: root.querySelector<HTMLInputElement>("[data-ceiling-inches]"),
      area: root.querySelector<HTMLElement>("[data-room-area]"),
      areaAlt: root.querySelector<HTMLElement>("[data-room-area-alt]"),
      share: root.querySelector<HTMLElement>("[data-room-share]"),
      note: root.querySelector<HTMLElement>("[data-room-note]"),
    }));
  }

  function dimInput(root: HTMLElement, slot: string): HTMLInputElement | null {
    return root.querySelector<HTMLInputElement>(`[data-dim-input="${slot}"]`);
  }

  function dimInches(root: HTMLElement, slot: string): HTMLInputElement | null {
    return root.querySelector<HTMLInputElement>(`[data-dim-inches="${slot}"]`);
  }

  /**
   * Shows only the dimension boxes the chosen shape reads, relabels them, and
   * toggles the inches column. Hidden boxes keep their values, so flipping to
   * a circle and back does not wipe the width you already measured.
   */
  function syncRow(row: RowEls, index: number) {
    const shape = (row.shape?.value ?? "rectangle") as ShapeKind;
    const unit = (row.unit?.value ?? "ft") as LengthUnit;
    const active = SHAPE_DIMS[shape] ?? SHAPE_DIMS.rectangle;
    const shapeLabels = labels.shapes[shape] ?? {};

    for (const group of row.root.querySelectorAll<HTMLElement>("[data-dim]")) {
      const slot = group.dataset.dim ?? "";
      const on = active.includes(slot);
      group.classList.toggle("hidden", !on);
      const text = shapeLabels[slot] ?? slot.toUpperCase();
      const label = group.querySelector<HTMLElement>("[data-dim-label]");
      if (label && on) label.textContent = text;
      if (on) dimInput(row.root, slot)?.setAttribute("aria-label", text);
      const inches = group.querySelector<HTMLElement>("[data-inches-wrap]");
      inches?.classList.toggle("hidden", unit !== "ftin");
    }

    const ceilingInches = row.root.querySelector<HTMLElement>("[data-ceiling-wrap]");
    ceilingInches?.classList.toggle("hidden", unit !== "ftin");

    for (const el of row.root.querySelectorAll<HTMLElement>("[data-unit-suffix]")) {
      el.textContent = labels.units[unit] ?? unit;
    }

    if (row.name) row.name.placeholder = labels.roomPlaceholder.replace("{n}", String(index + 1));
  }

  /**
   * A field's text as a number for the engine, read in the page language: on EN
   * "4,000" is four thousand, on RU "4,5" is four and a half. The engine's own
   * string parser cannot know the page language, so it only ever gets numbers.
   * Empty -> NaN (the engine treats it as blank); junk -> 0 (a half-typed value).
   * Foot and inch marks typed out of habit (12' or 6") are ignored.
   */
  function num(text: string | undefined): number {
    const cleaned = (text ?? "").replace(/["″′]/g, "").replace(/'+\s*$/, "");
    const r = parseDecimal(cleaned);
    if (r.ok) return r.value;
    return r.error === "empty" ? Number.NaN : 0;
  }

  /** The row as the engine reads it: every number already parsed. */
  function parsedRow(raw: RoomInput): RoomInput {
    const n = (v: string | number | undefined) => (typeof v === "number" ? v : num(v));
    return {
      ...raw,
      a: n(raw.a),
      b: n(raw.b),
      c: n(raw.c),
      d: n(raw.d),
      aIn: n(raw.aIn),
      bIn: n(raw.bIn),
      cIn: n(raw.cIn),
      dIn: n(raw.dIn),
      quantity: n(raw.quantity),
      ceilingHeight: n(raw.ceilingHeight),
      ceilingHeightIn: n(raw.ceilingHeightIn),
    };
  }

  function readRow(row: RowEls): RoomInput {
    const shape = (row.shape?.value ?? "rectangle") as ShapeKind;
    const unit = (row.unit?.value ?? "ft") as LengthUnit;
    const value = (slot: string) => dimInput(row.root, slot)?.value ?? "";
    const inches = (slot: string) => dimInches(row.root, slot)?.value ?? "";

    return {
      name: row.name?.value ?? "",
      shape,
      unit,
      a: value("a"),
      b: value("b"),
      c: value("c"),
      d: value("d"),
      aIn: inches("a"),
      bIn: inches("b"),
      cIn: inches("c"),
      dIn: inches("d"),
      quantity: row.quantity?.value ?? "1",
      ceilingHeight: row.ceiling?.value ?? "",
      ceilingHeightIn: row.ceilingIn?.value ?? "",
    };
  }

  /** A plain "5.2" from the example or storage is shown as "5,2" on the RU page. */
  const local = (v: unknown): string => {
    const s = v === undefined || v === null ? "" : String(v);
    return pageLang() === "ru" && /^-?\d+\.\d+$/.test(s) ? s.replace(".", ",") : s;
  };

  function writeRow(row: RowEls, data: RoomInput) {
    if (row.shape) row.shape.value = data.shape ?? "rectangle";
    if (row.unit) row.unit.value = data.unit ?? "ft";
    if (row.name) row.name.value = String(data.name ?? "");
    if (row.quantity) row.quantity.value = local(data.quantity ?? "1");
    if (row.ceiling) row.ceiling.value = local(data.ceilingHeight);
    if (row.ceilingIn) row.ceilingIn.value = local(data.ceilingHeightIn);

    const pairs: [string, unknown, unknown][] = [
      ["a", data.a, data.aIn],
      ["b", data.b, data.bIn],
      ["c", data.c, data.cIn],
      ["d", data.d, data.dIn],
    ];
    for (const [slot, main, inch] of pairs) {
      const el = dimInput(row.root, slot);
      if (el) el.value = local(main);
      const inchEl = dimInches(row.root, slot);
      if (inchEl) inchEl.value = local(inch);
    }
  }

  function addRow(data?: RoomInput): RowEls {
    const fragment = template.content.cloneNode(true) as DocumentFragment;
    roomsEl.appendChild(fragment);
    const all = rows();
    const row = all[all.length - 1];
    if (data) writeRow(row, data);
    // ArrowUp/ArrowDown stepping that the old type="number" boxes had.
    for (const el of row.root.querySelectorAll<HTMLInputElement>("[data-dim-input]")) {
      bindArrowStep(el, { min: 0 });
    }
    for (const el of row.root.querySelectorAll<HTMLInputElement>("[data-dim-inches]")) {
      bindArrowStep(el, { min: 0, max: 11 });
    }
    bindArrowStep(row.quantity, { min: 1 });
    bindArrowStep(row.ceiling, { min: 0 });
    bindArrowStep(row.ceilingIn, { min: 0, max: 11 });
    syncRow(row, all.length - 1);
    return row;
  }

  function removeRow(root: HTMLElement) {
    if (rows().length <= 1) {
      // Never leave the list empty: wipe the last row instead of deleting it.
      const row = rows()[0];
      writeRow(row, { name: "", shape: "rectangle", unit: row.unit?.value as LengthUnit, a: "" });
      syncRow(row, 0);
      update();
      return;
    }
    root.remove();
    rows().forEach((row, i) => syncRow(row, i));
    update();
  }

  function areaText(sqft: number, sqm: number): string {
    return metricFirst
      ? `${num2.format(sqm)} m² · ${num2.format(sqft)} ft²`
      : `${num2.format(sqft)} ft² · ${num2.format(sqm)} m²`;
  }

  function update() {
    const all = rows();
    const result = calculateSquareFootage(all.map(readRow).map(parsedRow), {
      wastePercent: num(wasteEl?.value),
      coveragePerPack: num(coverageEl?.value),
      coverageUnit: (coverageUnitEl?.value ?? "sqft") as AreaUnit,
      pricePerPack: num(packPriceEl?.value),
      pricePerArea: num(areaPriceEl?.value),
      priceUnit: (priceUnitEl?.value ?? "sqft") as AreaUnit,
    });
    last = result;

    result.rooms.forEach((room, i) => {
      const row = all[i];
      if (!row) return;
      const good = room.used && room.problem === null;

      if (row.area) row.area.textContent = good ? num2.format(room.totalSqFt) : "—";
      if (row.areaAlt) row.areaAlt.textContent = good ? num2.format(room.totalSqM) : "—";
      if (row.share) {
        row.share.textContent =
          good && room.sharePercent > 0 ? `${num1.format(room.sharePercent)}%` : "—";
      }
      if (row.note) {
        const text = room.problem ? (labels.problems[room.problem] ?? "") : "";
        row.note.textContent = text;
        row.note.classList.toggle("hidden", !text);
      }
    });

    if (totalSqFtEl) totalSqFtEl.textContent = num2.format(result.totalSqFt);
    if (totalSqMEl) totalSqMEl.textContent = num2.format(result.totalSqM);
    if (totalSqYdEl) totalSqYdEl.textContent = num2.format(result.totalSqYd);
    if (totalSqInEl) totalSqInEl.textContent = num0.format(result.totalSqIn);
    if (totalAcresEl) totalAcresEl.textContent = num4.format(result.totalAcres);
    if (perimeterEl) perimeterEl.textContent = num2.format(result.totalPerimeterFt);
    if (perimeterMEl) perimeterMEl.textContent = num2.format(result.totalPerimeterM);
    if (wallEl) wallEl.textContent = num2.format(result.totalWallSqFt);
    if (wallMEl) wallMEl.textContent = num2.format(result.totalWallSqM);
    if (squareSideEl) squareSideEl.textContent = num2.format(result.equivalentSquareSideFt);
    if (squareSideImpEl) {
      squareSideImpEl.textContent = formatFeetInches(result.equivalentSquareSideFt);
    }
    if (roomsCountedEl) roomsCountedEl.textContent = num0.format(result.roomsCounted);
    if (averageEl) averageEl.textContent = num2.format(result.averageRoomSqFt);
    if (largestEl) largestEl.textContent = num2.format(result.largestRoomSqFt);

    const toSqM = (sqft: number) => sqft * SQ_FT_TO_SQ_M;
    if (totalSotkaEl) totalSotkaEl.textContent = num4.format(result.totalSqM / 100);
    if (totalHectareEl) totalHectareEl.textContent = num4.format(result.totalSqM / 10000);
    if (averageMEl) averageMEl.textContent = num2.format(toSqM(result.averageRoomSqFt));
    if (largestMEl) largestMEl.textContent = num2.format(toSqM(result.largestRoomSqFt));
    if (squareSideMEl) {
      squareSideMEl.textContent = num2.format(Math.sqrt(toSqM(result.totalSqFt)));
    }

    const m = result.materials;
    if (orderSqFtEl) orderSqFtEl.textContent = num2.format(m.orderSqFt);
    if (orderSqMEl) orderSqMEl.textContent = num2.format(m.orderSqM);
    if (wasteAreaEl) wasteAreaEl.textContent = num2.format(m.wasteSqFt);
    if (packsEl) packsEl.textContent = m.packsNeeded > 0 ? num0.format(m.packsNeeded) : "—";
    if (leftoverEl) leftoverEl.textContent = num2.format(m.leftoverSqFt);
    if (costEl) costEl.textContent = m.totalCost > 0 ? money.format(m.totalCost) : "—";
    if (costPerSqFtEl) {
      costPerSqFtEl.textContent = m.costPerSqFt > 0 ? money.format(m.costPerSqFt) : "—";
    }
    if (wasteAreaMEl) wasteAreaMEl.textContent = num2.format(toSqM(m.wasteSqFt));
    if (leftoverMEl) leftoverMEl.textContent = num2.format(toSqM(m.leftoverSqFt));
    if (costPerSqMEl) {
      const sqm = toSqM(result.totalSqFt);
      costPerSqMEl.textContent = m.totalCost > 0 && sqm > 0 ? money.format(m.totalCost / sqm) : "—";
    }

    const byPack = readNumOr(coverageEl, 0) > 0;
    for (const block of packBlocks) block.classList.toggle("hidden", !byPack);
    for (const block of areaPriceBlocks) block.classList.toggle("hidden", byPack);
    problemNote?.classList.toggle("hidden", !result.hasProblem);
    wallBlock?.classList.toggle("hidden", result.totalWallSqFt <= 0);

    save(all.map(readRow));
  }

  function save(data: RoomInput[]) {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          rooms: data,
          waste: wasteEl?.value ?? "",
          coverage: coverageEl?.value ?? "",
          coverageUnit: coverageUnitEl?.value ?? "",
          packPrice: packPriceEl?.value ?? "",
          areaPrice: areaPriceEl?.value ?? "",
          priceUnit: priceUnitEl?.value ?? "",
        }),
      );
    } catch {
      // Private browsing or a full quota — the calculator works without saving.
    }
  }

  function restore(): boolean {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(storageKey);
    } catch {
      return false;
    }
    if (!stored) return false;

    try {
      const parsed = JSON.parse(stored) as {
        rooms?: RoomInput[];
        waste?: string;
        coverage?: string;
        coverageUnit?: string;
        packPrice?: string;
        areaPrice?: string;
        priceUnit?: string;
      };
      if (!Array.isArray(parsed.rooms) || parsed.rooms.length === 0) return false;

      roomsEl.replaceChildren();
      for (const room of parsed.rooms) addRow(room);

      if (wasteEl && parsed.waste !== undefined) wasteEl.value = parsed.waste;
      if (coverageEl && parsed.coverage !== undefined) coverageEl.value = parsed.coverage;
      if (coverageUnitEl && parsed.coverageUnit) coverageUnitEl.value = parsed.coverageUnit;
      if (packPriceEl && parsed.packPrice !== undefined) packPriceEl.value = parsed.packPrice;
      if (areaPriceEl && parsed.areaPrice !== undefined) areaPriceEl.value = parsed.areaPrice;
      if (priceUnitEl && parsed.priceUnit) priceUnitEl.value = parsed.priceUnit;
      return true;
    } catch {
      return false;
    }
  }

  function summary(): string {
    const result = last;
    if (!result) return "";
    const lines: string[] = [];

    result.rooms.forEach((room, i) => {
      if (!room.used || room.problem !== null) return;
      const name = room.name || labels.roomPlaceholder.replace("{n}", String(i + 1));
      const qty = room.quantity > 1 ? ` ×${room.quantity}` : "";
      const sqft = `${num2.format(room.totalSqFt)} ft²`;
      const sqm = `${num2.format(room.totalSqM)} m²`;
      lines.push(metricFirst ? `${name}${qty}\t${sqm}\t${sqft}` : `${name}${qty}\t${sqft}\t${sqm}`);
    });

    const totalFt = `${num2.format(result.totalSqFt)} ft²`;
    const totalM = `${num2.format(result.totalSqM)} m²`;
    lines.push("");
    lines.push(metricFirst ? `${totalM} = ${totalFt}` : `${totalFt} = ${totalM}`);
    if (result.materials.orderSqFt > result.totalSqFt) {
      const order = metricFirst
        ? `${num2.format(result.materials.orderSqM)} m²`
        : `${num2.format(result.materials.orderSqFt)} ft²`;
      lines.push(`+ ${labels.summaryWaste ?? "waste"}: ${order}`);
    }
    if (result.materials.packsNeeded > 0) {
      lines.push(`${num0.format(result.materials.packsNeeded)} ${labels.summaryPacks ?? "packs"}`);
    }
    if (result.materials.totalCost > 0) {
      lines.push(money.format(result.materials.totalCost));
    }
    return lines.join("\n");
  }

  roomsEl.addEventListener("input", update);
  roomsEl.addEventListener("change", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.matches("[data-shape], [data-unit]")) {
      rows().forEach((row, i) => syncRow(row, i));
    }
    update();
  });
  roomsEl.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-remove]");
    if (!button) return;
    const root = button.closest<HTMLElement>("[data-room]");
    if (root) removeRow(root);
  });

  for (const el of [wasteEl, coverageEl, packPriceEl, areaPriceEl]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(wasteEl, { min: 0, max: 100 });
  bindArrowStep(coverageEl, { min: 0 });
  bindArrowStep(packPriceEl, { min: 0 });
  bindArrowStep(areaPriceEl, { min: 0 });
  for (const el of [coverageUnitEl, priceUnitEl]) {
    el?.addEventListener("change", update);
  }

  container.querySelector<HTMLButtonElement>("[data-add-room]")?.addEventListener("click", () => {
    const unit = rows()[0]?.unit?.value as LengthUnit | undefined;
    addRow({ name: "", shape: "rectangle", unit: unit ?? "ft", a: "" });
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-example]")?.addEventListener("click", () => {
    const unit: LengthUnit = metricFirst ? "m" : "ft";
    const example: RoomInput[] = metricFirst
      ? [
          { name: "", shape: "rectangle", unit, a: "5.2", b: "3.8", ceilingHeight: "2.7" },
          { name: "", shape: "rectangle", unit, a: "3.4", b: "3", ceilingHeight: "2.7" },
          {
            name: "",
            shape: "lshape",
            unit,
            a: "6",
            b: "4.5",
            c: "2",
            d: "1.5",
            ceilingHeight: "2.7",
          },
        ]
      : [
          { name: "", shape: "rectangle", unit, a: "17", b: "12.5", ceilingHeight: "9" },
          { name: "", shape: "rectangle", unit, a: "11", b: "10", ceilingHeight: "9" },
          { name: "", shape: "lshape", unit, a: "20", b: "15", c: "7", d: "5", ceilingHeight: "9" },
        ];
    roomsEl.replaceChildren();
    for (const room of example) addRow(room);
    if (wasteEl && !wasteEl.value) wasteEl.value = "10";
    if (coverageEl && !coverageEl.value) coverageEl.value = local(exampleCoverage);
    if (coverageUnitEl) coverageUnitEl.value = metricFirst ? "sqm" : "sqft";
    if (packPriceEl && !packPriceEl.value) packPriceEl.value = examplePackPrice;
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-reset]")?.addEventListener("click", () => {
    roomsEl.replaceChildren();
    addRow({ name: "", shape: "rectangle", unit: metricFirst ? "m" : "ft", a: "" });
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-copy]")?.addEventListener("click", (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const text = summary();
    if (!text) return;
    void copyWithFeedback(button, text, { copiedLabel: labels.copied });
  });

  container.querySelector<HTMLButtonElement>("[data-print]")?.addEventListener("click", () => {
    window.print();
  });

  if (!restore()) {
    addRow({ name: "", shape: "rectangle", unit: metricFirst ? "m" : "ft", a: "" });
  }
  rows().forEach((row, i) => syncRow(row, i));
  update();
}
