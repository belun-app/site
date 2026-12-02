import {
  RESIZE_FORMATS,
  getResizeFilename,
  heightFromWidth,
  widthFromHeight,
} from "@belun/tool-engines/image/image-resizer";
import type { ResizeFormat } from "@belun/tool-engines/image/image-resizer";
import { formatBytes } from "../../lib/bytes";

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change-btn]");
  const origDimsEl = container.querySelector<HTMLElement>("[data-orig-dims]");
  const origSizeEl = container.querySelector<HTMLElement>("[data-orig-size]");
  const widthInput = container.querySelector<HTMLInputElement>("[data-width]");
  const heightInput = container.querySelector<HTMLInputElement>("[data-height]");
  const lockCheckbox = container.querySelector<HTMLInputElement>("[data-lock-aspect]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const resizeBtn = container.querySelector<HTMLButtonElement>("[data-resize-btn]");
  const outputArea = container.querySelector<HTMLElement>("[data-output-area]");
  const outputImg = container.querySelector<HTMLImageElement>("[data-output-img]");
  const outputSize = container.querySelector<HTMLElement>("[data-output-size]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  // Texts come from the page (EN defaults); {format} is JPEG, PNG or WebP.
  const d = container.dataset;
  const msg = {
    notImage: d.msgNotImage ?? "Please select an image file.",
    failed: d.msgFailed ?? "Resize failed. Please try a different image.",
    working: d.labelWorking ?? "Resizing…",
    download: d.labelDownload ?? "Download {format}",
  };
  const resizeLabel = resizeBtn?.textContent?.trim() || "Resize image";
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace) return;

  let currentFile: File | null = null;
  let origWidth = 0;
  let origHeight = 0;
  let currentFormat: ResizeFormat = "jpeg";
  let blobUrl: string | null = null;
  let resizing = false;

  function setFormat(fmt: ResizeFormat) {
    currentFormat = fmt;
    for (const btn of formatBtns) {
      const active = btn.dataset.format === fmt;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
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

  function loadFile(file: File) {
    if (!file.type.startsWith("image/")) {
      showError(msg.notImage);
      return;
    }
    currentFile = file;
    if (filenameEl) filenameEl.textContent = file.name;
    if (origSizeEl) origSizeEl.textContent = formatBytes(file.size);

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      origWidth = img.naturalWidth;
      origHeight = img.naturalHeight;
      URL.revokeObjectURL(url);
      if (origDimsEl) origDimsEl.textContent = `${origWidth} × ${origHeight} px`;
      if (widthInput) widthInput.value = String(origWidth);
      if (heightInput) heightInput.value = String(origHeight);
      dropzone.classList.add("hidden");
      workspace.classList.remove("hidden");
      outputArea?.classList.add("hidden");
      hideError();
    };
    img.src = url;
  }

  async function resize() {
    if (!currentFile || !widthInput || !heightInput || resizing) return;
    const w = Math.max(1, Number.parseInt(widthInput.value) || origWidth);
    const h = Math.max(1, Number.parseInt(heightInput.value) || origHeight);

    resizing = true;
    if (resizeBtn) {
      resizeBtn.disabled = true;
      resizeBtn.textContent = msg.working;
    }
    hideError();
    outputArea?.classList.add("hidden");

    try {
      const bitmap = await createImageBitmap(currentFile);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas context");
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();

      const fmt = RESIZE_FORMATS.find((f) => f.value === currentFormat) ?? RESIZE_FORMATS[0];
      const quality = fmt.value === "png" ? undefined : 0.92;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("toBlob returned null"))),
          fmt.mime,
          quality,
        );
      });

      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);

      // name the file after what was actually encoded (a browser without WebP encoding
      // falls back to PNG, and blob.type says so)
      const encoded = RESIZE_FORMATS.find((f) => f.mime === blob.type) ?? fmt;
      const filename = getResizeFilename(currentFile.name, w, h, encoded.value);
      if (outputImg) {
        outputImg.src = blobUrl;
      }
      if (outputSize) {
        outputSize.textContent = `${w} × ${h} px · ${formatBytes(blob.size)}`;
      }
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = filename;
        downloadLink.textContent = msg.download.replace("{format}", fmt.label);
      }
      outputArea?.classList.remove("hidden");
    } catch {
      showError(msg.failed);
    } finally {
      resizing = false;
      if (resizeBtn) {
        resizeBtn.disabled = false;
        resizeBtn.textContent = resizeLabel;
      }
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

  widthInput?.addEventListener("input", () => {
    if (lockCheckbox?.checked && origWidth && origHeight) {
      const w = Number.parseInt(widthInput.value);
      if (w > 0 && heightInput) {
        heightInput.value = String(heightFromWidth(w, origWidth, origHeight));
      }
    }
  });

  heightInput?.addEventListener("input", () => {
    if (lockCheckbox?.checked && origWidth && origHeight) {
      const h = Number.parseInt(heightInput.value);
      if (h > 0 && widthInput) {
        widthInput.value = String(widthFromHeight(h, origWidth, origHeight));
      }
    }
  });

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => setFormat(btn.dataset.format as ResizeFormat));
  }

  resizeBtn?.addEventListener("click", () => resize());

  setFormat("jpeg");
}
