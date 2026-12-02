import {
  type NumberFont,
  type NumberPosition,
  type NumberStyle,
  type PageNumberOptions,
  addPageNumbers,
  pageNumberLabel,
  parsePageRanges,
  readPdfInfo,
} from "@belun/tool-engines/pdf/add-page-numbers-to-pdf";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const presetSelect = container.querySelector<HTMLSelectElement>("[data-preset]");
  const formatInput = container.querySelector<HTMLInputElement>("[data-format]");
  const styleSelect = container.querySelector<HTMLSelectElement>("[data-style]");
  const positionSelect = container.querySelector<HTMLSelectElement>("[data-position]");
  const fontSelect = container.querySelector<HTMLSelectElement>("[data-font]");
  const sizeInput = container.querySelector<HTMLInputElement>("[data-size]");
  const marginInput = container.querySelector<HTMLInputElement>("[data-margin]");
  const startInput = container.querySelector<HTMLInputElement>("[data-start]");
  const rangesInput = container.querySelector<HTMLInputElement>("[data-ranges-input]");
  const previewEl = container.querySelector<HTMLElement>("[data-preview]");
  const runBtn = container.querySelector<HTMLButtonElement>("[data-btn-run]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    numbering: dropZone?.dataset.numberingText ?? "Adding numbers…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    done: dropZone?.dataset.doneText ?? "Numbered",
    needFile: dropZone?.dataset.needFileText ?? "Add a PDF first.",
    preview: dropZone?.dataset.previewText ?? "First page will read",
    failed: dropZone?.dataset.failedText ?? "Numbering failed.",
  };

  let fileName = "";
  let fileData: Uint8Array | null = null;
  let pageCount = 0;
  let busy = false;
  let downloadUrl: string | null = null;

  function setStatus(message: string, tone: "info" | "error" | "warn" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    if (!message) {
      statusEl.className = "";
      return;
    }
    const colour =
      tone === "error"
        ? "text-red-600 dark:text-red-400"
        : tone === "warn"
          ? "text-amber-600 dark:text-amber-400"
          : "text-zinc-500 dark:text-zinc-400";
    statusEl.className = `text-sm ${colour}`;
  }

  function clearResult() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    resultEl?.classList.add("hidden");
  }

  function numberOr(input: HTMLInputElement | null, fallback: number): number {
    const raw = Number.parseFloat(input?.value ?? "");
    return Number.isFinite(raw) ? raw : fallback;
  }

  function currentOptions(): PageNumberOptions {
    return {
      format: formatInput?.value ?? "{n}",
      style: (styleSelect?.value as NumberStyle) || "arabic",
      position: (positionSelect?.value as NumberPosition) || "bottom-center",
      font: (fontSelect?.value as NumberFont) || "helvetica",
      fontSize: numberOr(sizeInput, 11),
      margin: numberOr(marginInput, 36),
      startNumber: numberOr(startInput, 1),
      ranges: rangesInput?.value ?? "",
    };
  }

  /** How many pages the current range would stamp, so {total} in the preview is honest. */
  function selectedSpan(): number {
    if (pageCount === 0) return 10;
    const spec = (rangesInput?.value ?? "").trim();
    if (!spec) return pageCount;
    const parsed = parsePageRanges(spec, pageCount);
    if (!parsed.ok || parsed.pages.length === 0) return pageCount;
    return parsed.pages[parsed.pages.length - 1] - parsed.pages[0] + 1;
  }

  function refreshPreview() {
    if (!previewEl) return;
    const label = pageNumberLabel(currentOptions(), 0, selectedSpan());
    previewEl.textContent = label ? `${t.preview}: ${label}` : "";
  }

  function syncPreset() {
    if (!presetSelect || !formatInput) return;
    const match = [...presetSelect.options].some((option) => option.value === formatInput.value);
    presetSelect.value = match ? formatInput.value : "";
  }

  function downloadName(): string {
    const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
    return `${base}-numbered.pdf`;
  }

  function resetFile() {
    fileName = "";
    fileData = null;
    pageCount = 0;
    if (fileInfoEl) fileInfoEl.textContent = "";
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (runBtn) runBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (runBtn) runBtn.disabled = true;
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

      const label = pageCount === 1 ? t.page : t.pages;
      if (fileInfoEl) {
        fileInfoEl.textContent = `${file.name} · ${pageCount} ${label} · ${formatBytes(data.length)}`;
      }
      if (rangesInput) rangesInput.placeholder = pageCount > 1 ? `1-${pageCount}` : "1";
      controls?.classList.remove("hidden");
      if (runBtn) runBtn.disabled = false;
      if (clearBtn) clearBtn.disabled = false;
      setStatus("");
      refreshPreview();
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

    busy = true;
    clearResult();
    setStatus(t.numbering);
    if (runBtn) runBtn.disabled = true;

    // Yield a frame so the progress label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await addPageNumbers(fileData, currentOptions(), inflate);

    busy = false;
    if (runBtn) runBtn.disabled = false;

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
      const label = result.numberedCount === 1 ? t.page : t.pages;
      const range =
        result.firstLabel === result.lastLabel
          ? result.firstLabel
          : `${result.firstLabel} … ${result.lastLabel}`;
      resultTextEl.textContent = `${t.done}: ${result.numberedCount} ${label} · ${range} · ${formatBytes(result.sizeBytes)}`;
    }
    resultEl?.classList.remove("hidden");
    setStatus(result.warning ?? "", result.warning ? "warn" : "info");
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

  presetSelect?.addEventListener("change", () => {
    if (formatInput && presetSelect.value) formatInput.value = presetSelect.value;
    clearResult();
    setStatus("");
    refreshPreview();
  });

  const live = [formatInput, styleSelect, positionSelect, fontSelect, sizeInput, marginInput];
  for (const field of [...live, startInput, rangesInput]) {
    field?.addEventListener("input", () => {
      if (field === formatInput) syncPreset();
      clearResult();
      setStatus("");
      refreshPreview();
    });
    field?.addEventListener("change", refreshPreview);
  }

  runBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  resetFile();
  syncPreset();
  refreshPreview();
}
