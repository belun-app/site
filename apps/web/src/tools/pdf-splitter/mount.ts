import {
  type SplitMode,
  type SplitOutputFile,
  readPdfInfo,
  splitPdf,
  zipPdfFiles,
} from "@belun/tool-engines/pdf/pdf-splitter";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";
import { plural } from "../../lib/plural";

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const rangesInput = container.querySelector<HTMLInputElement>("[data-ranges-input]");
  const everyInput = container.querySelector<HTMLInputElement>("[data-every-input]");
  const extractField = container.querySelector<HTMLElement>("[data-extract-field]");
  const everyField = container.querySelector<HTMLElement>("[data-every-field]");
  const splitBtn = container.querySelector<HTMLButtonElement>("[data-btn-split]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    splitting: dropZone?.dataset.splittingText ?? "Splitting…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    files: dropZone?.dataset.filesText ?? "file|files",
    file: dropZone?.dataset.fileText ?? "file",
    done: dropZone?.dataset.doneText ?? "Done",
    downloadPdf: dropZone?.dataset.downloadPdfText ?? "Download PDF",
    downloadZip: dropZone?.dataset.downloadZipText ?? "Download .zip",
    needFile: dropZone?.dataset.needFileText ?? "Add a PDF first.",
  };

  let fileName = "";
  let fileData: Uint8Array | null = null;
  let pageCount = 0;
  let busy = false;
  let downloadUrl: string | null = null;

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

  function currentMode(): SplitMode {
    const checked = container.querySelector<HTMLInputElement>("[data-mode]:checked");
    return (checked?.value as SplitMode) ?? "extract";
  }

  function syncFields() {
    const mode = currentMode();
    extractField?.classList.toggle("hidden", mode !== "extract");
    everyField?.classList.toggle("hidden", mode !== "every");
  }

  function resetFile() {
    fileName = "";
    fileData = null;
    pageCount = 0;
    if (fileInfoEl) fileInfoEl.textContent = "";
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (splitBtn) splitBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (splitBtn) splitBtn.disabled = true;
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
      if (rangesInput && !rangesInput.value.trim()) {
        rangesInput.placeholder = pageCount > 1 ? `1-${pageCount}` : "1";
      }
      controls?.classList.remove("hidden");
      if (splitBtn) splitBtn.disabled = false;
      if (clearBtn) clearBtn.disabled = false;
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

    const mode = currentMode();
    busy = true;
    clearResult();
    setStatus(t.splitting);
    if (splitBtn) splitBtn.disabled = true;

    // Yield a frame so the "Splitting…" label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await splitPdf(
      fileData,
      {
        mode,
        ranges: rangesInput?.value ?? "",
        everyN: everyInput ? Number.parseInt(everyInput.value, 10) : undefined,
        baseName: fileName,
      },
      inflate,
    );

    busy = false;
    if (splitBtn) splitBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? "Split failed.", "error");
      return;
    }

    showResult(result.files, result.totalPages);
    setStatus("");
  }

  function showResult(files: SplitOutputFile[], totalPages: number) {
    if (!downloadEl || !resultTextEl) return;

    if (files.length === 1) {
      const f = files[0];
      const blob = new Blob([f.bytes as unknown as BlobPart], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);
      downloadEl.href = downloadUrl;
      downloadEl.download = f.name;
      downloadEl.textContent = t.downloadPdf;
      const pageLabel = totalPages === 1 ? t.page : t.pages;
      resultTextEl.textContent = `${t.done}: ${totalPages} ${pageLabel} · ${formatBytes(f.sizeBytes)}`;
    } else {
      const zip = zipPdfFiles(files, "split.zip");
      const blob = new Blob([zip as unknown as BlobPart], { type: "application/zip" });
      downloadUrl = URL.createObjectURL(blob);
      downloadEl.href = downloadUrl;
      downloadEl.download = "split.zip";
      downloadEl.textContent = t.downloadZip;
      const fileLabel = plural(files.length, t.files);
      resultTextEl.textContent = `${t.done}: ${files.length} ${fileLabel} · ${formatBytes(zip.length)}`;
    }

    resultEl?.classList.remove("hidden");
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

  for (const radio of container.querySelectorAll<HTMLInputElement>("[data-mode]")) {
    radio.addEventListener("change", () => {
      syncFields();
      clearResult();
      setStatus("");
    });
  }

  rangesInput?.addEventListener("input", () => {
    clearResult();
    setStatus("");
  });
  everyInput?.addEventListener("input", () => {
    clearResult();
    setStatus("");
  });

  splitBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  syncFields();
  resetFile();
}
