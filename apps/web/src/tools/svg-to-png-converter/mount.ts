import {
  getPngFilename,
  looksLikeSvg,
  parseSvgMeta,
  prepareSvgForRender,
  resolveIntrinsicSize,
  scaledSize,
  sizeFromWidth,
} from "@belun/tool-engines/convert/svg-to-png-converter";
import type { PixelSize } from "@belun/tool-engines/convert/svg-to-png-converter";
import { formatBytes } from "../../lib/bytes";
import { formatInt } from "../../lib/num";

const MAX_DIMENSION = 8000;

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const pasteInput = container.querySelector<HTMLTextAreaElement>("[data-paste]");
  const inputSection = container.querySelector<HTMLElement>("[data-input-section]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-reset]");
  const previewImg = container.querySelector<HTMLImageElement>("[data-preview]");
  const renderingEl = container.querySelector<HTMLElement>("[data-rendering]");
  const scaleBtns = container.querySelectorAll<HTMLButtonElement>("[data-scale]");
  const widthInput = container.querySelector<HTMLInputElement>("[data-custom-width]");
  const bgBtns = container.querySelectorAll<HTMLButtonElement>("[data-bg]");
  const sourceSizeEl = container.querySelector<HTMLElement>("[data-source-size]");
  const outputSizeEl = container.querySelector<HTMLElement>("[data-output-size]");
  const downloadArea = container.querySelector<HTMLElement>("[data-download-area]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !inputSection || !workspace) return;

  let currentSvg: string | null = null;
  let currentName = "image.svg";
  let baseSize: PixelSize = { width: 300, height: 150 };
  let mode: "scale" | "width" = "scale";
  let scale = 1;
  let background: "transparent" | "white" = "transparent";
  let pngUrl: string | null = null;
  let rendering = false;
  let needsRerender = false;
  let widthTimer: ReturnType<typeof setTimeout> | null = null;

  function showError(msg: string) {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
  }

  function hideError() {
    errorEl?.classList.add("hidden");
  }

  function targetSize(): PixelSize {
    const custom = Number(widthInput?.value);
    const size =
      mode === "width" && Number.isFinite(custom) && custom > 0
        ? sizeFromWidth(baseSize, custom)
        : scaledSize(baseSize, scale);
    return {
      width: Math.min(MAX_DIMENSION, size.width),
      height: Math.min(MAX_DIMENSION, size.height),
    };
  }

  function setScaleActive() {
    for (const btn of scaleBtns) {
      const active = mode === "scale" && Number(btn.dataset.scale) === scale;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
  }

  function setBgActive() {
    for (const btn of bgBtns) {
      const active = btn.dataset.bg === background;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
  }

  async function render() {
    if (!currentSvg) return;
    if (rendering) {
      needsRerender = true;
      return;
    }
    rendering = true;
    needsRerender = false;
    renderingEl?.classList.remove("hidden");
    hideError();

    const target = targetSize();
    if (outputSizeEl) outputSizeEl.textContent = `PNG: ${target.width} × ${target.height} px`;

    try {
      const prepared = prepareSvgForRender(currentSvg, target.width, target.height);
      const svgBlob = new Blob([prepared], { type: "image/svg+xml;charset=utf-8" });
      const svgUrl = URL.createObjectURL(svgBlob);

      const img = new Image();
      const loaded = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("decode failed"));
      });
      img.src = svgUrl;
      await loaded;

      const canvas = document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      if (background === "white") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, target.width, target.height);
      }
      ctx.drawImage(img, 0, 0, target.width, target.height);
      URL.revokeObjectURL(svgUrl);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob null"))), "image/png");
      });

      if (pngUrl) URL.revokeObjectURL(pngUrl);
      pngUrl = URL.createObjectURL(blob);

      if (previewImg) previewImg.src = pngUrl;
      if (outputSizeEl) {
        outputSizeEl.textContent = `PNG: ${formatInt(target.width)} × ${formatInt(target.height)} px · ${formatBytes(blob.size, { decimals: 2 })}`;
      }
      if (downloadLink) {
        downloadLink.href = pngUrl;
        downloadLink.download = getPngFilename(currentName);
      }
      downloadArea?.classList.remove("hidden");
    } catch {
      showError("Could not render this SVG. Check that the markup is valid and self-contained.");
    } finally {
      rendering = false;
      renderingEl?.classList.add("hidden");
      if (needsRerender) render();
    }
  }

  function loadSvg(text: string, name: string) {
    if (!looksLikeSvg(text)) {
      showError("That does not look like SVG markup. Paste a complete <svg>…</svg> snippet.");
      return;
    }
    currentSvg = text;
    currentName = name;
    baseSize = resolveIntrinsicSize(parseSvgMeta(text));
    if (sourceSizeEl) {
      sourceSizeEl.textContent = `Source: ${Math.round(baseSize.width)} × ${Math.round(baseSize.height)} px`;
    }
    if (filenameEl) filenameEl.textContent = name;
    mode = "scale";
    scale = 1;
    if (widthInput) widthInput.value = "";
    setScaleActive();
    hideError();
    inputSection.classList.add("hidden");
    workspace.classList.remove("hidden");
    render();
  }

  function loadFile(file: File) {
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    if (!isSvg) {
      showError("Please choose an SVG file.");
      return;
    }
    file.text().then((text) => loadSvg(text, file.name));
  }

  function reset() {
    currentSvg = null;
    if (pngUrl) {
      URL.revokeObjectURL(pngUrl);
      pngUrl = null;
    }
    if (pasteInput) pasteInput.value = "";
    fileInput.value = "";
    workspace.classList.add("hidden");
    downloadArea?.classList.add("hidden");
    inputSection.classList.remove("hidden");
    hideError();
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

  pasteInput?.addEventListener("input", () => {
    const text = pasteInput.value.trim();
    if (text && looksLikeSvg(text)) loadSvg(text, "pasted.svg");
  });

  resetBtn?.addEventListener("click", reset);

  for (const btn of scaleBtns) {
    btn.addEventListener("click", () => {
      mode = "scale";
      scale = Number(btn.dataset.scale) || 1;
      if (widthInput) widthInput.value = "";
      setScaleActive();
      render();
    });
  }

  widthInput?.addEventListener("input", () => {
    mode = "width";
    setScaleActive();
    if (widthTimer) clearTimeout(widthTimer);
    widthTimer = setTimeout(() => render(), 350);
  });

  for (const btn of bgBtns) {
    btn.addEventListener("click", () => {
      background = btn.dataset.bg === "white" ? "white" : "transparent";
      setBgActive();
      render();
    });
  }

  setScaleActive();
  setBgActive();
}
