/**
 * The picture itself: fonts and frames, drawing on a canvas, the SVG file, and the masks made
 * from a character or a picture.
 */
import {
  type CloudPlacement,
  type CloudShape,
  type ColorBy,
  type InkBox,
  MASK_CELL,
  type Point,
  type ShapeMask,
  maskFromCells,
  paletteColor,
  readableColor,
  requiredContrast,
  shapeAspect,
  traceContours,
} from "@belun/tool-engines/utility/word-cloud-generator";

export interface CloudFont {
  family: string;
  weight: number;
}

/** Fonts of the visitor's own device, with Cyrillic in every stack. */
export const FONTS: Readonly<Record<string, CloudFont>> = {
  sans: { family: '"Segoe UI", Arial, sans-serif', weight: 700 },
  serif: { family: 'Georgia, "Times New Roman", serif', weight: 700 },
  condensed: {
    family: '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", sans-serif',
    weight: 700,
  },
  poster: { family: 'Impact, "Arial Black", "Roboto Black", sans-serif', weight: 400 },
  typewriter: { family: '"Courier New", Courier, monospace', weight: 700 },
  hand: { family: '"Segoe Print", "Comic Sans MS", "Bradley Hand", cursive', weight: 700 },
};

export interface Frame {
  width: number;
  height: number;
  minFont: number;
  maxFont: number;
}

/** Desktop frame; the downloaded files use the same proportions. */
const DESKTOP_W = 900;
const DESKTOP_H = 480;
/** Below this panel width the frame follows the screen, so small words stay readable. */
const NARROW = 640;

const CANVASES: Readonly<Record<string, readonly [number, number]>> = {
  wide: [900, 480],
  slide: [960, 540],
  square: [720, 720],
  portrait: [720, 900],
  story: [600, 1066],
};

/** The frame for a canvas choice, a shape and the width the page has for it. */
export function frameFor(
  panelWidth: number,
  canvas: string,
  shape: CloudShape | "glyph" | "image",
): Frame {
  const narrow = panelWidth > 0 && panelWidth < NARROW;
  let width: number;
  let height: number;
  const fixed = CANVASES[canvas];
  if (fixed) {
    [width, height] = fixed;
  } else {
    const aspect = shape === "glyph" || shape === "image" ? 1 : shapeAspect(shape);
    if (aspect === 0) {
      width = DESKTOP_W;
      height = narrow ? Math.round(DESKTOP_W * 0.85) : DESKTOP_H;
    } else {
      width = aspect > 1.3 ? 900 : 680;
      height = Math.round(width / aspect);
    }
  }
  if (narrow) {
    height = Math.round((height * panelWidth) / width);
    width = Math.round(panelWidth);
  }
  return {
    width,
    height,
    minFont: narrow ? 11 : 13,
    maxFont: Math.round(Math.min(width, height) * 0.18),
  };
}

const fontOf = (font: CloudFont, size: number): string => `${font.weight} ${size}px ${font.family}`;

/** Ink of a word, so that words without tails and tall letters pack closer. */
export function inkOf(
  ctx: CanvasRenderingContext2D,
  font: CloudFont,
  word: string,
  size: number,
): InkBox {
  ctx.font = fontOf(font, size);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(word);
  return {
    left: Math.max(0, m.actualBoundingBoxLeft),
    right: Math.max(m.actualBoundingBoxRight, m.width),
    ascent: m.actualBoundingBoxAscent,
    descent: m.actualBoundingBoxDescent,
  };
}

export interface Look {
  font: CloudFont;
  palette: readonly string[];
  colorBy: ColorBy;
  /** Colour drawn behind the words; null = transparent. */
  fill: string | null;
  /** Colour the words are read against, also when it is not drawn. */
  against: string;
  /** Outline of the shape, when it is to be drawn. */
  outline: readonly Point[] | null;
}

export function wordColor(look: Look, p: CloudPlacement, total: number): string {
  return readableColor(
    paletteColor(look.palette, p.index, total, look.colorBy),
    look.against,
    requiredContrast(p.fontSize),
  );
}

/** Different words among the placements (a word may be repeated to fill a shape). */
const wordsIn = (placements: readonly CloudPlacement[]): number =>
  placements.reduce((m, p) => Math.max(m, p.index + 1), 0);

const outlineColor = (look: Look): string => readableColor(look.palette[0], look.against, 3);

