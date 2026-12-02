import {
  type MemeCaptionPosition,
  fitWithin,
  layoutMemeCaption,
  memeFileName,
  memeFontString,
} from "@belun/tool-engines/image/meme-generator";
import { announce } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const sizeEl = container.querySelector<HTMLElement>("[data-image-size]");

  const topInput = container.querySelector<HTMLInputElement>("[data-top-text]");
  const bottomInput = container.querySelector<HTMLInputElement>("[data-bottom-text]");
  const fontSelect = container.querySelector<HTMLSelectElement>("[data-font]");
  const sizeRange = container.querySelector<HTMLInputElement>("[data-font-size]");
  const sizeValue = container.querySelector<HTMLElement>("[data-font-size-value]");
  const fillInput = container.querySelector<HTMLInputElement>("[data-fill-color]");
  const strokeInput = container.querySelector<HTMLInputElement>("[data-stroke-color]");
  const capsInput = container.querySelector<HTMLInputElement>("[data-uppercase]");

  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change]");

  if (!canvas || !fileInput) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const t = {
    notImage:
      lang === "ru"
        ? "Это не изображение. Выберите файл JPG, PNG, WebP или GIF."
        : "That is not an image. Choose a JPG, PNG, WebP, or GIF file.",
    decodeFailed:
      lang === "ru"
        ? "Не удалось открыть файл. Возможно, он повреждён."
        : "The file could not be opened. It may be damaged.",
    copied: lang === "ru" ? "Картинка скопирована" : "Image copied to clipboard",
    copyFailed:
      lang === "ru"
        ? "Браузер не разрешил копирование. Скачайте PNG."
        : "The browser blocked copying. Download the PNG instead.",
  };

  let image: HTMLImageElement | null = null;
  let sourceName = "image";

  function setError(message: string) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.classList.toggle("hidden", message === "");
  }

  function setStatus(message: string) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle("hidden", message === "");
  }

  function drawCaption(text: string, position: MemeCaptionPosition) {
    if (!image || !ctx) return;
    const family = fontSelect?.value || "Impact, sans-serif";
    const fontScale = Number(sizeRange?.value ?? 10) / 100;
    const uppercase = capsInput?.checked ?? true;

    const measure = (value: string, fontSizePx: number) => {
      ctx.font = memeFontString(fontSizePx, family);
      return ctx.measureText(value).width;
    };

    const layout = layoutMemeCaption(text, measure, {
      width: canvas.width,
      height: canvas.height,
      position,
      fontScale,
      uppercase,
    });
    if (layout.empty) return;

    ctx.font = memeFontString(layout.fontSizePx, family);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = layout.strokeWidthPx * 2;
    ctx.strokeStyle = strokeInput?.value || "#000000";
    ctx.fillStyle = fillInput?.value || "#ffffff";

    for (const line of layout.lines) {
      if (!line.text) continue;
      ctx.strokeText(line.text, layout.x, line.y);
      ctx.fillText(line.text, layout.x, line.y);
    }
  }

  function render() {
    if (!image || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    drawCaption(topInput?.value ?? "", "top");
    drawCaption(bottomInput?.value ?? "", "bottom");
  }

  function loadFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError(t.notImage);
      return;
    }
    setError("");
    setStatus("");
    sourceName = file.name || "image";

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const fitted = fitWithin(img.naturalWidth, img.naturalHeight);
      canvas.width = fitted.width;
      canvas.height = fitted.height;
      image = img;
      workspace?.classList.remove("hidden");
      dropzone?.classList.add("hidden");
      if (sizeEl) sizeEl.textContent = `${fitted.width} × ${fitted.height}`;
      render();
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setError(t.decodeFailed);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  dropzone?.addEventListener("click", () => fileInput.click());
  changeBtn?.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files?.[0]);
    fileInput.value = "";
  });

  for (const eventName of ["dragenter", "dragover"]) {
    dropzone?.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropzone.classList.add("ring-2");
    });
  }
  for (const eventName of ["dragleave", "drop"]) {
    dropzone?.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropzone.classList.remove("ring-2");
    });
  }
  dropzone?.addEventListener("drop", (e) => {
    loadFile((e as DragEvent).dataTransfer?.files?.[0]);
  });

  for (const el of [topInput, bottomInput]) {
    el?.addEventListener("input", render);
  }
  for (const el of [fontSelect, fillInput, strokeInput, capsInput]) {
    el?.addEventListener("change", render);
  }
  sizeRange?.addEventListener("input", () => {
    if (sizeValue) sizeValue.textContent = `${sizeRange.value}%`;
    render();
  });

  downloadBtn?.addEventListener("click", () => {
    if (!image) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = memeFileName(topInput?.value || bottomInput?.value || "", sourceName);
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
    }, "image/png");
  });

  copyBtn?.addEventListener("click", () => {
    if (!image) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setStatus(t.copied);
        announce(t.copied);
        setTimeout(() => setStatus(""), 1800);
      } catch {
        setStatus(t.copyFailed);
        announce(t.copyFailed);
      }
    }, "image/png");
  });

  if (sizeValue && sizeRange) sizeValue.textContent = `${sizeRange.value}%`;
}
