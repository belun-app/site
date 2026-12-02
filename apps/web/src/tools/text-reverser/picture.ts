import {
  type FontMetrics,
  REFLECTIONS,
  type Reflection,
  buildPictureSvg,
  layoutPicture,
  pixelSize,
  reflectionMatrix,
  setPngDpi,
} from "@belun/tool-engines/text/text-reverser";
import { showCopyResult } from "../../lib/copy";
import { formatInt, formatNumber, parseNum } from "../../lib/num";
import { downloadBlob } from "./download";

/** The exact mirror: the text drawn on a canvas through a reflection, at a physical size. */

const FONTS: Record<string, string> = {
  sans: "Arial, Helvetica, sans-serif",
  serif: "'Times New Roman', Times, serif",
  mono: "'Courier New', Courier, monospace",
  hand: "'Segoe Script', 'Snell Roundhand', 'Comic Sans MS', cursive",
  poster: "Impact, 'Arial Narrow', sans-serif",
};

const MAX_LINES = 40;
const MAX_LINE_CHARS = 300;
const MIN_MM = 1;
const MAX_MM = 500;
const DEFAULT_MM = 20;
/** Printable width of an A4 sheet with 10 mm margins. */
const PAGE_MM = 190;
/** Measuring font size, px: big enough for the glyph boxes to be exact. */
const PROBE = 200;

interface PictureState {
  /** False when the height field holds no usable number and the default is drawn. */
  validMm: boolean;
  lines: string[];
  cut: boolean;
  reflection: Reflection;
  letterMm: number;
  fontFamily: string;
  bold: boolean;
  color: string;
  background: string | null;
}

const fontOf = (s: PictureState, px: number): string =>
  `${s.bold ? 700 : 400} ${px}px ${s.fontFamily}`;

function measure(g: CanvasRenderingContext2D, s: PictureState): FontMetrics {
  g.font = fontOf(s, PROBE);
  const boxes = s.lines.map((line) => g.measureText(line));
  const cap = g.measureText("H").actualBoundingBoxAscent;
  return {
    capHeight: cap / PROBE || 0.716,
    // A word with no tall letters still gets the full capital height, so the size is predictable.
    ascent: Math.max(cap, ...boxes.map((b) => b.actualBoundingBoxAscent)) / PROBE,
    descent: Math.max(0, ...boxes.map((b) => b.actualBoundingBoxDescent)) / PROBE,
    lines: boxes.map((b) => ({
      left: -b.actualBoundingBoxLeft / PROBE,
      right: Math.max(b.actualBoundingBoxRight, -b.actualBoundingBoxLeft) / PROBE,
    })),
  };
}

