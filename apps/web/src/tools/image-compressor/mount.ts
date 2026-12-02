import {
  analyzeCompression,
  getCompressedFilename,
  resolveOutput,
} from "@belun/tool-engines/image/image-compressor";
import type { OutputChoice } from "@belun/tool-engines/image/image-compressor";
import { formatBytes } from "../../lib/bytes";
import { formatPercent } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const d = container.dataset;
  const msg = {
    smaller: d.msgSmaller ?? "{percent} smaller · saved {size}",
    same: d.msgSame ?? "Same size — try a lower quality or WebP",
    larger: d.msgLarger ?? "{percent} larger — lower the quality or pick another format",
    download: d.msgDownload ?? "Download {size}",
    notImage: d.msgNotImage ?? "Please select an image file.",
    readFailed: d.msgReadFailed ?? "Could not read this image. Try another file.",
    failed: d.msgFailed ?? "Compression failed. Please try another image.",
  };
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change-btn]");
  const outputBtns = container.querySelectorAll<HTMLButtonElement>("[data-output]");
  const qualityGroup = container.querySelector<HTMLElement>("[data-quality-group]");
  const qualityRange = container.querySelector<HTMLInputElement>("[data-quality]");
  const qualityLabel = container.querySelector<HTMLElement>("[data-quality-label]");
  const pngNote = container.querySelector<HTMLElement>("[data-png-note]");
  const originalImg = container.querySelector<HTMLImageElement>("[data-original-img]");
  const originalSize = container.querySelector<HTMLElement>("[data-original-size]");
  const compressedImg = container.querySelector<HTMLImageElement>("[data-compressed-img]");
  const compressedSize = container.querySelector<HTMLElement>("[data-compressed-size]");
  const savingsEl = container.querySelector<HTMLElement>("[data-savings]");
  const compressingEl = container.querySelector<HTMLElement>("[data-compressing]");
  const downloadArea = container.querySelector<HTMLElement>("[data-download-area]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace) return;

  let currentFile: File | null = null;
  let currentChoice: OutputChoice = "keep";
  let blobUrl: string | null = null;
  let compressing = false;
  let needsRecompress = false;
  let qualityTimer: ReturnType<typeof setTimeout> | null = null;

  function activeTarget() {
    return resolveOutput(currentFile?.type ?? "", currentChoice);
  }

  function setChoice(choice: OutputChoice) {
    currentChoice = choice;
    for (const btn of outputBtns) {
      const active = btn.dataset.output === choice;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
    const target = activeTarget();
    qualityGroup?.classList.toggle("hidden", !target.lossy);
    pngNote?.classList.toggle("hidden", target.lossy);
    if (currentFile) compress();
  }

  function loadFile(file: File) {
    if (!file.type.startsWith("image/")) {
      showError(msg.notImage);
      return;
    }
    currentFile = file;
    if (originalImg) originalImg.src = URL.createObjectURL(file);
    if (originalSize) originalSize.textContent = formatBytes(file.size);
    if (filenameEl) filenameEl.textContent = file.name;
    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
    hideError();
    // Re-apply the current choice so the quality group / PNG hint reflect the new file type.
    setChoice(currentChoice);
  }

  function showError(msg: string) {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
  }

  function hideError() {
    errorEl?.classList.add("hidden");
  }

  async function compress() {
    if (!currentFile) return;
    if (compressing) {
      needsRecompress = true;
      return;
    }
    compressing = true;
    needsRecompress = false;

    compressingEl?.classList.remove("hidden");
    compressedImg?.classList.add("opacity-30");
    downloadArea?.classList.add("hidden");
    hideError();

    try {
      const bitmap = await createImageBitmap(currentFile);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        bitmap.close();
        showError(msg.readFailed);
        return;
      }
      // White matte for JPEG so transparent PNGs don't turn black.
      const target = activeTarget();
      if (target.mime === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();

      const quality = target.lossy ? Number(qualityRange?.value ?? 75) / 100 : undefined;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("toBlob returned null"))),
          target.mime,
          quality,
        );
      });

      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);

      const stats = analyzeCompression(currentFile.size, blob.size);
      const filename = getCompressedFilename(currentFile.name, target.ext);

      if (compressedImg) {
        compressedImg.src = blobUrl;
        compressedImg.classList.remove("opacity-30");
      }
      if (compressedSize) compressedSize.textContent = formatBytes(blob.size);
      if (savingsEl) {
        if (stats.smaller) {
          savingsEl.textContent = msg.smaller
            .replace("{percent}", formatPercent(stats.savedPercent))
            .replace("{size}", formatBytes(stats.savedBytes));
          savingsEl.className = "text-sm font-semibold text-emerald-600 dark:text-emerald-400";
        } else if (stats.savedBytes === 0) {
          savingsEl.textContent = msg.same;
          savingsEl.className = "text-sm font-medium text-zinc-500";
        } else {
          savingsEl.textContent = msg.larger.replace(
            "{percent}",
            formatPercent(Math.abs(stats.savedPercent)),
          );
          savingsEl.className = "text-sm font-medium text-amber-600 dark:text-amber-400";
        }
      }
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = filename;
        downloadLink.textContent = msg.download.replace("{size}", formatBytes(blob.size));
      }
      downloadArea?.classList.remove("hidden");
    } catch {
      showError(msg.failed);
    } finally {
      compressing = false;
      compressingEl?.classList.add("hidden");
      if (needsRecompress) compress();
    }
  }

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadFile(file);
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    const file = e.dataTransfer?.files[0];
    if (file) loadFile(file);
  });

  changeBtn?.addEventListener("click", () => fileInput.click());

  for (const btn of outputBtns) {
    btn.addEventListener("click", () => setChoice(btn.dataset.output as OutputChoice));
  }

  qualityRange?.addEventListener("input", () => {
    if (qualityLabel) qualityLabel.textContent = `${qualityRange.value}%`;
    if (currentFile) {
      if (qualityTimer) clearTimeout(qualityTimer);
      qualityTimer = setTimeout(() => compress(), 400);
    }
  });

  setChoice("keep");
}
