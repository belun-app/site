import {
  type CompressResult,
  type ImageRecoder,
  compressPdf,
  readCompressInfo,
} from "@belun/tool-engines/pdf/compress-pdf";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";
import { formatPercent } from "../../lib/num";

/** Decodes a JPEG, optionally downsamples, and re-encodes it as an RGB JPEG via canvas. */
const recode: ImageRecoder = async (jpeg, opts) => {
  try {
    const blob = new Blob([jpeg as unknown as BlobPart], { type: "image/jpeg" });
    const bitmap = await createImageBitmap(blob);
    let w = bitmap.width;
    let h = bitmap.height;
    const longest = Math.max(w, h);
    if (opts.maxDimension > 0 && longest > opts.maxDimension) {
      const scale = opts.maxDimension / longest;
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();

    const outBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/jpeg", opts.quality);
    });
    if (!outBlob) return null;
    const data = new Uint8Array(await outBlob.arrayBuffer());
    return { data, width: w, height: h };
  } catch {
    return null;
  }
};

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");
  const qualityRange = container.querySelector<HTMLInputElement>("[data-quality]");
  const qualityLabel = container.querySelector<HTMLElement>("[data-quality-label]");
  const maxDimSelect = container.querySelector<HTMLSelectElement>("[data-max-dim]");
  const hintEl = container.querySelector<HTMLElement>("[data-hint]");
  const compressBtn = container.querySelector<HTMLButtonElement>("[data-btn-compress]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t = {
    reading: dropZone?.dataset.readingText ?? "Reading…",
    compressing: dropZone?.dataset.compressingText ?? "Compressing…",
    notPdf: dropZone?.dataset.notPdfText ?? "Please choose a PDF file.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    images: dropZone?.dataset.imagesText ?? "images",
    image: dropZone?.dataset.imageText ?? "image",
    noImages:
      dropZone?.dataset.noImagesText ??
      "No re-compressible photos found — the file will be cleaned up and rewritten.",
    done: dropZone?.dataset.doneText ?? "Done",
    download: dropZone?.dataset.downloadText ?? "Download PDF",
    needFile: dropZone?.dataset.needFileText ?? "Add a PDF first.",
    smaller: dropZone?.dataset.smallerText ?? "smaller",
    saved: dropZone?.dataset.savedText ?? "saved",
    optimized:
      dropZone?.dataset.optimizedText ?? "Already well optimized — couldn't shrink it further.",
  };

  let fileName = "";
  let fileData: Uint8Array | null = null;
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

  function syncQualityLabel() {
    if (qualityLabel && qualityRange) qualityLabel.textContent = `${qualityRange.value}%`;
  }

  function resetFile() {
    fileName = "";
    fileData = null;
    if (fileInfoEl) fileInfoEl.textContent = "";
    if (hintEl) hintEl.textContent = "";
    controls?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (compressBtn) compressBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
  }

  function compressedName(): string {
    const base = fileName.replace(/\.pdf$/i, "");
    return `${base || "document"}-compressed.pdf`;
  }

  async function loadFile(file: File) {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (compressBtn) compressBtn.disabled = true;
    setStatus(t.reading);

    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const info = await readCompressInfo(data, inflate);
      if (!info.ok) {
        resetFile();
        setStatus(info.error ?? t.notPdf, "error");
        return;
      }
      fileName = file.name;
      fileData = data;

      const pageLabel = info.pageCount === 1 ? t.page : t.pages;
      if (fileInfoEl) {
        fileInfoEl.textContent = `${file.name} · ${info.pageCount} ${pageLabel} · ${formatBytes(data.length)}`;
      }
      if (hintEl) {
        if (info.imageCount > 0) {
          const imgLabel = info.imageCount === 1 ? t.image : t.images;
          hintEl.textContent = `${info.imageCount} ${imgLabel}`;
          hintEl.className = "text-sm text-zinc-500 dark:text-zinc-400";
        } else {
          hintEl.textContent = t.noImages;
          hintEl.className = "text-sm text-amber-600 dark:text-amber-400";
        }
      }
      controls?.classList.remove("hidden");
      if (compressBtn) compressBtn.disabled = false;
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
    setStatus(t.compressing);
    if (compressBtn) compressBtn.disabled = true;

    // Yield a frame so the "Compressing…" label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const quality = qualityRange ? Number.parseInt(qualityRange.value, 10) / 100 : 0.7;
    const maxDimension = maxDimSelect ? Number.parseInt(maxDimSelect.value, 10) : 0;

    let result: CompressResult;
    try {
      result = await compressPdf(fileData, { quality, maxDimension }, inflate, recode);
    } catch {
      busy = false;
      if (compressBtn) compressBtn.disabled = false;
      setStatus(t.notPdf, "error");
      return;
    }

    busy = false;
    if (compressBtn) compressBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? "Compression failed.", "error");
      return;
    }

    showResult(result);
    setStatus("");
  }

  function showResult(result: CompressResult) {
    if (!downloadEl || !resultTextEl) return;

    const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);
    downloadEl.href = downloadUrl;
    downloadEl.download = compressedName();
    downloadEl.textContent = t.download;

    if (result.savedBytes > 0) {
      resultTextEl.textContent = `${t.done}: ${formatBytes(result.compressedSize)} · ${formatPercent(result.savedPercent)} ${t.smaller} · ${t.saved} ${formatBytes(result.savedBytes)}`;
      resultTextEl.className = "text-sm font-medium text-emerald-600 dark:text-emerald-400";
    } else {
      resultTextEl.textContent = t.optimized;
      resultTextEl.className = "text-sm font-medium text-zinc-500 dark:text-zinc-400";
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

  qualityRange?.addEventListener("input", () => {
    syncQualityLabel();
    clearResult();
    setStatus("");
  });
  maxDimSelect?.addEventListener("change", () => {
    clearResult();
    setStatus("");
  });

  compressBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", () => {
    resetFile();
  });

  syncQualityLabel();
  resetFile();
}