export function mountPicture(root: HTMLElement, getText: () => string): { update(): void } | null {
  const preview = root.querySelector<HTMLCanvasElement>("[data-preview]");
  const probe = document.createElement("canvas").getContext("2d");
  if (!preview || !probe) return null;

  const reflectionEl = root.querySelector<HTMLSelectElement>("[data-reflection]");
  const fontEl = root.querySelector<HTMLSelectElement>("[data-font]");
  const mmEl = root.querySelector<HTMLInputElement>("[data-letter-mm]");
  const colorEl = root.querySelector<HTMLInputElement>("[data-color]");
  const boldEl = root.querySelector<HTMLInputElement>("[data-bold]");
  const whiteEl = root.querySelector<HTMLInputElement>("[data-white]");
  const sizeEl = root.querySelector<HTMLElement>("[data-picture-size]");
  const mmNote = root.querySelector<HTMLElement>("[data-mm-note]");

  function read(): PictureState {
    const raw = getText().replace(/\r\n?/g, "\n").replace(/^\n+/, "").trimEnd();
    const all = (raw || root.dataset.sample || "").split("\n");
    const kept = all.slice(0, MAX_LINES).map((line) => line.replace(/\t/g, "    "));
    const mm = parseNum(mmEl?.value);
    const valid = mm >= MIN_MM && mm <= MAX_MM;
    mmEl?.setAttribute("aria-invalid", String(!valid));
    return {
      validMm: valid,
      lines: kept.map((line) =>
        [...line.slice(0, MAX_LINE_CHARS * 2)].slice(0, MAX_LINE_CHARS).join(""),
      ),
      cut: all.length > MAX_LINES || kept.some((line) => line.length > MAX_LINE_CHARS),
      reflection: REFLECTIONS.find((r) => r === reflectionEl?.value) ?? "mirror",
      letterMm: valid ? mm : DEFAULT_MM,
      fontFamily: FONTS[fontEl?.value ?? ""] ?? FONTS.sans,
      bold: boldEl?.checked ?? false,
      color: colorEl?.value ?? "#000000",
      background: whiteEl?.checked ? "#ffffff" : null,
    };
  }

  const layoutOf = (s: PictureState) => layoutPicture(measure(probe, s), s.letterMm);

  function draw(canvas: HTMLCanvasElement, s: PictureState, width: number, height: number) {
    const layout = layoutOf(s);
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) return;
    if (s.background) {
      g.fillStyle = s.background;
      g.fillRect(0, 0, width, height);
    }
    const scale = width / layout.widthMm;
    g.setTransform(...reflectionMatrix(s.reflection, width, height));
    g.font = fontOf(s, layout.fontMm * scale);
    g.fillStyle = s.color;
    s.lines.forEach((line, i) => {
      g.fillText(line, layout.lines[i].x * scale, layout.lines[i].y * scale);
    });
  }

  function update() {
    if (!preview) return;
    const s = read();
    const layout = layoutOf(s);
    // The preview is drawn for the screen: at most 900 px wide and 500 px tall.
    const scale = Math.min(900 / layout.widthMm, 500 / layout.heightMm, 8);
    draw(
      preview,
      s,
      Math.max(1, Math.ceil(layout.widthMm * scale)),
      Math.max(1, Math.ceil(layout.heightMm * scale)),
    );
    if (mmNote) {
      const limits: Record<string, number> = { min: MIN_MM, max: MAX_MM, mm: DEFAULT_MM };
      mmNote.textContent = s.validMm
        ? ""
        : (mmNote.dataset.template ?? "").replace(/\{(\w+)\}/g, (_, key) =>
            formatInt(limits[key] ?? 0),
          );
    }
    if (!sizeEl) return;
    const px = pixelSize(layout.widthMm, layout.heightMm);
    const values: Record<string, string> = {
      w: formatNumber(layout.widthMm, { maxDecimals: 1 }),
      h: formatNumber(layout.heightMm, { maxDecimals: 1 }),
      pw: formatInt(px.width),
      ph: formatInt(px.height),
      dpi: formatInt(Math.floor(px.dpi)),
    };
    const size = (root.dataset.size ?? "").replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
    const notes = [
      size,
      layout.widthMm > PAGE_MM ? root.dataset.sizeWide : "",
      s.cut ? root.dataset.sizeCut : "",
    ];
    sizeEl.textContent = notes.filter(Boolean).join(" ");
  }

  async function png(): Promise<{ blob: Blob; widthMm: number } | null> {
    const s = read();
    const layout = layoutOf(s);
    const px = pixelSize(layout.widthMm, layout.heightMm);
    const canvas = document.createElement("canvas");
    draw(canvas, s, px.width, px.height);
    const raw = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!raw) return null;
    const bytes = setPngDpi(new Uint8Array(await raw.arrayBuffer()), px.dpi);
    return {
      blob: new Blob([bytes as BlobPart], { type: "image/png" }),
      widthMm: layout.widthMm,
    };
  }

  const fileName = root.dataset.fileName ?? "mirrored-text";

  root.querySelector("[data-png]")?.addEventListener("click", async () => {
    const image = await png();
    if (image) downloadBlob(image.blob, `${fileName}.png`);
  });

  root.querySelector("[data-svg]")?.addEventListener("click", () => {
    const s = read();
    const svg = buildPictureSvg(s.lines, layoutOf(s), s.reflection, s);
    downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${fileName}.svg`);
  });

  const copyImage = root.querySelector<HTMLButtonElement>("[data-copy-image]");
  copyImage?.addEventListener("click", async () => {
    let ok = false;
    try {
      // Safari wants the promise itself inside the item, made in the click handler.
      const data = png().then((image) => image?.blob ?? Promise.reject(new Error("no image")));
      data.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ "image/png": data })]);
      ok = true;
    } catch {
      ok = false;
    }
    showCopyResult(copyImage, ok);
  });

  root.querySelector("[data-print]")?.addEventListener("click", async () => {
    const image = await png();
    if (image) await printImage(image.blob, image.widthMm);
  });

  for (const el of [reflectionEl, fontEl, mmEl, colorEl, boldEl, whiteEl]) {
    el?.addEventListener("input", update);
  }
  update();
  return { update };
}

/** Prints the picture alone at its size in millimetres, shrunk only when wider than the page. */
async function printImage(blob: Blob, widthMm: number): Promise<void> {
  document.querySelector("[data-mirror-print]")?.remove();
  const url = URL.createObjectURL(blob);
  const sheet = document.createElement("div");
  sheet.dataset.mirrorPrint = "";
  const img = document.createElement("img");
  img.alt = "";
  img.src = url;
  img.style.cssText = `width:${widthMm}mm;max-width:100%;height:auto`;
  const style = document.createElement("style");
  style.textContent = `
    @media screen { [data-mirror-print] { display: none; } }
    @page { margin: 10mm; }
    @media print {
      body > * { display: none !important; }
      body > [data-mirror-print] { display: block !important; }
    }`;
  sheet.append(style, img);
  document.body.appendChild(sheet);
  const cleanUp = () => {
    sheet.remove();
    URL.revokeObjectURL(url);
  };
  try {
    await img.decode();
  } catch {
    cleanUp();
    return;
  }
  window.addEventListener("afterprint", cleanUp, { once: true });
  window.print();
}
