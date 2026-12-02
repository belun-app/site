import {
  REFERENCE_FONT_PX,
  type WatermarkAnchor,
  type WatermarkFormatChoice,
  type ZipEntry,
  buildZip,
  fitCanvas,
  normalizeWatermarkText,
  planWatermark,
  resolveWatermarkOutput,
  watermarkFileName,
  watermarkFontString,
} from "@belun/tool-engines/image/image-watermark-tool";
import { formatBytes } from "../../lib/bytes";

interface Item {
  name: string;
  type: string;
  image: HTMLImageElement;
  /** Object URL for both the preview thumbnail and the decoded image — revoked on remove. */
  url: string;
  width: number;
  height: number;
  scaled: boolean;
}

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const thumbs = container.querySelector<HTMLElement>("[data-thumbs]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const infoEl = container.querySelector<HTMLElement>("[data-image-info]");
  const sizeOutEl = container.querySelector<HTMLElement>("[data-output-size]");

  const modeBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-mode]")];
  const textPanel = container.querySelector<HTMLElement>("[data-text-panel]");
  const logoPanel = container.querySelector<HTMLElement>("[data-logo-panel]");

  const textInput = container.querySelector<HTMLInputElement>("[data-text]");
  const fontSelect = container.querySelector<HTMLSelectElement>("[data-font]");
  const colorInput = container.querySelector<HTMLInputElement>("[data-color]");
  const shadowInput = container.querySelector<HTMLInputElement>("[data-shadow]");

  const logoInput = container.querySelector<HTMLInputElement>("[data-logo-input]");
  const logoPick = container.querySelector<HTMLButtonElement>("[data-logo-pick]");
  const logoName = container.querySelector<HTMLElement>("[data-logo-name]");

  const sizeRange = container.querySelector<HTMLInputElement>("[data-size]");
  const opacityRange = container.querySelector<HTMLInputElement>("[data-opacity]");
  const rotationRange = container.querySelector<HTMLInputElement>("[data-rotation]");
  const marginRange = container.querySelector<HTMLInputElement>("[data-margin]");
  const tileGapRange = container.querySelector<HTMLInputElement>("[data-tile-gap]");
  const tileGapGroup = container.querySelector<HTMLElement>("[data-tile-gap-group]");
  const marginGroup = container.querySelector<HTMLElement>("[data-margin-group]");

  const anchorBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-anchor]")];
  const formatSelect = container.querySelector<HTMLSelectElement>("[data-format]");
  const qualityRange = container.querySelector<HTMLInputElement>("[data-quality]");
  const qualityGroup = container.querySelector<HTMLElement>("[data-quality-group]");

  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");
  const downloadAllBtn = container.querySelector<HTMLButtonElement>("[data-download-all]");
  const addMoreBtn = container.querySelector<HTMLButtonElement>("[data-add-more]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");

  if (!canvas || !fileInput) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const t =
    lang === "ru"
      ? {
          notImage: "Это не изображение. Подойдут JPG, PNG, WebP, GIF или AVIF.",
          decodeFailed: (name: string) => `Не удалось открыть «${name}». Возможно, файл повреждён.`,
          logoFailed: "Не удалось открыть логотип. Нужен файл PNG, SVG, JPG или WebP.",
          zipped: (n: number) => `Готово: ${n} файлов в архиве`,
          scaled: "уменьшено до 4096 px",
          working: "Обрабатываю…",
        }
      : {
          notImage: "That is not an image. JPG, PNG, WebP, GIF, and AVIF all work.",
          decodeFailed: (name: string) => `Could not open "${name}". The file may be damaged.`,
          logoFailed: "Could not open that logo. Use a PNG, SVG, JPG, or WebP file.",
          zipped: (n: number) => `Done — ${n} files in the zip`,
          scaled: "scaled down to 4096 px",
          working: "Working…",
        };

  const items: Item[] = [];
  let activeIndex = 0;
  let mode: "text" | "logo" = "text";
  let anchor: WatermarkAnchor = "bottom-right";
  let logo: HTMLImageElement | null = null;
  let sizeTimer: ReturnType<typeof setTimeout> | null = null;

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

  function formatChoice(): WatermarkFormatChoice {
    const value = formatSelect?.value ?? "keep";
    return value === "jpeg" || value === "png" || value === "webp" ? value : "keep";
  }

  function target(item: Item | undefined) {
    return resolveWatermarkOutput(item?.type ?? "", formatChoice());
  }

  /** Draws `item` plus the watermark into `target` at the item's export resolution. */
  function drawInto(surface: HTMLCanvasElement, item: Item) {
    const c = surface.getContext("2d");
    if (!c) return;
    surface.width = item.width;
    surface.height = item.height;

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, surface.width, surface.height);
    // JPEG has no alpha, so a transparent PNG would export with a black background.
    if (target(item).mime === "image/jpeg") {
      c.fillStyle = "#ffffff";
      c.fillRect(0, 0, surface.width, surface.height);
    }
    c.drawImage(item.image, 0, 0, surface.width, surface.height);

    const opacity = Number(opacityRange?.value ?? 45) / 100;
    const rotation = Number(rotationRange?.value ?? 0);
    const sizePercent = Number(sizeRange?.value ?? 25);
    const marginPercent = Number(marginRange?.value ?? 3);
    const tileGapPercent = Number(tileGapRange?.value ?? 60);

    const shared = {
      canvasWidth: surface.width,
      canvasHeight: surface.height,
      sizePercent,
      anchor,
      rotation,
      marginPercent,
      tileGapPercent,
    };

    c.save();
    c.globalAlpha = Math.max(0.02, opacity);

    if (mode === "text") {
      const text = normalizeWatermarkText(textInput?.value ?? "");
      if (!text) {
        c.restore();
        return;
      }
      const family = fontSelect?.value || "Arial, Helvetica, sans-serif";
      c.font = watermarkFontString(REFERENCE_FONT_PX, family);
      const metrics = c.measureText(text);
      const ascent = metrics.actualBoundingBoxAscent || REFERENCE_FONT_PX * 0.72;
      const descent = metrics.actualBoundingBoxDescent || REFERENCE_FONT_PX * 0.2;

      const plan = planWatermark({
        ...shared,
        markWidth: metrics.width,
        markHeight: ascent + descent,
      });
      if (plan.empty) {
        c.restore();
        return;
      }

      const fontSize = REFERENCE_FONT_PX * plan.scale;
      c.font = watermarkFontString(fontSize, family);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = colorInput?.value || "#ffffff";
      if (shadowInput?.checked) {
        // A soft dark halo is what keeps a white mark legible over a bright sky.
        c.shadowColor = "rgba(0, 0, 0, 0.55)";
        c.shadowBlur = Math.max(2, fontSize / 12);
      }

      for (const stamp of plan.stamps) {
        c.save();
        c.translate(stamp.cx, stamp.cy);
        c.rotate(plan.rotationRad);
        c.fillText(text, 0, 0);
        c.restore();
      }
    } else if (logo) {
      const plan = planWatermark({
        ...shared,
        markWidth: logo.naturalWidth,
        markHeight: logo.naturalHeight,
      });
      if (plan.empty) {
        c.restore();
        return;
      }
      for (const stamp of plan.stamps) {
        c.save();
        c.translate(stamp.cx, stamp.cy);
        c.rotate(plan.rotationRad);
        c.drawImage(logo, -plan.width / 2, -plan.height / 2, plan.width, plan.height);
        c.restore();
      }
    }

    c.restore();
  }

  function exportBlob(item: Item): Promise<Blob | null> {
    const surface = document.createElement("canvas");
    drawInto(surface, item);
    const out = target(item);
    const quality = out.lossy ? Number(qualityRange?.value ?? 90) / 100 : undefined;
    return new Promise((resolve) => {
      surface.toBlob((blob) => resolve(blob), out.mime, quality);
    });
  }

  function updateOutputSize() {
    const item = items[activeIndex];
    if (!item || !sizeOutEl) return;
    if (sizeTimer) clearTimeout(sizeTimer);
    sizeTimer = setTimeout(() => {
      exportBlob(item).then((blob) => {
        if (sizeOutEl && blob) sizeOutEl.textContent = formatBytes(blob.size);
      });
    }, 400);
  }

  function render() {
    const item = items[activeIndex];
    if (!item) return;
    drawInto(canvas, item);
    if (infoEl) {
      const dims = `${item.width} × ${item.height}`;
      infoEl.textContent = item.scaled ? `${dims} (${t.scaled})` : dims;
    }
    updateOutputSize();
  }

  function renderThumbs() {
    if (!thumbs) return;
    thumbs.textContent = "";
    thumbs.classList.toggle("hidden", items.length < 2);
    items.forEach((item, index) => {
      const wrap = document.createElement("div");
      wrap.className = "relative shrink-0";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = item.name;
      btn.className =
        index === activeIndex
          ? "block h-16 w-16 overflow-hidden rounded-lg ring-2 ring-zinc-900 dark:ring-zinc-100"
          : "block h-16 w-16 overflow-hidden rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-700 opacity-70 hover:opacity-100 transition-opacity";
      const img = document.createElement("img");
      img.src = item.url;
      img.alt = item.name;
      img.className = "h-full w-full object-cover";
      btn.appendChild(img);
      btn.addEventListener("click", () => {
        activeIndex = index;
        renderThumbs();
        render();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", lang === "ru" ? "Убрать фото" : "Remove image");
      remove.className =
        "absolute -right-1 -top-1 h-5 w-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs leading-none";
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(item.url);
        items.splice(index, 1);
        if (activeIndex >= items.length) activeIndex = Math.max(0, items.length - 1);
        if (items.length === 0) {
          reset();
          return;
        }
        syncCounts();
        renderThumbs();
        render();
      });

      wrap.append(btn, remove);
      thumbs.appendChild(wrap);
    });
  }

  function syncCounts() {
    downloadAllBtn?.classList.toggle("hidden", items.length < 2);
    if (downloadAllBtn) {
      downloadAllBtn.textContent =
        lang === "ru"
          ? `Скачать все (${items.length}) ZIP`
          : `Download all (${items.length}) as ZIP`;
    }
  }

  function reset() {
    for (const item of items) URL.revokeObjectURL(item.url);
    items.length = 0;
    activeIndex = 0;
    workspace?.classList.add("hidden");
    dropzone?.classList.remove("hidden");
    thumbs?.classList.add("hidden");
    setStatus("");
    setError("");
  }

  function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode failed"));
      img.src = url;
    });
  }

  async function addFiles(files: FileList | File[] | null | undefined) {
    if (!files) return;
    const list = [...files].filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) {
      setError(t.notImage);
      return;
    }
    setError("");

    for (const file of list) {
      const url = URL.createObjectURL(file);
      try {
        const image = await loadImage(url);
        const fitted = fitCanvas(image.naturalWidth, image.naturalHeight);
        items.push({
          name: file.name || "image",
          type: file.type,
          image,
          url,
          width: fitted.width,
          height: fitted.height,
          scaled: fitted.scale < 1,
        });
      } catch {
        URL.revokeObjectURL(url);
        setError(t.decodeFailed(file.name));
      }
    }

    if (items.length === 0) return;
    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
    syncCounts();
    renderThumbs();
    render();
  }

  function setMode(next: "text" | "logo") {
    mode = next;
    for (const btn of modeBtns) styleToggle(btn, btn.dataset.mode === next);
    textPanel?.classList.toggle("hidden", next !== "text");
    logoPanel?.classList.toggle("hidden", next !== "logo");
    render();
  }

  function setAnchor(next: WatermarkAnchor) {
    anchor = next;
    for (const btn of anchorBtns) {
      const active = btn.dataset.anchor === next;
      btn.classList.toggle("bg-zinc-900", active);
      btn.classList.toggle("dark:bg-zinc-100", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("dark:text-zinc-900", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    tileGapGroup?.classList.toggle("hidden", next !== "tile");
    marginGroup?.classList.toggle("hidden", next === "tile");
    render();
  }

  function styleToggle(btn: HTMLElement, active: boolean) {
    btn.className = active
      ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
      : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
  }

  function syncRangeLabels() {
    const pairs: Array<[HTMLInputElement | null, string, string]> = [
      [sizeRange, "[data-size-value]", "%"],
      [opacityRange, "[data-opacity-value]", "%"],
      [rotationRange, "[data-rotation-value]", "°"],
      [marginRange, "[data-margin-value]", "%"],
      [tileGapRange, "[data-tile-gap-value]", "%"],
      [qualityRange, "[data-quality-value]", "%"],
    ];
    for (const [input, selector, unit] of pairs) {
      const label = container.querySelector<HTMLElement>(selector);
      if (input && label) label.textContent = `${input.value}${unit}`;
    }
  }

  function syncQualityGroup() {
    qualityGroup?.classList.toggle("hidden", !target(items[activeIndex]).lossy);
  }

  function download(blob: Blob, filename: string) {
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  }

  dropzone?.addEventListener("click", () => fileInput.click());
  addMoreBtn?.addEventListener("click", () => fileInput.click());
  clearBtn?.addEventListener("click", reset);

  fileInput.addEventListener("change", () => {
    void addFiles(fileInput.files);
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
    void addFiles((e as DragEvent).dataTransfer?.files);
  });

  for (const btn of modeBtns) {
    btn.addEventListener("click", () => setMode(btn.dataset.mode === "logo" ? "logo" : "text"));
  }
  for (const btn of anchorBtns) {
    btn.addEventListener("click", () =>
      setAnchor((btn.dataset.anchor as WatermarkAnchor) ?? "center"),
    );
  }

  textInput?.addEventListener("input", render);
  for (const el of [fontSelect, colorInput, shadowInput]) {
    el?.addEventListener("change", render);
  }
  for (const el of [sizeRange, opacityRange, rotationRange, marginRange, tileGapRange]) {
    el?.addEventListener("input", () => {
      syncRangeLabels();
      render();
    });
  }
  qualityRange?.addEventListener("input", () => {
    syncRangeLabels();
    updateOutputSize();
  });
  formatSelect?.addEventListener("change", () => {
    syncQualityGroup();
    render();
  });

  logoPick?.addEventListener("click", () => logoInput?.click());
  logoInput?.addEventListener("change", async () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      logo = await loadImage(url);
      if (logoName) logoName.textContent = file.name;
      setError("");
      setMode("logo");
    } catch {
      setError(t.logoFailed);
      URL.revokeObjectURL(url);
    }
    logoInput.value = "";
  });

  downloadBtn?.addEventListener("click", async () => {
    const item = items[activeIndex];
    if (!item) return;
    const blob = await exportBlob(item);
    if (!blob) return;
    download(blob, watermarkFileName(item.name, target(item).ext));
  });

  downloadAllBtn?.addEventListener("click", async () => {
    if (items.length === 0) return;
    setStatus(t.working);
    const entries: ZipEntry[] = [];
    const used = new Set<string>();
    for (const item of items) {
      const blob = await exportBlob(item);
      if (!blob) continue;
      let name = watermarkFileName(item.name, target(item).ext);
      // Two files called IMG_0001.jpg from different folders must not collide in the zip.
      let n = 2;
      while (used.has(name)) {
        name = watermarkFileName(item.name, target(item).ext, `watermarked-${n}`);
        n++;
      }
      used.add(name);
      entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    if (entries.length === 0) {
      setStatus("");
      return;
    }
    const zip = buildZip(entries);
    download(new Blob([zip], { type: "application/zip" }), "watermarked-images.zip");
    setStatus(t.zipped(entries.length));
    setTimeout(() => setStatus(""), 3000);
  });

  syncRangeLabels();
  syncQualityGroup();
  setAnchor(anchor);
  for (const btn of modeBtns) styleToggle(btn, btn.dataset.mode === mode);
}
