import { readPdfInfo, rotatePdf } from "@belun/tool-engines/pdf/pdf-page-rotator";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const rangesInput = container.querySelector<HTMLInputElement>("[data-ranges-input]");
  const rotateBtn = container.querySelector<HTMLButtonElement>("[data-btn-rotate]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    rotating: dropZone?.dataset.rotatingText ?? "Rotating…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    done: dropZone?.dataset.doneText ?? "Rotated",
    download: dropZone?.dataset.downloadText ?? "Download PDF",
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

  function currentAngle(): number {
    const checked = container.querySelector<HTMLInputElement>("[data-angle]:checked");
    return checked ? Number.parseInt(checked.value, 10) : 90;
  }

  function downloadName(): string {
    const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
    return `${base}-rotated.pdf`;
  }

  function resetFile() {
    fileName = "";
    fileData = null;
    pageCount = 0;
    if (fileInfoEl) fileInfoEl.textContent = "";
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (rotateBtn) rotateBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (rotateBtn) rotateBtn.disabled = true;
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
      if (rotateBtn) rotateBtn.disabled = false;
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

    busy = true;
    clearResult();
    setStatus(t.rotating);
    if (rotateBtn) rotateBtn.disabled = true;

    // Yield a frame so the "Rotating…" label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await rotatePdf(
      fileData,
      { angle: currentAngle(), ranges: rangesInput?.value ?? "" },
      inflate,
    );

    busy = false;
    if (rotateBtn) rotateBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? "Rotation failed.", "error");
      return;
    }

    const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);
    if (downloadEl) {
      downloadEl.href = downloadUrl;
      downloadEl.download = downloadName();
    }
    if (resultTextEl) {
      const label = result.rotatedCount === 1 ? t.page : t.pages;
      resultTextEl.textContent = `${t.done}: ${result.rotatedCount} ${label} · ${formatBytes(result.sizeBytes)}`;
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

  for (const radio of container.querySelectorAll<HTMLInputElement>("[data-angle]")) {
    radio.addEventListener("change", () => {
      clearResult();
      setStatus("");
    });
  }

  rangesInput?.addEventListener("input", () => {
    clearResult();
    setStatus("");
  });

  rotateBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  resetFile();
}
