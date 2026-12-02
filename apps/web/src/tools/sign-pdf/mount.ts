import {
  type PdfDocument,
  type RenderedPage,
  openPdf,
  pageViewport,
  renderPage,
} from "@belun/tool-engines/pdf/pdf-to-jpg";
import {
  type InkStroke,
  type SignPdfOptions,
  type SignatureFont,
  type SignatureMode,
  hasSignature,
  inkBounds,
  signPdf,
  stampGeometry,
} from "@belun/tool-engines/pdf/sign-pdf";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";
import { formatNumber } from "../../lib/num";
import { plural } from "../../lib/plural";
import { paintPage } from "../pdf-to-jpg-converter/mount";

/** CSS font shorthand that matches each built-in PDF face closely enough for the preview. */
const CSS_FONTS: Record<SignatureFont, string> = {
  "times-italic": 'italic {size}px "Times New Roman", Times, serif',
  "times-bolditalic": 'italic bold {size}px "Times New Roman", Times, serif',
  "helvetica-oblique": "italic {size}px Helvetica, Arial, sans-serif",
  helvetica: "{size}px Helvetica, Arial, sans-serif",
  courier: '{size}px "Courier New", Courier, monospace',
};

/** Where the baseline sits in a one-em box — mirrors BASELINE_FROM_TOP in the engine. */
const BASELINE_FROM_TOP = 0.78;

