import {
  type SignaturePoint,
  type SignatureStroke,
  signatureBounds,
  signatureFileName,
  signatureStats,
  strokesToSvg,
} from "@belun/tool-engines/image/online-signature";
import { announce } from "../../lib/copy";

const TRIM_PADDING = 12;

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const colorInput = container.querySelector<HTMLInputElement>("[data-color]");
  const widthInput = container.querySelector<HTMLInputElement>("[data-width]");
  const widthValue = container.querySelector<HTMLElement>("[data-width-value]");
  const trimInput = container.querySelector<HTMLInputElement>("[data-trim]");
  const bgInput = container.querySelector<HTMLSelectElement>("[data-background]");
  const undoBtn = container.querySelector<HTMLButtonElement>("[data-undo]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const pngBtn = container.querySelector<HTMLButtonElement>("[data-download-png]");
  const svgBtn = container.querySelector<HTMLButtonElement>("[data-download-svg]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const strokesEl = container.querySelector<HTMLElement>("[data-stat-strokes]");
  const sizeEl = container.querySelector<HTMLElement>("[data-stat-size]");
  const hintEl = container.querySelector<HTMLElement>("[data-hint]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const presets = container.querySelectorAll<HTMLButtonElement>("[data-preset]");

  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const t = {
    copied: lang === "ru" ? "Скопировано" : "Copied",
    copyFailed:
      lang === "ru"
        ? "Браузер не разрешил копирование. Скачайте PNG."
        : "The browser blocked copying. Download the PNG instead.",
    empty: lang === "ru" ? "Сначала распишитесь в поле выше." : "Draw a signature first.",
    copy: lang === "ru" ? "Копировать PNG" : "Copy PNG",
  };

  const strokes: SignatureStroke[] = [];
  let current: SignatureStroke | null = null;
  let dpr = 1;

  function cssSize(): { width: number; height: number } {
    const rect = canvas.getBoundingClientRect();
    return { width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
  }

  function redraw() {
    const { width, height } = cssSize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokes) {
      drawStroke(stroke);
    }
  }

  function drawStroke(stroke: SignatureStroke) {
    const pts = stroke.points;
    if (pts.length === 0) return;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.color;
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

  function resize() {
    const { width, height } = cssSize();
    dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    redraw();
  }

  function refreshStats() {
    const stats = signatureStats(strokes);
    if (strokesEl) strokesEl.textContent = String(stats.strokes);
    if (sizeEl) {
      const b = signatureBounds(strokes, 0);
      sizeEl.textContent = b.empty ? "0 × 0" : `${Math.round(b.width)} × ${Math.round(b.height)}`;
    }
    hintEl?.classList.toggle("hidden", !stats.empty);
    for (const btn of [undoBtn, clearBtn, pngBtn, svgBtn, copyBtn]) {
      if (btn) btn.disabled = stats.empty;
    }
  }

  function setStatus(message: string) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle("hidden", message === "");
  }

  function pointFrom(e: PointerEvent): SignaturePoint {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = {
      points: [pointFrom(e)],
      color: colorInput?.value || "#111827",
      width: Number(widthInput?.value) || 3,
    };
    strokes.push(current);
    setStatus("");
    redraw();
    refreshStats();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!current) return;
    e.preventDefault();
    const point = pointFrom(e);
    const last = current.points[current.points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.7) return;
    current.points.push(point);
    redraw();
  });

  function endStroke(e: PointerEvent) {
    if (!current) return;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    current = null;
    refreshStats();
  }

  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  canvas.addEventListener("pointerleave", endStroke);

  undoBtn?.addEventListener("click", () => {
    strokes.pop();
    setStatus("");
    redraw();
    refreshStats();
  });

  clearBtn?.addEventListener("click", () => {
    strokes.length = 0;
    setStatus("");
    redraw();
    refreshStats();
  });

  colorInput?.addEventListener("input", () => {
    for (const btn of presets) {
      btn.setAttribute("aria-pressed", String(btn.dataset.preset === colorInput.value));
    }
  });

  for (const btn of presets) {
    btn.addEventListener("click", () => {
      if (!colorInput) return;
      colorInput.value = btn.dataset.preset || "#111827";
      colorInput.dispatchEvent(new Event("input"));
    });
  }

  widthInput?.addEventListener("input", () => {
    if (widthValue) widthValue.textContent = `${widthInput.value} px`;
  });

  /** Renders the current strokes to an off-screen canvas at export scale. */
  function renderExport(scale: number): HTMLCanvasElement | null {
    const stats = signatureStats(strokes);
    if (stats.empty) return null;

    const { width, height } = cssSize();
    const trim = trimInput?.checked ?? true;
    const bounds = trim
      ? signatureBounds(strokes, TRIM_PADDING)
      : { x: 0, y: 0, width, height, empty: false };

    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(bounds.width * scale));
    out.height = Math.max(1, Math.round(bounds.height * scale));
    const octx = out.getContext("2d");
    if (!octx) return null;

    const background = bgInput?.value || "transparent";
    if (background !== "transparent") {
      octx.fillStyle = background;
      octx.fillRect(0, 0, out.width, out.height);
    }

    octx.setTransform(scale, 0, 0, scale, -bounds.x * scale, -bounds.y * scale);
    octx.lineCap = "round";
    octx.lineJoin = "round";
    for (const stroke of strokes) {
      const pts = stroke.points;
      if (pts.length === 0) continue;
      octx.strokeStyle = stroke.color;
      octx.lineWidth = stroke.width;
      octx.beginPath();
      if (pts.length === 1) {
        octx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
        octx.fillStyle = stroke.color;
        octx.fill();
        continue;
      }
      octx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        octx.quadraticCurveTo(
          pts[i].x,
          pts[i].y,
          (pts[i].x + pts[i + 1].x) / 2,
          (pts[i].y + pts[i + 1].y) / 2,
        );
      }
      octx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      octx.stroke();
    }
    return out;
  }

  function download(href: string, filename: string, revoke: boolean) {
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    link.click();
    if (revoke) setTimeout(() => URL.revokeObjectURL(href), 2000);
  }

  function today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  pngBtn?.addEventListener("click", () => {
    const out = renderExport(3);
    if (!out) {
      setStatus(t.empty);
      return;
    }
    out.toBlob((blob) => {
      if (!blob) return;
      download(URL.createObjectURL(blob), signatureFileName("png", today()), true);
    }, "image/png");
  });

  svgBtn?.addEventListener("click", () => {
    const stats = signatureStats(strokes);
    if (stats.empty) {
      setStatus(t.empty);
      return;
    }
    const { width, height } = cssSize();
    const background = bgInput?.value || "transparent";
    const svg = strokesToSvg(strokes, width, height, {
      background,
      trim: trimInput?.checked ?? true,
      padding: TRIM_PADDING,
    });
    const blob = new Blob([svg], { type: "image/svg+xml" });
    download(URL.createObjectURL(blob), signatureFileName("svg", today()), true);
  });

  copyBtn?.addEventListener("click", () => {
    const out = renderExport(3);
    if (!out) {
      setStatus(t.empty);
      return;
    }
    out.toBlob(async (blob) => {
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

  window.addEventListener("resize", resize);
  resize();
  refreshStats();
  if (widthValue && widthInput) widthValue.textContent = `${widthInput.value} px`;
}
