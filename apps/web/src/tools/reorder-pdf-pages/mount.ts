import { openPdf, pageViewport, renderPage } from "@belun/tool-engines/pdf/pdf-to-jpg";
import {
  type PdfDocument,
  describeOrder,
  formatOrder,
  identityOrder,
  interleaveHalvesOrder,
  isIdentityOrder,
  movePage,
  parseOrder,
  reorderPdfPages,
  reverseOrder,
} from "@belun/tool-engines/pdf/reorder-pdf-pages";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";
import { paintPage } from "../pdf-to-jpg-converter/mount";

/** Thumbnails past this many pages are skipped — the grid stays usable with numbered cards. */
const MAX_THUMBNAILS = 60;
/** Pixel width of a rendered thumbnail before CSS scales it down. */
const THUMB_WIDTH = 190;

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const orderInput = container.querySelector<HTMLInputElement>("[data-order-input]");
  const gridEl = container.querySelector<HTMLElement>("[data-page-grid]");
  const previewEl = container.querySelector<HTMLElement>("[data-preview]");
  const saveBtn = container.querySelector<HTMLButtonElement>("[data-btn-save]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    thumbs: dropZone?.dataset.thumbsText ?? "Drawing page previews…",
    working: dropZone?.dataset.workingText ?? "Writing the new PDF…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    done: dropZone?.dataset.doneText ?? "Done",
    needFile: dropZone?.dataset.needFileText ?? "Add a PDF first.",
    failed: dropZone?.dataset.failedText ?? "Could not rewrite this PDF.",
    pageTitle: dropZone?.dataset.pageTitleText ?? "Page",
    moveLeft: dropZone?.dataset.moveLeftText ?? "Move earlier",
    moveRight: dropZone?.dataset.moveRightText ?? "Move later",
    remove: dropZone?.dataset.removeText ?? "Remove from output",
    unchanged: dropZone?.dataset.unchangedText ?? "Order unchanged — {total} pages",
    changed: dropZone?.dataset.changedText ?? "New order: {count} pages",
    omitted: dropZone?.dataset.omittedText ?? "left out: {pages}",
    duplicated: dropZone?.dataset.duplicatedText ?? "repeated: {pages}",
    noThumb: dropZone?.dataset.noThumbText ?? "preview off",
  };

  let fileName = "";
  let fileData: Uint8Array | null = null;
  let doc: PdfDocument | null = null;
  let pageCount = 0;
  let order: number[] = [];
  let busy = false;
  let downloadUrl: string | null = null;
  /** Rendered page bitmaps, keyed by 0-based source page index. */
  let thumbs = new Map<number, HTMLCanvasElement>();
  /** Bumped on every new file so a still-running render loop knows to give up. */
  let renderToken = 0;
  let dragFrom = -1;

  function setStatus(message: string, tone: "info" | "error" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = message
      ? `text-sm ${tone === "error" ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`
      : "";
  }

  function clearResult() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    resultEl?.classList.add("hidden");
  }

  function downloadName(): string {
    const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
    return `${base}-reordered.pdf`;
  }

  function fill(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key) =>
      key in values ? String(values[key]) : match,
    );
  }

  function updatePreview() {
    if (!previewEl) return;
    if (pageCount === 0) {
      previewEl.textContent = "";
      return;
    }

    const { omitted, duplicated } = describeOrder(order, pageCount);
    const base = isIdentityOrder(order, pageCount)
      ? fill(t.unchanged, { total: pageCount })
      : fill(t.changed, { count: order.length });

    const notes: string[] = [];
    if (omitted.length > 0) notes.push(fill(t.omitted, { pages: formatOrder(omitted) }));
    if (duplicated.length > 0) notes.push(fill(t.duplicated, { pages: formatOrder(duplicated) }));

    previewEl.textContent = notes.length > 0 ? `${base} · ${notes.join(" · ")}` : base;
  }

  function syncOrderInput() {
    if (orderInput && document.activeElement !== orderInput) orderInput.value = formatOrder(order);
  }

  /** Paints a cached page bitmap into a card's canvas, or leaves the placeholder in place. */
  function paintCard(card: HTMLElement, page: number) {
    const cached = thumbs.get(page - 1);
    const canvas = card.querySelector<HTMLCanvasElement>("canvas");
    if (!cached || !canvas) return;
    canvas.width = cached.width;
    canvas.height = cached.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(cached, 0, 0);
    canvas.classList.remove("hidden");
    card.querySelector<HTMLElement>("[data-placeholder]")?.classList.add("hidden");
  }

  function buildCard(page: number, slot: number): HTMLElement {
    const card = document.createElement("div");
    card.className =
      "group relative rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 cursor-grab active:cursor-grabbing";
    card.draggable = true;
    card.dataset.slot = String(slot);
    card.dataset.page = String(page);

    const frame = document.createElement("div");
    frame.className =
      "relative flex h-28 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800";

    const canvas = document.createElement("canvas");
    canvas.className = "hidden max-h-28 w-auto max-w-full shadow-sm";
    frame.appendChild(canvas);

    const placeholder = document.createElement("span");
    placeholder.dataset.placeholder = "";
    placeholder.className = "text-xs text-zinc-400 dark:text-zinc-500";
    placeholder.textContent = page > MAX_THUMBNAILS ? t.noThumb : "…";
    frame.appendChild(placeholder);

    card.appendChild(frame);

    const label = document.createElement("div");
    label.className = "mt-1.5 flex items-center justify-between gap-1";

    const badge = document.createElement("span");
    badge.className = "text-xs tabular-nums text-zinc-500 dark:text-zinc-400";
    badge.textContent = `${t.pageTitle} ${page}`;
    label.appendChild(badge);

    const buttons = document.createElement("span");
    buttons.className = "flex items-center gap-0.5";

    const mkButton = (glyph: string, title: string, action: string) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.title = title;
      button.setAttribute("aria-label", `${title} — ${t.pageTitle} ${page}`);
      button.className =
        "rounded px-1 text-xs leading-5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors";
      button.textContent = glyph;
      return button;
    };

    buttons.appendChild(mkButton("←", t.moveLeft, "left"));
    buttons.appendChild(mkButton("→", t.moveRight, "right"));
    buttons.appendChild(mkButton("✕", t.remove, "remove"));
    label.appendChild(buttons);

    card.appendChild(label);
    paintCard(card, page);
    return card;
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.textContent = "";
    order.forEach((page, slot) => {
      gridEl.appendChild(buildCard(page, slot));
    });
    updatePreview();
    syncOrderInput();
    if (saveBtn) saveBtn.disabled = order.length === 0;
  }

  function setOrder(next: number[]) {
    order = next;
    clearResult();
    setStatus("");
    renderGrid();
  }

  /** Renders thumbnails one page at a time so the grid stays interactive on a big file. */
  async function drawThumbnails(token: number) {
    if (!doc) return;
    const limit = Math.min(pageCount, MAX_THUMBNAILS);
    setStatus(t.thumbs);

    for (let i = 0; i < limit; i++) {
      if (token !== renderToken) return;

      let rendered: Awaited<ReturnType<typeof renderPage>> = null;
      try {
        rendered = await renderPage(doc, i, inflate);
      } catch {
        rendered = null;
      }
      if (token !== renderToken) return;

      if (rendered) {
        const natural = pageViewport(rendered, 1);
        const scale = Math.min(1.5, THUMB_WIDTH / Math.max(1, natural.width));
        const canvas = document.createElement("canvas");
        try {
          await paintPage(canvas, rendered, scale, true);
          thumbs.set(i, canvas);
        } catch {
          // A page that won't rasterise still reorders fine; leave its card blank.
        }
      }
      if (token !== renderToken) return;

      if (thumbs.has(i)) {
        for (const card of container.querySelectorAll<HTMLElement>("[data-page]")) {
          if (card.dataset.page === String(i + 1)) paintCard(card, i + 1);
        }
      }

      // Hand the frame back so a drag or a click lands while the rest of the pages render.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (token === renderToken) setStatus("");
  }

  function resetFile() {
    renderToken++;
    fileName = "";
    fileData = null;
    doc = null;
    pageCount = 0;
    order = [];
    thumbs = new Map();
    if (fileInfoEl) fileInfoEl.textContent = "";
    if (gridEl) gridEl.textContent = "";
    if (orderInput) orderInput.value = "";
    if (previewEl) previewEl.textContent = "";
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (saveBtn) saveBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    resetFile();
    busy = true;
    setStatus(t.reading);

    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const opened = await openPdf(data, inflate);
      if (!opened.ok || !opened.doc) {
        resetFile();
        setStatus(opened.error ?? t.notPdf, "error");
        return;
      }

      fileName = file.name;
      fileData = data;
      doc = opened.doc;
      pageCount = opened.pageCount;
      order = identityOrder(pageCount);

      const label = pageCount === 1 ? t.page : t.pages;
      if (fileInfoEl) {
        fileInfoEl.textContent = `${file.name} · ${pageCount} ${label} · ${formatBytes(data.length)}`;
      }
      controls?.classList.remove("hidden");
      if (clearBtn) clearBtn.disabled = false;
      renderGrid();

      const token = ++renderToken;
      void drawThumbnails(token);
    } catch {
      resetFile();
      setStatus(t.notPdf, "error");
    } finally {
      busy = false;
    }
  }

  async function save() {
    if (busy) return;
    if (!fileData) {
      setStatus(t.needFile, "error");
      return;
    }

    busy = true;
    clearResult();
    setStatus(t.working);
    if (saveBtn) saveBtn.disabled = true;

    // Yield a frame so the label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await reorderPdfPages(fileData, { order, baseName: fileName }, inflate);

    busy = false;
    if (saveBtn) saveBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? t.failed, "error");
      return;
    }

    const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);
    if (downloadEl) {
      downloadEl.href = downloadUrl;
      downloadEl.download = downloadName();
    }
    if (resultTextEl) {
      const label = result.outputPages === 1 ? t.page : t.pages;
      resultTextEl.textContent = `${t.done}: ${result.outputPages} ${label} · ${formatBytes(result.sizeBytes)}`;
    }
    resultEl?.classList.remove("hidden");
    setStatus("");
  }

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file);
    fileInput.value = "";
  });

  if (dropZone) {
    for (const type of ["dragenter", "dragover"]) {
      dropZone.addEventListener(type, (event) => {
        event.preventDefault();
        dropZone.classList.add("border-zinc-900", "dark:border-zinc-100");
      });
    }
    for (const type of ["dragleave", "drop"]) {
      dropZone.addEventListener(type, (event) => {
        event.preventDefault();
        dropZone.classList.remove("border-zinc-900", "dark:border-zinc-100");
      });
    }
    dropZone.addEventListener("drop", (event) => {
      const file = (event as DragEvent).dataTransfer?.files?.[0];
      if (file) void loadFile(file);
    });
  }

  // Per-card buttons: one listener on the grid rather than three per page.
  gridEl?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-action]");
    const card = button?.closest<HTMLElement>("[data-slot]");
    if (!button || !card) return;

    const slot = Number.parseInt(card.dataset.slot ?? "-1", 10);
    if (slot < 0) return;

    if (button.dataset.action === "left" && slot > 0) setOrder(movePage(order, slot, slot - 1));
    else if (button.dataset.action === "right" && slot < order.length - 1)
      setOrder(movePage(order, slot, slot + 1));
    else if (button.dataset.action === "remove" && order.length > 1)
      setOrder(order.filter((_, i) => i !== slot));
  });

  gridEl?.addEventListener("dragstart", (event) => {
    const card = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-slot]");
    if (!card) return;
    dragFrom = Number.parseInt(card.dataset.slot ?? "-1", 10);
    card.classList.add("opacity-40");
    (event as DragEvent).dataTransfer?.setData("text/plain", String(dragFrom));
    const transfer = (event as DragEvent).dataTransfer;
    if (transfer) transfer.effectAllowed = "move";
  });

  gridEl?.addEventListener("dragover", (event) => {
    if (dragFrom < 0) return;
    event.preventDefault();
    const transfer = (event as DragEvent).dataTransfer;
    if (transfer) transfer.dropEffect = "move";
    const card = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-slot]");
    for (const other of container.querySelectorAll<HTMLElement>("[data-slot]")) {
      other.classList.toggle("ring-2", other === card);
      other.classList.toggle("ring-zinc-900", other === card);
      other.classList.toggle("dark:ring-zinc-100", other === card);
    }
  });

  gridEl?.addEventListener("drop", (event) => {
    if (dragFrom < 0) return;
    event.preventDefault();
    const card = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-slot]");
    const to = card ? Number.parseInt(card.dataset.slot ?? "-1", 10) : order.length - 1;
    const from = dragFrom;
    dragFrom = -1;
    if (to >= 0 && to !== from) setOrder(movePage(order, from, to));
    else renderGrid();
  });

  gridEl?.addEventListener("dragend", () => {
    dragFrom = -1;
    for (const card of container.querySelectorAll<HTMLElement>("[data-slot]")) {
      card.classList.remove("opacity-40", "ring-2", "ring-zinc-900", "dark:ring-zinc-100");
    }
  });

  orderInput?.addEventListener("input", () => {
    if (pageCount === 0) return;
    clearResult();
    const parsed = parseOrder(orderInput.value, pageCount);
    if (!parsed.ok) {
      setStatus(parsed.error ?? "", "error");
      if (saveBtn) saveBtn.disabled = true;
      return;
    }
    setStatus("");
    order = parsed.order;
    renderGrid();
  });

  for (const button of container.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    button.addEventListener("click", () => {
      if (pageCount === 0) return;
      const preset = button.dataset.preset;
      if (preset === "reverse") setOrder(reverseOrder(pageCount));
      else if (preset === "interleave") setOrder(interleaveHalvesOrder(pageCount, false));
      else if (preset === "interleave-reversed") setOrder(interleaveHalvesOrder(pageCount, true));
      else if (preset === "original") setOrder(identityOrder(pageCount));
    });
  }

  saveBtn?.addEventListener("click", () => void save());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  resetFile();
}
