import {
  BULK_MAX,
  type BarcodeSymbology,
  type BulkList,
  type Drawing,
  PRINT_SPECS,
  SHEETS,
  barcodePdf,
  buildZip,
  bulkCsv,
  drawBarcode,
  drawingToSvg,
  importList,
  layoutSheet,
  parseBulk,
  randomLines,
  sequenceLines,
  uniqueName,
} from "@belun/tool-engines/utility/barcode-generator";
import { formatNumber } from "../../lib/num";
import { fill } from "./labels";
import type { BarcodeApi } from "./mount";
import { saveBlob, saveBytes, textMasks, toPng } from "./render";

const SHOWN = 100;
const MAX_FILE = 2 * 1024 * 1024;

/** UTF-8, or the Windows encoding in which Excel saves a CSV. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const ru = document.documentElement.lang === "ru";
    return new TextDecoder(ru ? "windows-1251" : "windows-1252").decode(bytes);
  }
}

export function mountMany(container: HTMLElement, api: BarcodeApi): void {
  const $ = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[data-${attr}]`);
  const list = $<HTMLTextAreaElement>("list");
  const type = $<HTMLSelectElement>("list-type");
  const sheetSelect = $<HTMLSelectElement>("sheet");
  if (!list || !type || !sheetSelect) return;
  const { labels, names } = api;

  const status = $("list-status");
  const table = $("list-table");
  const rowsBody = $("list-rows");
  const sheetStatus = $("sheet-status");
  const preview = $("sheet-preview");
  const buttons = ["sheet-pdf", "zip-svg", "zip-png", "list-csv"].map((a) =>
    $<HTMLButtonElement>(a),
  );
  const [pdfBtn, zipSvgBtn, zipPngBtn, csvBtn] = buttons;

  let data: BulkList = { rows: [], dropped: 0, header: null };
  /** What was left out of an opened file; gone with the next change of the list. */
  let fileNote = "";
  let busy = false;

  const sheet = () => SHEETS.find((s) => s.id === sheetSelect.value) ?? SHEETS[0];
  const dpi = () => Number($<HTMLSelectElement>("list-dpi")?.value) || 300;
  const showText = () => $<HTMLInputElement>("list-text")?.checked ?? true;
  const intOf = (attr: string, fallback: number) => {
    const n = Number.parseInt($<HTMLInputElement>(attr)?.value ?? "", 10);
    return Number.isFinite(n) ? n : fallback;
  };

  const job = () =>
    layoutSheet(data.rows, sheet(), {
      dpi: dpi(),
      copies: intOf("copies", 1),
      skip: intOf("skip", 0),
      showText: showText(),
    });

  function showRows() {
    const bad = data.rows.filter((r) => !r.result.ok);
    const good = data.rows.filter((r) => r.result.ok);
    const shown = [...bad, ...good].slice(0, SHOWN);
    table?.classList.toggle("hidden", shown.length === 0);
    rowsBody?.replaceChildren(
      ...shown.map((r) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        tr.dataset.ok = String(r.result.ok);
        const digits = r.value.replace(/\D/g, "");
        const added =
          ["ean13", "ean8", "upca", "itf14"].includes(r.result.symbology) &&
          r.result.text.length === digits.length + 1;
        const params: Record<string, string> = { ...r.result.errorParams };
        if (params.digit) params.to = params.digit;
        const state = !r.result.ok
          ? `${fill(labels[r.result.errorCode ?? ""], params) || (r.result.error ?? "")}${
              type?.value === "auto" && r.result.errorCode === "check-digit"
                ? ` ${labels["row-not-product"] ?? ""}`
                : ""
            }`
          : r.duplicateOf
            ? fill(labels["row-dup"], { n: String(r.duplicateOf) })
            : added
              ? fill(labels["row-added"], { d: r.result.text.slice(-1) })
              : labels["row-ok"];
        const cells = [
          String(r.line),
          r.result.ok ? r.result.text : r.value,
          names[r.result.symbology] ?? "",
          state ?? "",
        ];
        cells.forEach((text, i) => {
          const td = document.createElement("td");
          td.className = `py-1.5 px-3 align-top ${i < 2 ? "font-mono break-all" : ""} ${
            i === 3 && !r.result.ok ? "text-rose-700 dark:text-rose-400" : ""
          }`;
          td.textContent = text;
          tr.append(td);
        });
        return tr;
      }),
    );
    if (!status) return;
    if (!data.rows.length) {
      status.textContent = labels["list-empty"] ?? "";
      return;
    }
    const dup = data.rows.filter((r) => r.duplicateOf).length;
    const parts = [
      fill(labels["list-sum"], { ok: String(good.length), all: String(data.rows.length) }),
    ];
    if (fileNote) parts.push(fileNote);
    if (data.header !== null) parts.push(fill(labels["list-header"], { name: data.header }));
    if (bad.length) parts.push(fill(labels["list-bad"], { n: String(bad.length) }));
    if (dup) parts.push(fill(labels["list-dup"], { n: String(dup) }));
    if (data.dropped)
      parts.push(fill(labels["list-dropped"], { max: String(BULK_MAX), n: String(data.dropped) }));
    if (data.rows.length > SHOWN) parts.push(fill(labels["list-shown"], { n: String(SHOWN) }));
    status.textContent = parts.join(" ");
  }

  function showSheet() {
    const ok = data.rows.some((r) => r.result.ok);
    for (const b of buttons) if (b) b.disabled = !ok || busy;
    if (!ok) {
      if (sheetStatus) sheetStatus.textContent = "";
      preview?.classList.add("hidden");
      return;
    }
    const j = job();
    const parts = [
      fill(labels["sheet-sum"], {
        labels: String(j.labels),
        pages: String(j.pages.length),
        x: formatNumber(j.minX, { maxDecimals: 3 }),
      }),
    ];
    if (j.skipped) parts.push(fill(labels["sheet-skip"], { n: String(j.skipped) }));
    const formats = new Set(data.rows.filter((r) => r.result.ok).map((r) => r.result.symbology));
    for (const f of formats) {
      const spec = PRINT_SPECS[f];
      if (!spec || j.minX >= spec.min - 0.0005) continue;
      parts.push(
        fill(labels["sheet-small"], {
          name: names[f] ?? f,
          min: formatNumber(spec.min, { maxDecimals: 3 }),
        }),
      );
      break;
    }
    parts.push(labels["sheet-print"] ?? "");
    if (sheetStatus) sheetStatus.textContent = parts.join(" ");
    if (pdfBtn) pdfBtn.disabled = busy || j.labels === 0;
    showPreview(j.pages[0]);
  }

  /** The first page as one SVG: label outlines and bars. */
  function showPreview(page: ReturnType<typeof job>["pages"][number] | undefined) {
    if (!preview) return;
    preview.classList.toggle("hidden", !page);
    if (!page) return;
    const s = sheet();
    const per = s.cols * s.rows;
    const gridW = s.cols * s.label[0] + (s.cols - 1) * s.gap[0];
    const gridH = s.rows * s.label[1] + (s.rows - 1) * s.gap[1];
    let outline = "";
    for (let n = 0; n < per; n++) {
      const x = (s.page[0] - gridW) / 2 + (n % s.cols) * (s.label[0] + s.gap[0]);
      const y = (s.page[1] - gridH) / 2 + Math.floor(n / s.cols) * (s.label[1] + s.gap[1]);
      outline += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${s.label[0]}" height="${s.label[1]}" rx="1.5" fill="none" stroke="#d4d4d8" stroke-width="0.3"/>`;
    }
    const items = page.items
      .map((it) => {
        const inner = drawingToSvg(it.drawing, { background: null });
        return inner.replace(
          /^<svg ([^>]*?)width="[^"]*" height="[^"]*"/,
          `<svg $1 x="${it.x.toFixed(3)}" y="${it.y.toFixed(3)}" width="${(it.drawing.width * it.mmPerDot).toFixed(3)}" height="${(it.drawing.height * it.mmPerDot).toFixed(3)}"`,
        );
      })
      .join("");
    preview.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.page[0]} ${s.page[1]}" aria-hidden="true" style="display:block;width:100%;height:auto">${outline}${items}</svg>`;
  }

  function update() {
    data = parseBulk(list?.value ?? "", type?.value as BarcodeSymbology | "auto");
    showRows();
    showSheet();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    fileNote = "";
    clearTimeout(timer);
    timer = setTimeout(update, 150);
  };
  list.addEventListener("input", later);
  type.addEventListener("change", update);
  for (const attr of ["list-dpi", "list-text"]) $(attr)?.addEventListener("change", showSheet);
  for (const attr of ["copies", "skip"]) $(attr)?.addEventListener("input", showSheet);

  /** On leaving a field, what it holds becomes what is used. */
  const settle = (attr: string, fallback: number, limits: () => [number, number]) => {
    const el = $<HTMLInputElement>(attr);
    el?.addEventListener("change", () => {
      const [min, max] = limits();
      el.value = String(Math.min(max, Math.max(min, intOf(attr, fallback))) || fallback);
      showSheet();
    });
  };
  const lastLabel = () => sheet().cols * sheet().rows - 1;
  settle("copies", 1, () => [1, 100]);
  settle("skip", 0, () => [0, lastLabel()]);
  settle("series-count", 30, () => [1, BULK_MAX]);
  settle("series-step", 1, () => [-1e9, 1e9]);
  sheetSelect.addEventListener("change", () => {
    const skip = $<HTMLInputElement>("skip");
    if (skip) {
      skip.max = String(lastLabel());
      if (intOf("skip", 0) > lastLabel()) skip.value = skip.max;
    }
    showSheet();
  });

  const append = (lines: string[]) => {
    if (!lines.length) return;
    const before = list.value.replace(/\s+$/, "");
    list.value = (before ? `${before}\n` : "") + lines.join("\n");
    update();
  };

  $("list-clear")?.addEventListener("click", () => {
    fileNote = "";
    list.value = "";
    update();
    list.focus();
  });
  $("series-add")?.addEventListener("click", () => {
    const lines = sequenceLines({
      prefix: $<HTMLInputElement>("series-prefix")?.value ?? "",
      suffix: $<HTMLInputElement>("series-suffix")?.value ?? "",
      start: $<HTMLInputElement>("series-start")?.value.trim() ?? "",
      step: intOf("series-step", 1),
      count: intOf("series-count", 30),
    });
    if (!lines.length && status) status.textContent = labels["series-bad"] ?? "";
    append(lines);
  });
  $("random-add")?.addEventListener("click", () => {
    const format = type.value === "auto" ? "code128" : type.value;
    append(randomLines(format === "isbn" ? "ean13" : format, intOf("series-count", 30)));
  });

  const file = $<HTMLInputElement>("list-file");
  file?.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    if (f.size > MAX_FILE) {
      if (status) status.textContent = labels["file-big"] ?? "";
      return;
    }
    try {
      const file = importList(decodeText(new Uint8Array(await f.arrayBuffer())), {
        csv: /\.csv$/i.test(f.name),
        symbology: type.value as BarcodeSymbology | "auto",
      });
      if (file.symbology && [...type.options].some((o) => o.value === file.symbology))
        type.value = file.symbology;
      list.value = file.text;
      const columns: Record<string, string> = { value: file.value ?? "" };
      if (file.caption) columns.to = file.caption;
      fileNote = file.value === null ? "" : fill(labels["file-columns"], columns);
      update();
    } catch {
      if (status) status.textContent = labels["file-failed"] ?? "";
    }
  });

  // --- files ---

  const valid = () => data.rows.filter((r) => r.result.ok);

  async function work(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    for (const b of buttons) if (b) b.disabled = true;
    const before = sheetStatus?.textContent ?? "";
    if (sheetStatus) sheetStatus.textContent = labels.working ?? "";
    // Let the browser paint the message first.
    await new Promise((r) => setTimeout(r, 20));
    let failed = false;
    try {
      await task();
    } catch {
      failed = true;
    }
    busy = false;
    showSheet();
    if (sheetStatus) sheetStatus.textContent = failed ? (labels.failed ?? "") : before;
  }

  pdfBtn?.addEventListener("click", () =>
    work(async () => {
      const j = job();
      const drawings = new Set<Drawing>(j.pages.flatMap((p) => p.items.map((i) => i.drawing)));
      const { color } = api.color();
      const bytes = barcodePdf(j.pages, { color, masks: textMasks([...drawings]) });
      saveBytes(bytes, "barcode-labels.pdf", "application/pdf");
    }),
  );

  const drawRow = (r: BulkList["rows"][number]): Drawing =>
    drawBarcode(r.result, {
      module: 3,
      barHeight: 150,
      fontSize: 24,
      showText: showText(),
      caption: r.caption,
    });

  const zip = (entries: Array<{ name: string; data: Uint8Array }>, name: string) =>
    saveBlob(new Blob([buildZip(entries) as BlobPart], { type: "application/zip" }), name);

  zipSvgBtn?.addEventListener("click", () =>
    work(async () => {
      const used = new Set<string>();
      const entries = valid().map((r) => ({
        name: `${uniqueName(r.result.text, used)}.svg`,
        data: new TextEncoder().encode(drawingToSvg(drawRow(r), api.color())),
      }));
      zip(entries, "barcodes-svg.zip");
    }),
  );

  zipPngBtn?.addEventListener("click", () =>
    work(async () => {
      const used = new Set<string>();
      const entries: Array<{ name: string; data: Uint8Array }> = [];
      for (const r of valid()) {
        const png = await toPng(drawRow(r), { ...api.color(), zoom: 1, dpi: 300 });
        if (!png) throw new Error("png");
        entries.push({ name: `${uniqueName(r.result.text, used)}.png`, data: png });
      }
      zip(entries, "barcodes-png.zip");
    }),
  );

  csvBtn?.addEventListener("click", () => {
    const csv = bulkCsv(data.rows, [
      "line",
      "typed",
      "encoded",
      "type",
      "caption",
      "code128_font",
      "error",
    ]);
    // A byte-order mark, so Excel reads it as UTF-8.
    saveBlob(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }), "barcodes.csv");
  });

  update();
}