export function drawCloud(
  ctx: CanvasRenderingContext2D,
  placements: readonly CloudPlacement[],
  frame: Frame,
  look: Look,
): void {
  ctx.clearRect(0, 0, frame.width, frame.height);
  if (look.fill) {
    ctx.fillStyle = look.fill;
    ctx.fillRect(0, 0, frame.width, frame.height);
  }
  if (look.outline) {
    ctx.beginPath();
    look.outline.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = outlineColor(look);
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const words = wordsIn(placements);
  for (const p of placements) {
    ctx.font = fontOf(look.font, p.fontSize);
    ctx.fillStyle = wordColor(look, p, words);
    if (p.vertical) {
      ctx.save();
      ctx.translate(p.baseX, p.baseY);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(p.word, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(p.word, p.baseX, p.baseY);
    }
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Colour emoji have no single outline; they stay text. */
const EMOJI = /\p{Emoji_Presentation}|\u{fe0f}/u;

/** The outlines of a word as path data, or null when nothing is drawn. */
function outlinePath(ctx: CanvasRenderingContext2D, font: CloudFont, p: CloudPlacement) {
  if (EMOJI.test(p.word)) return null;
  // Traced six times enlarged, small words more (128 px letters), the largest ones less.
  const k = Math.min(Math.max(6, 128 / p.fontSize), Math.max(2, 768 / p.fontSize));
  const ink = inkOf(ctx, font, p.word, p.fontSize);
  const pad = Math.ceil(k) + 2;
  const x0 = Math.ceil(ink.left * k) + pad;
  const y0 = Math.ceil(ink.ascent * k) + pad;
  const width = x0 + Math.ceil(ink.right * k) + pad;
  const height = y0 + Math.ceil(ink.descent * k) + pad;
  ctx.canvas.width = width; // also clears the canvas and its state
  ctx.canvas.height = height;
  ctx.setTransform(k, 0, 0, k, x0, y0);
  ctx.font = fontOf(font, p.fontSize);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(p.word, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const path = traceContours(alpha, width, height, 0.12)
    .map((contour) => {
      const points = contour.map((q) => {
        const x = (q.x - x0) / k;
        const y = (q.y - y0) / k;
        return p.vertical
          ? `${n(p.baseX + y)} ${n(p.baseY - x)}`
          : `${n(p.baseX + x)} ${n(p.baseY + y)}`;
      });
      return `M${points.join("L")}Z`;
    })
    .join("");
  return path || null;
}

/**
 * Words stay text, or become outlines that need no font. Baselines are explicit: PowerPoint and
 * Inkscape ignore dominant-baseline.
 */
export function buildSvg(
  placements: readonly CloudPlacement[],
  frame: Frame,
  look: Look,
  outlines = false,
): string {
  const ctx = outlines
    ? document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    : null;
  const { width, height } = frame;
  const back = look.fill ? `<rect width="${width}" height="${height}" fill="${look.fill}"/>` : "";
  const shape = look.outline
    ? `<polygon points="${look.outline.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${outlineColor(look)}" stroke-width="3" stroke-linejoin="round"/>`
    : "";
  const words = wordsIn(placements);
  const texts = placements
    .map((p) => {
      const x = p.baseX.toFixed(1);
      const y = p.baseY.toFixed(1);
      const path = ctx && outlinePath(ctx, look.font, p);
      if (path) {
        return `<path aria-label="${escapeXml(p.word)}" fill-rule="evenodd" fill="${wordColor(look, p, words)}" d="${path}"/>`;
      }
      const turn = p.vertical ? ` transform="rotate(-90 ${x} ${y})"` : "";
      return `<text x="${x}" y="${y}" font-size="${p.fontSize}"${turn} font-family='${look.font.family}' font-weight="${look.font.weight}" fill="${wordColor(look, p, words)}">${escapeXml(p.word)}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${back}${shape}${texts}</svg>`;
}

/** The picture as a PNG with its long side `longSide` px. */
export function renderPng(
  placements: readonly CloudPlacement[],
  frame: Frame,
  look: Look,
  longSide: number,
): Promise<Blob | null> {
  const scale = longSide / Math.max(frame.width, frame.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(frame.width * scale);
  canvas.height = Math.round(frame.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawCloud(ctx, placements, frame, look);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

const sheet = (frame: Frame) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(frame.width / MASK_CELL);
  canvas.height = Math.floor(frame.height / MASK_CELL);
  return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }) };
};

/** A letter, number or emoji as large as the frame allows. */
export function glyphMask(text: string, frame: Frame): ShapeMask | null {
  const { canvas, ctx } = sheet(frame);
  const glyph = text.trim();
  if (!ctx || !glyph) return null;
  const font = (size: number) => `900 ${size}px "Arial Black", "Segoe UI", Arial, sans-serif`;
  ctx.font = font(200);
  const m = ctx.measureText(glyph);
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(w > 0) || !(h > 0)) return null;
  const size = 200 * Math.min((canvas.width - 6) / w, (canvas.height - 6) / h);
  ctx.font = font(size);
  const k = size / 200;
  ctx.fillText(
    glyph,
    (canvas.width - w * k) / 2 + m.actualBoundingBoxLeft * k,
    (canvas.height - h * k) / 2 + m.actualBoundingBoxAscent * k,
  );
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const cells = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < cells.length; i++) cells[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  return maskFromCells(cells, canvas.width, canvas.height, MASK_CELL);
}

/** Opaque part of a transparent picture, or the dark part of an ordinary one. */
export function imageMask(
  image: CanvasImageSource & { width: number; height: number },
  frame: Frame,
): ShapeMask | null {
  const { canvas, ctx } = sheet(frame);
  if (!ctx || !image.width || !image.height) return null;
  const k = Math.min((canvas.width - 6) / image.width, (canvas.height - 6) / image.height);
  const w = image.width * k;
  const h = image.height * k;
  const x0 = (canvas.width - w) / 2;
  const y0 = (canvas.height - h) / 2;
  ctx.drawImage(image, x0, y0, w, h);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const inPicture = (i: number) => {
    const x = i % canvas.width;
    const y = Math.floor(i / canvas.width);
    return x > x0 + 1 && x < x0 + w - 1 && y > y0 + 1 && y < y0 + h - 1;
  };
  const total = canvas.width * canvas.height;
  let clear = 0;
  let all = 0;
  for (let i = 0; i < total; i++) {
    if (!inPicture(i)) continue;
    all++;
    if (data[i * 4 + 3] < 128) clear++;
  }
  const byAlpha = clear > all * 0.03;
  const cells = new Uint8Array(total);
  let filled = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const light = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    const on = data[o + 3] >= 128 && (byAlpha || light < 170);
    if (on) {
      cells[i] = 1;
      filled++;
    }
  }
  // Specks are not a shape.
  if (filled < total * 0.02) return null;
  return maskFromCells(cells, canvas.width, canvas.height, MASK_CELL);
}
