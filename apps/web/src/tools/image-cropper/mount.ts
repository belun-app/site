import {
  CROP_FORMATS,
  type CropFormat,
  type CropRect,
  clampCropRect,
  getCropFilename,
  getDefaultCrop,
  scaleCropRect,
} from "@belun/tool-engines/image/image-cropper";
import { formatBytes } from "../../lib/bytes";

type Corner = "nw" | "ne" | "sw" | "se";

const CORNER_DIRS: Record<Corner, { h: 1 | -1; v: 1 | -1 }> = {
  se: { h: 1, v: 1 },
  sw: { h: -1, v: 1 },
  ne: { h: 1, v: -1 },
  nw: { h: -1, v: -1 },
};

const MIN_SIZE = 20;

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change-btn]");
  const stage = container.querySelector<HTMLElement>("[data-stage]");
  const image = container.querySelector<HTMLImageElement>("[data-image]");
  const cropBox = container.querySelector<HTMLElement>("[data-crop-box]");
  const cropDimsEl = container.querySelector<HTMLElement>("[data-crop-dims]");
  const aspectBtns = container.querySelectorAll<HTMLButtonElement>("[data-aspect]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const cropBtn = container.querySelector<HTMLButtonElement>("[data-crop-btn]");
  const outputArea = container.querySelector<HTMLElement>("[data-output-area]");
  const outputImg = container.querySelector<HTMLImageElement>("[data-output-img]");
  const outputSize = container.querySelector<HTMLElement>("[data-output-size]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  // Texts come from the page (EN defaults); {format} is JPEG, PNG or WebP.
  const d = container.dataset;
  const msg = {
    notImage: d.msgNotImage ?? "Please select an image file.",
    failed: d.msgFailed ?? "Crop failed. Please try a different image.",
    working: d.labelWorking ?? "Cropping…",
    download: d.labelDownload ?? "Download {format}",
  };
  const cropLabel = cropBtn?.textContent?.trim() || "Crop image";
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace || !stage || !image || !cropBox) return;

  let currentFile: File | null = null;
  let currentFormat: CropFormat = "jpeg";
  let currentRatio: number | null = null;
  let blobUrl: string | null = null;
  // Crop rectangle in displayed (CSS) pixels relative to the rendered image.
  let crop: CropRect = { x: 0, y: 0, width: 0, height: 0 };

  function dispW() {
    return image?.clientWidth ?? 0;
  }
  function dispH() {
    return image?.clientHeight ?? 0;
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

  function naturalCrop(): CropRect {
    if (!image || dispW() === 0 || dispH() === 0) return { x: 0, y: 0, width: 0, height: 0 };
    return scaleCropRect(crop, image.naturalWidth / dispW(), image.naturalHeight / dispH());
  }

  function renderCrop() {
    if (!cropBox) return;
    cropBox.style.left = `${crop.x}px`;
    cropBox.style.top = `${crop.y}px`;
    cropBox.style.width = `${crop.width}px`;
    cropBox.style.height = `${crop.height}px`;
    if (cropDimsEl) {
      const n = naturalCrop();
      cropDimsEl.textContent = `${n.width} × ${n.height} px`;
    }
  }

  function resetCrop() {
    crop = getDefaultCrop(dispW(), dispH(), currentRatio);
    renderCrop();
  }

  function setAspect(ratio: number | null, btnEl: HTMLButtonElement) {
    currentRatio = ratio;
    for (const b of aspectBtns) {
      const active = b === btnEl;
      b.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
    resetCrop();
  }

  function setFormat(fmt: CropFormat) {
    currentFormat = fmt;
    for (const btn of formatBtns) {
      const active = btn.dataset.format === fmt;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
  }

  function loadFile(file: File) {
    if (!file.type.startsWith("image/")) {
      showError(msg.notImage);
      return;
    }
    currentFile = file;
    if (filenameEl) filenameEl.textContent = file.name;
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      dropzone.classList.add("hidden");
      workspace.classList.remove("hidden");
      outputArea?.classList.add("hidden");
      hideError();
      // Wait a frame so the image has a measured client size before placing the box.
      requestAnimationFrame(() => resetCrop());
    };
    image.src = url;
  }

  // --- Pointer-driven move/resize of the crop box ---
  let mode: "move" | Corner | null = null;
  let startPointerX = 0;
  let startPointerY = 0;
  let startRect: CropRect = { x: 0, y: 0, width: 0, height: 0 };

  function pointerToStage(e: PointerEvent): { x: number; y: number } {
    const rect = stage?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onMove(e: PointerEvent) {
    if (!mode) return;
    e.preventDefault();
    const w = dispW();
    const h = dispH();

    if (mode === "move") {
      const dx = e.clientX - startPointerX;
      const dy = e.clientY - startPointerY;
      crop = clampCropRect(
        {
          x: startRect.x + dx,
          y: startRect.y + dy,
          width: startRect.width,
          height: startRect.height,
        },
        w,
        h,
      );
      renderCrop();
      return;
    }

    const dir = CORNER_DIRS[mode];
    const anchorX = dir.h === 1 ? startRect.x : startRect.x + startRect.width;
    const anchorY = dir.v === 1 ? startRect.y : startRect.y + startRect.height;
    const p = pointerToStage(e);

    let nw = dir.h === 1 ? p.x - anchorX : anchorX - p.x;
    let nh = dir.v === 1 ? p.y - anchorY : anchorY - p.y;

    const maxW = dir.h === 1 ? w - anchorX : anchorX;
    const maxH = dir.v === 1 ? h - anchorY : anchorY;

    if (currentRatio) {
      nw = Math.min(nw, maxW, maxH * currentRatio);
      nw = Math.max(MIN_SIZE, nw);
      nh = nw / currentRatio;
    } else {
      nw = Math.max(MIN_SIZE, Math.min(nw, maxW));
      nh = Math.max(MIN_SIZE, Math.min(nh, maxH));
    }

    const nx = dir.h === 1 ? anchorX : anchorX - nw;
    const ny = dir.v === 1 ? anchorY : anchorY - nh;
    crop = clampCropRect({ x: nx, y: ny, width: nw, height: nh }, w, h);
    renderCrop();
  }

  function onUp() {
    mode = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  }

  function startDrag(e: PointerEvent, m: "move" | Corner) {
    e.preventDefault();
    e.stopPropagation();
    mode = m;
    startPointerX = e.clientX;
    startPointerY = e.clientY;
    startRect = { ...crop };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  cropBox.addEventListener("pointerdown", (e) => startDrag(e, "move"));
  for (const handle of cropBox.querySelectorAll<HTMLElement>("[data-handle]")) {
    handle.addEventListener("pointerdown", (e) =>
      startDrag(e as PointerEvent, handle.dataset.handle as Corner),
    );
  }

  async function doCrop() {
    if (!currentFile || !image) return;
    const n = naturalCrop();
    if (n.width < 1 || n.height < 1) return;

    if (cropBtn) {
      cropBtn.disabled = true;
      cropBtn.textContent = msg.working;
    }
    hideError();
    outputArea?.classList.add("hidden");

    try {
      const bitmap = await createImageBitmap(currentFile);
      const canvas = document.createElement("canvas");
      canvas.width = n.width;
      canvas.height = n.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas context");
      ctx.drawImage(bitmap, n.x, n.y, n.width, n.height, 0, 0, n.width, n.height);
      bitmap.close();

      const fmt = CROP_FORMATS.find((f) => f.value === currentFormat) ?? CROP_FORMATS[0];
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

      if (outputImg) outputImg.src = blobUrl;
      if (outputSize)
        outputSize.textContent = `${n.width} × ${n.height} px · ${formatBytes(blob.size)}`;
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = `${getCropFilename(currentFile.name, n.width, n.height)}.${fmt.ext}`;
        downloadLink.textContent = msg.download.replace("{format}", fmt.label);
      }
      outputArea?.classList.remove("hidden");
    } catch {
      showError(msg.failed);
    } finally {
      if (cropBtn) {
        cropBtn.disabled = false;
        cropBtn.textContent = cropLabel;
      }
    }
  }

  // --- Wire up file input + drag-and-drop ---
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

  for (const btn of aspectBtns) {
    btn.addEventListener("click", () => {
      const raw = btn.dataset.ratio;
      const ratio = !raw || raw === "free" ? null : Number.parseFloat(raw);
      setAspect(ratio, btn);
    });
  }
  for (const btn of formatBtns) {
    btn.addEventListener("click", () => setFormat(btn.dataset.format as CropFormat));
  }
  cropBtn?.addEventListener("click", () => doCrop());

  window.addEventListener("resize", () => {
    // The displayed image scale changes on resize, so re-center the crop box.
    if (currentFile) resetCrop();
  });

  setFormat("jpeg");
}
