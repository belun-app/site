import {
  type AreaSample,
  PALETTE_FORMATS,
  type PaletteColor,
  type PaletteFormat,
  type PickedColor,
  SAMPLE_SIZES,
  averagePixels,
  contrastTextColor,
  extractPalette,
  fitCanvas,
  formatPalette,
  moveCursor,
  nearestNamedColor,
  sampleRect,
} from "@belun/tool-engines/image/image-color-picker";
import { copyWithFeedback } from "../../lib/copy";

const ZOOM_PIXELS = 11;
const HISTORY_LIMIT = 12;
const PALETTE_SIZE = 8;
/** The floating touch loupe sits this far above the finger, in CSS px. */
const LOUPE_LIFT = 96;

const CHECKER = "repeating-conic-gradient(#d4d4d8 0% 25%, #ffffff 0% 50%) 50% / 16px 16px";

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const q = <T extends HTMLElement>(s: string) => container.querySelector<T>(s);
  const dropzone = q<HTMLElement>("[data-dropzone]");
  const fileInput = q<HTMLInputElement>("[data-file-input]");
  const workspace = q<HTMLElement>("[data-workspace]");
  const changeBtn = q<HTMLButtonElement>("[data-change-btn]");
  const pasteBtns = container.querySelectorAll<HTMLButtonElement>("[data-paste-btn]");
  const canvas = q<HTMLCanvasElement>("[data-canvas]");
  const stage = q<HTMLElement>("[data-stage]");
  const marker = q<HTMLElement>("[data-marker]");
  const zoom = q<HTMLCanvasElement>("[data-zoom]");
  const loupe = q<HTMLCanvasElement>("[data-touch-loupe]");
  const liveEl = q<HTMLElement>("[data-live]");
  const swatch = q<HTMLElement>("[data-swatch]");
  const historyEl = q<HTMLElement>("[data-history]");
  const paletteEl = q<HTMLElement>("[data-palette]");
  const paletteCopy = q<HTMLButtonElement>("[data-copy-palette]");
  const errorEl = q<HTMLElement>("[data-error]");
  const sampleSel = q<HTMLSelectElement>("[data-sample]");
  const nameEl = q<HTMLElement>("[data-name]");
  const mixedEl = q<HTMLElement>("[data-mixed]");
  const paletteFormat = q<HTMLSelectElement>("[data-palette-format]");
  const copyBtns = container.querySelectorAll<HTMLButtonElement>("[data-copy]");
  const fields = {
    hex: q<HTMLElement>("[data-hex]"),
    rgb: q<HTMLElement>("[data-rgb]"),
    hsl: q<HTMLElement>("[data-hsl]"),
    hsv: q<HTMLElement>("[data-hsv]"),
    cmyk: q<HTMLElement>("[data-cmyk]"),
    oklch: q<HTMLElement>("[data-oklch]"),
  };

  if (!dropzone || !fileInput || !workspace || !canvas || !zoom) return;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const zoomCtx = zoom.getContext("2d");
  const loupeCtx = loupe?.getContext("2d") ?? null;
  if (!ctx || !zoomCtx) return;

  const d = container.dataset;
  const t = {
    loadError:
      d.msgLoadError ??
      (lang === "ru"
        ? "Не удалось открыть файл. Выберите изображение (JPG, PNG, WebP, GIF, BMP, SVG, AVIF)."
        : "Could not open the file. Choose an image (JPG, PNG, WebP, GIF, BMP, SVG, AVIF)."),
    noImage: d.msgPasteEmpty ?? "No image on the clipboard. Copy a screenshot, then press Ctrl+V.",
    pasteDenied:
      d.msgPasteDenied ?? "The browser did not allow reading the clipboard. Press Ctrl+V instead.",
    transparent: d.labelTransparent ?? "transparent",
    exact: d.labelExact ?? "CSS name:",
    nearest: d.labelNearest ?? "Closest CSS name:",
  };

  /** Text of the empty swatch ("Click the image to pick a color"), from the page. */
  const swatchIdle = swatch?.textContent?.trim() ?? "";
  let picked: PickedColor | null = null;
  let palette: PaletteColor[] = [];
  const history: PickedColor[] = [];
  /** Keyboard cursor in image pixels. */
  let cursor = { x: 0, y: 0 };

  function showError(message: string) {
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove("hidden");
    }
  }

  function canvasCoords(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.floor((clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((clientY - rect.top) * (canvas.height / rect.height));
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    return { x, y };
  }

  function sampleSize(): number {
    const v = Number(sampleSel?.value ?? 1);
    return (SAMPLE_SIZES as readonly number[]).includes(v) ? v : 1;
  }

  /** The pixel at (x, y), or the average of the chosen square around it. */
  function sampleAt(x: number, y: number): AreaSample {
    const r = sampleRect(x, y, sampleSize(), canvas.width, canvas.height);
    return averagePixels(ctx.getImageData(r.x, r.y, r.width, r.height).data);
  }

  function drawLoupe(target: CanvasRenderingContext2D, x: number, y: number) {
    const size = target.canvas.width;
    const half = Math.floor(ZOOM_PIXELS / 2);
    const cell = size / ZOOM_PIXELS;
    target.imageSmoothingEnabled = false;
    target.clearRect(0, 0, size, size);
    target.drawImage(canvas, x - half, y - half, ZOOM_PIXELS, ZOOM_PIXELS, 0, 0, size, size);
    target.strokeStyle = "rgba(0, 0, 0, 0.6)";
    target.lineWidth = 3;
    target.strokeRect(half * cell - 1, half * cell - 1, cell + 2, cell + 2);
    target.strokeStyle = "rgba(255, 255, 255, 0.95)";
    target.lineWidth = 1.5;
    target.strokeRect(half * cell, half * cell, cell, cell);
    // The averaged square, when it is bigger than one pixel.
    const s = Math.min(sampleSize(), ZOOM_PIXELS);
    if (s > 1) {
      const o = (half - (s - 1) / 2) * cell;
      target.setLineDash([4, 3]);
      target.strokeStyle = "rgba(0, 0, 0, 0.7)";
      target.lineWidth = 1.5;
      target.strokeRect(o + 0.75, o + 0.75, s * cell - 1.5, s * cell - 1.5);
      target.setLineDash([]);
    }
  }

  /** Loupe + live readout for the pixel under the pointer or the keyboard cursor. */
  function inspect(x: number, y: number) {
    drawLoupe(zoomCtx, x, y);
    if (liveEl) liveEl.textContent = sampleAt(x, y).color.hex;
  }

  function placeMarker(x: number, y: number, show: boolean) {
    if (!marker) return;
    marker.hidden = !show;
    if (!show) return;
    const rect = canvas.getBoundingClientRect();
    const host = (stage ?? canvas).getBoundingClientRect();
    const sx = rect.width / canvas.width;
    const sy = rect.height / canvas.height;
    marker.style.left = `${rect.left - host.left + (x + 0.5) * sx}px`;
    marker.style.top = `${rect.top - host.top + (y + 0.5) * sy}px`;
  }

  function apply(color: PickedColor, mixed = false) {
    picked = color;
    if (nameEl && color.a === 0) nameEl.textContent = "";
    else if (nameEl) {
      const near = nearestNamedColor(color.r, color.g, color.b);
      const names = near.names.join(" / ");
      nameEl.textContent =
        near.deltaE === 0
          ? `${t.exact} ${names}`
          : `${t.nearest} ${names} (${near.hex}, ΔE ${lang === "ru" ? String(near.deltaE).replace(".", ",") : near.deltaE})`;
    }
    if (mixedEl) mixedEl.hidden = !mixed;
    if (swatch) {
      swatch.style.background =
        color.a < 1 ? `linear-gradient(${color.rgb}, ${color.rgb}), ${CHECKER}` : color.hex;
      swatch.style.backgroundColor = color.a < 1 ? "" : color.hex;
      swatch.style.color = color.a < 0.5 ? "black" : contrastTextColor(color.r, color.g, color.b);
      swatch.textContent = color.a === 0 ? `${color.hex} · ${t.transparent}` : color.hex;
    }
    for (const [key, el] of Object.entries(fields)) {
      if (el) el.textContent = color[key as keyof typeof fields];
    }
  }

  /** Back to the empty state: nothing has been picked on this image yet. */
  function clearPick() {
    picked = null;
    if (nameEl) nameEl.textContent = "";
    if (mixedEl) mixedEl.hidden = true;
    if (liveEl) liveEl.textContent = "—";
    if (swatch) {
      swatch.style.background = "";
      swatch.style.color = "";
      swatch.textContent = swatchIdle;
    }
    for (const el of Object.values(fields)) if (el) el.textContent = "—";
  }

  function swatchButton(
    color: PickedColor,
    onClick: () => void,
    label = color.hex,
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.className =
      "w-11 h-11 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer";
    btn.style.background =
      color.a < 1 ? `linear-gradient(${color.rgb}, ${color.rgb}), ${CHECKER}` : color.hex;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function renderHistory() {
    if (!historyEl) return;
    historyEl.replaceChildren(...history.map((c) => swatchButton(c, () => apply(c))));
  }

  function addToHistory(color: PickedColor) {
    if (history[0]?.hex === color.hex) return;
    history.unshift(color);
    if (history.length > HISTORY_LIMIT) history.pop();
    renderHistory();
  }

  function pickAt(x: number, y: number) {
    // The keyboard carries on from the last picked pixel.
    cursor = { x, y };
    const sample = sampleAt(x, y);
    apply(sample.color, sample.mixed);
    addToHistory(sample.color);
  }

  function renderPalette() {
    if (!paletteEl) return;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    palette = extractPalette(image, PALETTE_SIZE);
    paletteEl.replaceChildren(
      ...palette.map((c) => {
        const share = `${Math.max(1, Math.round(c.share * 100))}%`;
        const cell = document.createElement("div");
        cell.className = "flex flex-col items-center gap-0.5";
        const btn = swatchButton(
          c,
          () => {
            apply(c);
            addToHistory(c);
          },
          `${c.hex} · ${share}`,
        );
        const cap = document.createElement("span");
        cap.className = "text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400";
        cap.setAttribute("aria-hidden", "true");
        cap.textContent = share;
        cell.append(btn, cap);
        return cell;
      }),
    );
    if (paletteCopy) paletteCopy.disabled = palette.length === 0;
  }

  function loadFile(file: File | undefined | null) {
    if (!file || !file.type.startsWith("image/")) {
      showError(t.loadError);
      return;
    }
    errorEl?.classList.add("hidden");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = fitCanvas(img.naturalWidth, img.naturalHeight);
      canvas.width = size.width;
      canvas.height = size.height;
      // Nearest-neighbour when a huge photo has to shrink: every canvas pixel is a
      // real pixel of the file, never a blend of two.
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      dropzone.classList.add("hidden");
      for (const btn of pasteBtns) if (btn.dataset.pasteBtn === "start") btn.hidden = true;
      workspace.classList.remove("hidden");
      clearPick();
      cursor = { x: Math.floor(canvas.width / 2), y: Math.floor(canvas.height / 2) };
      drawLoupe(zoomCtx, cursor.x, cursor.y);
      placeMarker(0, 0, false);
      renderPalette();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showError(t.loadError);
    };
    img.src = url;
  }

  // ---- Upload: click / keyboard / drop anywhere on the tool / paste ----

  const openChooser = () => fileInput.click();
  dropzone.addEventListener("click", (e) => {
    // fileInput.click() bubbles a click back up here; opening twice cancels the chooser.
    if (e.target !== fileInput) openChooser();
  });
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openChooser();
    }
  });
  // The whole tool accepts drops, so a second image can replace the first.
  container.addEventListener("dragover", (e) => {
    e.preventDefault();
    container.classList.add("ring-2", "ring-zinc-400", "rounded-xl");
  });
  container.addEventListener("dragleave", (e) => {
    if (e.target === container) container.classList.remove("ring-2", "ring-zinc-400");
  });
  container.addEventListener("drop", (e) => {
    e.preventDefault();
    container.classList.remove("ring-2", "ring-zinc-400");
    loadFile(e.dataTransfer?.files[0]);
  });
  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files?.[0]);
    fileInput.value = "";
  });
  changeBtn?.addEventListener("click", openChooser);

  // Ctrl+V anywhere on the page with a screenshot on the clipboard.
  document.addEventListener("paste", (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable]")) return;
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    loadFile(item.getAsFile());
  });

  // The Paste button (phones have no Ctrl+V): async Clipboard API where it exists.
  const canReadClipboard = typeof navigator.clipboard?.read === "function";
  for (const btn of pasteBtns) {
    btn.hidden = !canReadClipboard;
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = item.types.find((ty) => ty.startsWith("image/"));
          if (!type) continue;
          const blob = await item.getType(type);
          loadFile(new File([blob], "clipboard", { type }));
          return;
        }
        showError(t.noImage);
      } catch {
        showError(t.pasteDenied);
      }
    });
  }

  // ---- Picking: mouse, pen and touch through pointer events ----

  let touchPoint: { x: number; y: number } | null = null;

  function showTouchLoupe(clientX: number, clientY: number, x: number, y: number) {
    if (!loupe || !loupeCtx || !stage) return;
    const host = stage.getBoundingClientRect();
    const size = loupe.offsetWidth || 112;
    const left = Math.min(Math.max(0, clientX - host.left - size / 2), host.width - size);
    const top = Math.max(0, clientY - host.top - LOUPE_LIFT - size / 2);
    loupe.style.left = `${left}px`;
    loupe.style.top = `${top}px`;
    loupe.hidden = false;
    drawLoupe(loupeCtx, x, y);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    const c = canvasCoords(e.clientX, e.clientY);
    if (!c) return;
    touchPoint = c;
    inspect(c.x, c.y);
    showTouchLoupe(e.clientX, e.clientY, c.x, c.y);
  });

  canvas.addEventListener("pointermove", (e) => {
    const c = canvasCoords(e.clientX, e.clientY);
    if (!c) return;
    inspect(c.x, c.y);
    if (e.pointerType === "touch") {
      touchPoint = c;
      showTouchLoupe(e.clientX, e.clientY, c.x, c.y);
    }
  });

  const endTouch = (pick: boolean) => {
    if (loupe) loupe.hidden = true;
    if (pick && touchPoint) pickAt(touchPoint.x, touchPoint.y);
    touchPoint = null;
  };
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") endTouch(true);
  });
  canvas.addEventListener("pointercancel", () => endTouch(false));

  // Mouse and pen pick on click; a touch already picked on pointerup (the finger
  // covers the pixel, so the loupe above it is what the user aims with).
  // Not 0: that would swallow every click in the first 800 ms of the page.
  let lastTouchPick = Number.NEGATIVE_INFINITY;
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") lastTouchPick = e.timeStamp;
  });
  canvas.addEventListener("click", (e) => {
    if (e.timeStamp - lastTouchPick < 800) return;
    const c = canvasCoords(e.clientX, e.clientY);
    if (!c) return;
    pickAt(c.x, c.y);
  });

  // Keyboard: arrows move a cursor (Shift = 10 px), Enter or Space picks.
  canvas.addEventListener("focus", () => {
    // A mouse click focuses the canvas too; the cursor marker is for keyboard focus only.
    if (!canvas.matches(":focus-visible")) return;
    inspect(cursor.x, cursor.y);
    placeMarker(cursor.x, cursor.y, true);
  });
  canvas.addEventListener("blur", () => placeMarker(0, 0, false));
  canvas.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pickAt(cursor.x, cursor.y);
      return;
    }
    if (!/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) return;
    e.preventDefault();
    cursor = moveCursor(cursor.x, cursor.y, e.key, canvas.width, canvas.height, e.shiftKey);
    inspect(cursor.x, cursor.y);
    placeMarker(cursor.x, cursor.y, true);
  });

  for (const btn of copyBtns) {
    btn.addEventListener("click", async () => {
      if (!picked) return;
      const key = btn.dataset.copy as keyof typeof fields;
      const value = picked[key];
      if (typeof value !== "string") return;
      await copyWithFeedback(btn, value);
    });
  }

  paletteCopy?.addEventListener("click", async () => {
    if (!palette.length) return;
    const f = paletteFormat?.value as PaletteFormat | undefined;
    const format = f && (PALETTE_FORMATS as readonly string[]).includes(f) ? f : "hex";
    await copyWithFeedback(
      paletteCopy,
      formatPalette(
        palette.map((c) => c.hex),
        format,
      ),
    );
  });

  // A new sample size redraws the loupe around the keyboard cursor right away.
  sampleSel?.addEventListener("change", () => {
    if (!workspace.classList.contains("hidden")) inspect(cursor.x, cursor.y);
  });
}