const PREVIEW_MAX_WIDTH = 560;
const PREVIEW_MAX_HEIGHT = 680;
const FALLBACK_PAGE = { width: 612, height: 792 };

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const fileInfoEl = container.querySelector<HTMLElement>("[data-file-info]");

  const modeButtons = container.querySelectorAll<HTMLButtonElement>("[data-mode]");
  const drawPanel = container.querySelector<HTMLElement>("[data-panel-draw]");
  const typePanel = container.querySelector<HTMLElement>("[data-panel-type]");
  const pad = container.querySelector<HTMLCanvasElement>("[data-pad]");
  const padHint = container.querySelector<HTMLElement>("[data-pad-hint]");
  const undoBtn = container.querySelector<HTMLButtonElement>("[data-undo]");
  const clearPadBtn = container.querySelector<HTMLButtonElement>("[data-clear-pad]");
  const penInput = container.querySelector<HTMLInputElement>("[data-pen]");
  const penValueEl = container.querySelector<HTMLElement>("[data-pen-value]");
  const textInput = container.querySelector<HTMLInputElement>("[data-text]");
  const fontSelect = container.querySelector<HTMLSelectElement>("[data-font]");
  const colorInput = container.querySelector<HTMLInputElement>("[data-color]");

  const previewWrap = container.querySelector<HTMLElement>("[data-preview-wrap]");
  const pageCanvas = container.querySelector<HTMLCanvasElement>("[data-page-canvas]");
  const stampBox = container.querySelector<HTMLElement>("[data-stamp-box]");
  const stampCanvas = container.querySelector<HTMLCanvasElement>("[data-stamp-canvas]");
  const prevBtn = container.querySelector<HTMLButtonElement>("[data-prev-page]");
  const nextBtn = container.querySelector<HTMLButtonElement>("[data-next-page]");
  const pageLabelEl = container.querySelector<HTMLElement>("[data-page-label]");
  const sizeInput = container.querySelector<HTMLInputElement>("[data-size]");
  const sizeValueEl = container.querySelector<HTMLElement>("[data-size-value]");
  const everyPageInput = container.querySelector<HTMLInputElement>("[data-every-page]");

  const signBtn = container.querySelector<HTMLButtonElement>("[data-btn-sign]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-btn-reset]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");

  const t =
    lang === "ru"
      ? {
          reading: "Читаем файл…",
          signing: "Ставим подпись…",
          notPdf: "Выберите файл PDF.",
          needFile: "Сначала добавьте PDF.",
          needSignature: "Распишитесь в поле или введите имя.",
          failed: "Не удалось подписать файл.",
          done: "Подписано",
          page: "Стр.",
          of: "из",
          noPreview: "Предпросмотр этой страницы недоступен — подпись всё равно встанет на место.",
        }
      : {
          reading: "Reading the file…",
          signing: "Signing…",
          notPdf: "Please choose a PDF file.",
          needFile: "Add a PDF first.",
          needSignature: "Draw a signature or type a name first.",
          failed: "Signing failed.",
          done: "Signed",
          page: "Page",
          of: "of",
          noPreview: "This page cannot be previewed — the signature will still land correctly.",
        };

  /** Russian needs three forms for a page count; English needs two. */
  function pagesWord(n: number): string {
    return plural(n, lang === "ru" ? "страница|страницы|страниц" : "page|pages");
  }

  let fileName = "";
  let fileData: Uint8Array | null = null;
  let doc: PdfDocument | null = null;
  let pageCount = 0;
  let currentPage = 1;
  let busy = false;
  let downloadUrl: string | null = null;

  let mode: SignatureMode = "draw";
  const strokes: InkStroke[] = [];
  let drawing: InkStroke | null = null;
  let padDpr = 1;

  const placement = { x: 0.55, y: 0.78, width: 0.3 };
  const renderCache = new Map<number, RenderedPage | null>();
  let viewSize = { ...FALLBACK_PAGE };

  /* ---------------------------------------------------------------- *
   * Current options
   * ---------------------------------------------------------------- */

  function currentOptions(): SignPdfOptions {
    return {
      mode,
      strokes,
      text: textInput?.value ?? "",
      font: (fontSelect?.value as SignatureFont) || "times-italic",
      color: colorInput?.value || "#16213e",
      placement: { ...placement },
      page: currentPage,
      everyPage: everyPageInput?.checked ?? false,
    };
  }

  function setStatus(message: string, tone: "info" | "error" | "warn" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    if (!message) {
      statusEl.className = "";
      return;
    }
    const colour =
      tone === "error"
        ? "text-red-600 dark:text-red-400"
        : tone === "warn"
          ? "text-amber-600 dark:text-amber-400"
          : "text-zinc-500 dark:text-zinc-400";
    statusEl.className = `text-sm ${colour}`;
  }

  function clearResult() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    resultEl?.classList.add("hidden");
  }

  /* ---------------------------------------------------------------- *
   * Signature pad
   * ---------------------------------------------------------------- */

  function padSize(): { width: number; height: number } {
    if (!pad) return { width: 1, height: 1 };
    const rect = pad.getBoundingClientRect();
    return { width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  }

  function strokeOnto(ctx: CanvasRenderingContext2D, stroke: InkStroke, scale: number): void {
    const pts = stroke.points;
    if (pts.length === 0) return;
    ctx.lineWidth = Math.max(0.5, stroke.width * scale);
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
  }

  function redrawPad(): void {
    if (!pad) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    const { width, height } = padSize();
    ctx.setTransform(padDpr, 0, 0, padDpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const ink = colorInput?.value || "#16213e";
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    for (const stroke of strokes) strokeOnto(ctx, stroke, 1);
  }

  function resizePad(): void {
    if (!pad) return;
    const { width, height } = padSize();
    padDpr = Math.min(3, window.devicePixelRatio || 1);
    pad.width = Math.round(width * padDpr);
    pad.height = Math.round(height * padDpr);
    redrawPad();
  }

  function padIsEmpty(): boolean {
    return inkBounds(strokes).empty;
  }

  function refreshPadState(): void {
    const empty = padIsEmpty();
    padHint?.classList.toggle("hidden", !empty);
    if (undoBtn) undoBtn.disabled = strokes.length === 0;
    if (clearPadBtn) clearPadBtn.disabled = strokes.length === 0;
  }

  /* ---------------------------------------------------------------- *
   * Stamp preview
   * ---------------------------------------------------------------- */

  function drawStampPreview(cssWidth: number, cssHeight: number): void {
    if (!stampCanvas) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    stampCanvas.width = Math.max(1, Math.round(cssWidth * dpr));
    stampCanvas.height = Math.max(1, Math.round(cssHeight * dpr));
    const ctx = stampCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const ink = colorInput?.value || "#16213e";
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (mode === "type") {
      const text = (textInput?.value ?? "").trim();
      if (!text) return;
      const size = cssHeight;
      const family = CSS_FONTS[(fontSelect?.value as SignatureFont) || "times-italic"];
      ctx.font = family.replace("{size}", String(size));
      ctx.textBaseline = "alphabetic";
      // Squeeze to the box width so the preview matches the engine's font-size-from-width maths.
      const measured = ctx.measureText(text).width || cssWidth;
      ctx.save();
      ctx.scale(cssWidth / measured, 1);
      ctx.fillText(text, 0, size * BASELINE_FROM_TOP);
      ctx.restore();
      return;
    }

    const bounds = inkBounds(strokes);
    if (bounds.empty) return;
    const scale = cssWidth / bounds.width;
    ctx.save();
    ctx.translate(-bounds.x * scale, -bounds.y * scale);
    ctx.scale(scale, scale);
    for (const stroke of strokes) {
      ctx.lineWidth = Math.max(0.3 / scale, stroke.width);
      const pts = stroke.points;
      if (pts.length === 0) continue;
      ctx.beginPath();
      if (pts.length === 1) {
        ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Positions the draggable box over the page preview using the engine's own geometry. */
  function layoutStamp(): void {
    if (!stampBox || !pageCanvas) return;
    const cssW = pageCanvas.clientWidth || viewSize.width;
    const cssH = pageCanvas.clientHeight || viewSize.height;
    const options = currentOptions();

    if (!hasSignature(options)) {
      stampBox.classList.add("hidden");
      return;
    }
    stampBox.classList.remove("hidden");

    const geometry = stampGeometry(options, cssW, cssH);
    stampBox.style.left = `${geometry.left}px`;
    stampBox.style.top = `${geometry.top}px`;
    stampBox.style.width = `${geometry.width}px`;
    stampBox.style.height = `${geometry.height}px`;
    drawStampPreview(geometry.width, geometry.height);
  }

  /* ---------------------------------------------------------------- *
   * Page preview
   * ---------------------------------------------------------------- */

  function paintBlankPage(): void {
    if (!pageCanvas) return;
    const scale = Math.min(
      PREVIEW_MAX_WIDTH / FALLBACK_PAGE.width,
      PREVIEW_MAX_HEIGHT / FALLBACK_PAGE.height,
    );
    const cssW = FALLBACK_PAGE.width * scale;
    const cssH = FALLBACK_PAGE.height * scale;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    pageCanvas.width = Math.round(cssW * dpr);
    pageCanvas.height = Math.round(cssH * dpr);
    pageCanvas.style.width = `${cssW}px`;
    pageCanvas.style.height = `${cssH}px`;
    const ctx = pageCanvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    }
    viewSize = { ...FALLBACK_PAGE };
  }

  async function showPage(index: number): Promise<void> {
    if (!doc || !pageCanvas) return;
    if (pageLabelEl) pageLabelEl.textContent = `${t.page} ${index + 1} ${t.of} ${pageCount}`;
    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) nextBtn.disabled = index >= pageCount - 1;

    let rendered = renderCache.get(index);
    if (rendered === undefined) {
      try {
        rendered = await renderPage(doc, index, inflate);
      } catch {
        rendered = null;
      }
      renderCache.set(index, rendered);
    }

    if (!rendered) {
      paintBlankPage();
      setStatus(t.noPreview, "warn");
      layoutStamp();
      return;
    }

    const natural = pageViewport(rendered, 1);
    const scale = Math.min(
      PREVIEW_MAX_WIDTH / Math.max(1, natural.width),
      PREVIEW_MAX_HEIGHT / Math.max(1, natural.height),
    );
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    await paintPage(pageCanvas, rendered, scale * dpr, true);
    pageCanvas.style.width = `${natural.width * scale}px`;
    pageCanvas.style.height = `${natural.height * scale}px`;
    viewSize = { width: natural.width, height: natural.height };
    layoutStamp();
  }

  /* ---------------------------------------------------------------- *
   * Dragging the signature
   * ---------------------------------------------------------------- */

  let dragFrom: { x: number; y: number; left: number; top: number } | null = null;

  function startDrag(event: PointerEvent): void {
    if (!stampBox || !pageCanvas) return;
    const cssW = pageCanvas.clientWidth || 1;
    const cssH = pageCanvas.clientHeight || 1;
    const geometry = stampGeometry(currentOptions(), cssW, cssH);
    dragFrom = {
      x: event.clientX,
      y: event.clientY,
      left: geometry.left,
      top: geometry.top,
    };
    stampBox.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function moveDrag(event: PointerEvent): void {
    if (!dragFrom || !pageCanvas) return;
    const cssW = pageCanvas.clientWidth || 1;
    const cssH = pageCanvas.clientHeight || 1;
    placement.x = (dragFrom.left + (event.clientX - dragFrom.x)) / cssW;
    placement.y = (dragFrom.top + (event.clientY - dragFrom.y)) / cssH;
    clearResult();
    layoutStamp();
  }

  function nudge(dx: number, dy: number): void {
    if (!pageCanvas) return;
    placement.x += dx / Math.max(1, pageCanvas.clientWidth);
    placement.y += dy / Math.max(1, pageCanvas.clientHeight);
    clearResult();
    layoutStamp();
  }

  /* ---------------------------------------------------------------- *
   * File handling
   * ---------------------------------------------------------------- */

  function downloadName(): string {
    const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
    return `${base}-signed.pdf`;
  }

  function resetFile(): void {
    fileName = "";
    fileData = null;
    doc = null;
    pageCount = 0;
    currentPage = 1;
    renderCache.clear();
    if (fileInfoEl) fileInfoEl.textContent = "";
    workspace?.classList.add("hidden");
    clearResult();
    setStatus("");
    if (signBtn) signBtn.disabled = true;
    if (resetBtn) resetBtn.disabled = true;
  }

  async function loadFile(file: File): Promise<void> {
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    clearResult();
    busy = true;
    if (signBtn) signBtn.disabled = true;
    setStatus(t.reading);

    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const opened = await openPdf(data, inflate);
      if (!opened.ok || !opened.doc) {
        resetFile();
        setStatus(opened.error ?? t.notPdf, "error");
        return;
      }

      fileName = file.name;
      fileData = data;
      doc = opened.doc;
      pageCount = opened.pageCount;
      renderCache.clear();
      // A signature almost always belongs on the last page, so that is where we open.
      currentPage = pageCount;

      if (fileInfoEl) {
        fileInfoEl.textContent = `${file.name} · ${pageCount} ${pagesWord(pageCount)} · ${formatBytes(data.length)}`;
      }
      workspace?.classList.remove("hidden");
      if (signBtn) signBtn.disabled = false;
      if (resetBtn) resetBtn.disabled = false;
      setStatus("");
      resizePad();
      refreshPadState();
      await showPage(currentPage - 1);
    } catch {
      resetFile();
      setStatus(t.notPdf, "error");
    } finally {
      busy = false;
    }
  }

  async function run(): Promise<void> {
    if (busy) return;
    if (!fileData) {
      setStatus(t.needFile, "error");
      return;
    }
    const options = currentOptions();
    if (!hasSignature(options)) {
      setStatus(t.needSignature, "error");
      return;
    }

    busy = true;
    clearResult();
    setStatus(t.signing);
    if (signBtn) signBtn.disabled = true;

    // Yield a frame so the progress label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await signPdf(fileData, options, inflate);

    busy = false;
    if (signBtn) signBtn.disabled = false;

    if (!result.ok) {
      setStatus(result.error ?? t.failed, "error");
      return;
    }

    const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);
    if (downloadEl) {
      downloadEl.href = downloadUrl;
      downloadEl.download = downloadName();
    }
    if (resultTextEl) {
      const where = options.everyPage
        ? `${result.signedCount} ${pagesWord(result.signedCount)}`
        : `${t.page} ${options.page}`;
      resultTextEl.textContent = `${t.done}: ${where} · ${formatBytes(result.sizeBytes)}`;
    }
    resultEl?.classList.remove("hidden");
    setStatus(result.warning ?? "", result.warning ? "warn" : "info");
  }

  /* ---------------------------------------------------------------- *
   * Wiring
   * ---------------------------------------------------------------- */

  function setMode(next: SignatureMode): void {
    mode = next;
    for (const btn of modeButtons) {
      const active = btn.dataset.mode === next;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.classList.toggle("bg-zinc-900", active);
      btn.classList.toggle("dark:bg-zinc-100", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("dark:text-zinc-900", active);
      btn.classList.toggle("border-zinc-200", !active);
      btn.classList.toggle("dark:border-zinc-700", !active);
    }
    drawPanel?.classList.toggle("hidden", next !== "draw");
    typePanel?.classList.toggle("hidden", next !== "type");
    clearResult();
    setStatus("");
    layoutStamp();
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

  for (const btn of modeButtons) {
    btn.addEventListener("click", () => setMode(btn.dataset.mode === "type" ? "type" : "draw"));
  }

  if (pad) {
    pad.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      pad.setPointerCapture(event.pointerId);
      const rect = pad.getBoundingClientRect();
      drawing = {
        points: [{ x: event.clientX - rect.left, y: event.clientY - rect.top }],
        width: Number(penInput?.value) || 2.5,
      };
      strokes.push(drawing);
      clearResult();
      setStatus("");
      redrawPad();
      refreshPadState();
      layoutStamp();
    });

    pad.addEventListener("pointermove", (event) => {
      if (!drawing) return;
      event.preventDefault();
      const rect = pad.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const last = drawing.points[drawing.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return;
      drawing.points.push(point);
      redrawPad();
      layoutStamp();
    });

    for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
      pad.addEventListener(type, () => {
        if (!drawing) return;
        drawing = null;
        refreshPadState();
        layoutStamp();
      });
    }
  }

  undoBtn?.addEventListener("click", () => {
    strokes.pop();
    clearResult();
    redrawPad();
    refreshPadState();
    layoutStamp();
  });

  clearPadBtn?.addEventListener("click", () => {
    strokes.length = 0;
    clearResult();
    redrawPad();
    refreshPadState();
    layoutStamp();
  });

  penInput?.addEventListener("input", () => {
    if (penValueEl)
      penValueEl.textContent = `${formatNumber(Number(penInput.value), { maxDecimals: 1 })} px`;
  });

  colorInput?.addEventListener("input", () => {
    clearResult();
    redrawPad();
    layoutStamp();
  });

  for (const field of [textInput, fontSelect]) {
    field?.addEventListener("input", () => {
      clearResult();
      setStatus("");
      layoutStamp();
    });
    field?.addEventListener("change", layoutStamp);
  }

  sizeInput?.addEventListener("input", () => {
    placement.width = (Number(sizeInput.value) || 30) / 100;
    if (sizeValueEl) sizeValueEl.textContent = `${sizeInput.value}%`;
    clearResult();
    layoutStamp();
  });

  everyPageInput?.addEventListener("change", () => {
    clearResult();
    setStatus("");
  });

  prevBtn?.addEventListener("click", () => {
    if (currentPage <= 1) return;
    currentPage -= 1;
    clearResult();
    void showPage(currentPage - 1);
  });

  nextBtn?.addEventListener("click", () => {
    if (currentPage >= pageCount) return;
    currentPage += 1;
    clearResult();
    void showPage(currentPage - 1);
  });

  if (stampBox) {
    stampBox.addEventListener("pointerdown", startDrag);
    stampBox.addEventListener("pointermove", moveDrag);
    for (const type of ["pointerup", "pointercancel"]) {
      stampBox.addEventListener(type, () => {
        dragFrom = null;
      });
    }
    stampBox.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 10 : 2;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const move = moves[event.key];
      if (!move) return;
      event.preventDefault();
      nudge(move[0], move[1]);
    });
  }

  signBtn?.addEventListener("click", () => void run());
  resetBtn?.addEventListener("click", () => {
    resetFile();
    strokes.length = 0;
    redrawPad();
    refreshPadState();
  });

  window.addEventListener("resize", () => {
    resizePad();
    layoutStamp();
  });

  setMode("draw");
  resizePad();
  refreshPadState();
  resetFile();
  if (penValueEl && penInput)
    penValueEl.textContent = `${formatNumber(Number(penInput.value), { maxDecimals: 1 })} px`;
  if (sizeValueEl && sizeInput) sizeValueEl.textContent = `${sizeInput.value}%`;
}
