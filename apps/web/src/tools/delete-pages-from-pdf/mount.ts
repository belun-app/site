import {
  type PagePreset,
  deletePdfPages,
  formatPageList,
  parsePageRanges,
  planDeletion,
  presetPages,
  readPdfInfo,
} from "@belun/tool-engines/pdf/delete-pages-from-pdf";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";

const CHIP_BASE =
  "rounded-lg border px-0 py-2 text-xs font-medium tabular-nums transition-colors cursor-pointer";
const CHIP_KEEP =
  "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500";
const CHIP_DROP =
  "border-red-500 dark:border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 line-through";

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const pagesInput = container.querySelector<HTMLInputElement>("[data-pages-input]");
  const gridEl = container.querySelector<HTMLElement>("[data-page-grid]");
  const previewEl = container.querySelector<HTMLElement>("[data-preview]");
  const deleteBtn = container.querySelector<HTMLButtonElement>("[data-btn-delete]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    working: dropZone?.dataset.workingText ?? "Removing pages…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    needFile: dropZone?.dataset.needFileText ?? "Add a PDF first.",
    needPages: dropZone?.dataset.needPagesText ?? "Pick at least one page to remove.",
    failed: dropZone?.dataset.failedText ?? "Could not rewrite this PDF.",
    preview: dropZone?.dataset.previewText ?? "{kept} of {total} pages left · {deleted} removed",
    done: dropZone?.dataset.doneText ?? "Done",
    downloadPdf: dropZone?.dataset.downloadPdfText ?? "Download PDF",
    pageTitle: dropZone?.dataset.pageTitleText ?? "Page",
  };

  let fileName = "";
  let fileData: Uint8Array | null = null;
  let pageCount = 0;
  let busy = false;
  let downloadUrl: string | null = null;
  const selected = new Set<number>();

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

  function buildGrid() {
    if (!gridEl) return;
    gridEl.replaceChildren();
    for (let p = 1; p <= pageCount; p++) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.page = String(p);
      chip.textContent = String(p);
      chip.title = `${t.pageTitle} ${p}`;
      chip.setAttribute("aria-pressed", "false");
      chip.className = `${CHIP_BASE} ${CHIP_KEEP}`;
      gridEl.appendChild(chip);
    }
  }

  function paintChips() {
    if (!gridEl) return;
    for (const chip of gridEl.querySelectorAll<HTMLButtonElement>("[data-page]")) {
      const page = Number.parseInt(chip.dataset.page ?? "", 10);
      const dropped = selected.has(page);
      chip.className = `${CHIP_BASE} ${dropped ? CHIP_DROP : CHIP_KEEP}`;
      chip.setAttribute("aria-pressed", dropped ? "true" : "false");
    }
  }

  /** Refreshes the "9 of 12 pages left" line and enables the button only for a valid plan. */
  function refreshPreview() {
    const spec = pagesInput?.value ?? "";
    const hasSpec = spec.trim().length > 0;

    if (!hasSpec) {
      if (previewEl) previewEl.textContent = "";
      if (deleteBtn) deleteBtn.disabled = true;
      setStatus("");
      return;
    }

    const plan = planDeletion(spec, pageCount);
    if (!plan.ok) {
      if (previewEl) previewEl.textContent = "";
      if (deleteBtn) deleteBtn.disabled = true;
      setStatus(plan.error ?? t.needPages, "error");
      return;
    }

    setStatus("");
    if (previewEl) {
      previewEl.textContent = t.preview
        .replace("{kept}", String(plan.kept.length))
        .replace("{total}", String(pageCount))
        .replace("{deleted}", String(plan.deleted.length));
    }
    if (deleteBtn) deleteBtn.disabled = false;
  }

  /** Text box is the source of truth: re-read it into the chip selection. */
  function syncFromInput() {
    selected.clear();
    const spec = pagesInput?.value ?? "";
    if (spec.trim()) {
      const parsed = parsePageRanges(spec, pageCount);
      if (parsed.ok) for (const p of parsed.pages) selected.add(p);
    }
    paintChips();
    refreshPreview();
  }

  /** Chips changed: write the compacted range back into the box. */
  function syncToInput() {
    if (pagesInput) pagesInput.value = formatPageList([...selected]);
    paintChips();
    refreshPreview();
  }

  function applyPreset(preset: PagePreset) {
    selected.clear();
    for (const p of presetPages(preset, pageCount)) selected.add(p);
    clearResult();
    syncToInput();
  }

  function resetFile() {
    fileName = "";
    fileData = null;
    pageCount = 0;
    selected.clear();
    if (fileInfoEl) fileInfoEl.textContent = "";
    if (pagesInput) pagesInput.value = "";
    if (previewEl) previewEl.textContent = "";
    gridEl?.replaceChildren();
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (deleteBtn) deleteBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (deleteBtn) deleteBtn.disabled = true;
    setStatus(t.reading);

    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const info = await readPdfInfo(data, inflate);
      if (!info.ok) {
        resetFile();
        setStatus(info.error ?? t.notPdf, "error");
        return;
      }

      fileName = file.name;
      fileData = data;
      pageCount = info.pageCount;
      selected.clear();

      const label = pageCount === 1 ? t.page : t.pages;
      if (fileInfoEl) {
        fileInfoEl.textContent = `${file.name} · ${pageCount} ${label} · ${formatBytes(data.length)}`;
      }
      if (pagesInput) {
        pagesInput.value = "";
        pagesInput.placeholder = pageCount > 2 ? `2, ${pageCount}` : "1";
      }
      buildGrid();
      controls?.classList.remove("hidden");
      if (clearBtn) clearBtn.disabled = false;
      refreshPreview();
      setStatus("");
    } catch {
      resetFile();
      setStatus(t.notPdf, "error");
    } finally {
      busy = false;
    }
  }

  async function run() {
    if (busy) return;
    if (!fileData) {
      setStatus(t.needFile, "error");
      return;
    }
    if (!(pagesInput?.value ?? "").trim()) {
      setStatus(t.needPages, "error");
      return;
    }

    busy = true;
    clearResult();
    setStatus(t.working);
    if (deleteBtn) deleteBtn.disabled = true;

    // Yield a frame so the "Removing pages…" label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await deletePdfPages(
      fileData,
      { pages: pagesInput?.value ?? "", baseName: fileName },
      inflate,
    );

    busy = false;
    if (deleteBtn) deleteBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? t.failed, "error");
      return;
    }

    if (downloadEl && resultTextEl) {
      const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);
      downloadEl.href = downloadUrl;
      downloadEl.download = result.name;
      downloadEl.textContent = t.downloadPdf;
      const label = result.keptCount === 1 ? t.page : t.pages;
      resultTextEl.textContent = `${t.done}: ${result.keptCount} ${label} · ${formatBytes(result.sizeBytes)}`;
      resultEl?.classList.remove("hidden");
    }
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

  gridEl?.addEventListener("click", (event) => {
    const chip = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-page]");
    if (!chip) return;
    const page = Number.parseInt(chip.dataset.page ?? "", 10);
    if (!Number.isFinite(page)) return;
    if (selected.has(page)) selected.delete(page);
    else selected.add(page);
    clearResult();
    syncToInput();
  });

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    btn.addEventListener("click", () => {
      applyPreset((btn.dataset.preset as PagePreset) ?? "none");
    });
  }

  pagesInput?.addEventListener("input", () => {
    clearResult();
    syncFromInput();
  });

  deleteBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  resetFile();
}
