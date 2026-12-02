/**
 * Pre- and post-processing for OCR with Tesseract.js: language selection, image scaling, Otsu binarisation, text cleanup and confidence summaries. The recognition itself is done by Tesseract
 * compiled to WebAssembly, which is loaded in the mount — everything that can be
 * decided without pixels or a network lives here.
 */

export interface OcrLanguage {
  /** Tesseract traineddata code, e.g. "eng" — also the @tesseract.js-data package name. */
  code: string;
  en: string;
  ru: string;
}

/**
 * The traineddata files published as @tesseract.js-data/<code>. Ordered by how often
 * they are actually asked for rather than alphabetically, so the common case is one
 * click away.
 */
export const OCR_LANGUAGES: readonly OcrLanguage[] = [
  { code: "eng", en: "English", ru: "Английский" },
  { code: "rus", en: "Russian", ru: "Русский" },
  { code: "ukr", en: "Ukrainian", ru: "Украинский" },
  { code: "deu", en: "German", ru: "Немецкий" },
  { code: "fra", en: "French", ru: "Французский" },
  { code: "spa", en: "Spanish", ru: "Испанский" },
  { code: "ita", en: "Italian", ru: "Итальянский" },
  { code: "por", en: "Portuguese", ru: "Португальский" },
  { code: "nld", en: "Dutch", ru: "Нидерландский" },
  { code: "pol", en: "Polish", ru: "Польский" },
  { code: "ces", en: "Czech", ru: "Чешский" },
  { code: "ron", en: "Romanian", ru: "Румынский" },
  { code: "hun", en: "Hungarian", ru: "Венгерский" },
  { code: "tur", en: "Turkish", ru: "Турецкий" },
  { code: "swe", en: "Swedish", ru: "Шведский" },
  { code: "dan", en: "Danish", ru: "Датский" },
  { code: "nor", en: "Norwegian", ru: "Норвежский" },
  { code: "fin", en: "Finnish", ru: "Финский" },
  { code: "ell", en: "Greek", ru: "Греческий" },
  { code: "bul", en: "Bulgarian", ru: "Болгарский" },
  { code: "srp_latn", en: "Serbian (Latin)", ru: "Сербский (латиница)" },
  { code: "bel", en: "Belarusian", ru: "Белорусский" },
  { code: "kaz", en: "Kazakh", ru: "Казахский" },
  { code: "aze", en: "Azerbaijani", ru: "Азербайджанский" },
  { code: "kat", en: "Georgian", ru: "Грузинский" },
  { code: "heb", en: "Hebrew", ru: "Иврит" },
  { code: "ara", en: "Arabic", ru: "Арабский" },
  { code: "hin", en: "Hindi", ru: "Хинди" },
  { code: "vie", en: "Vietnamese", ru: "Вьетнамский" },
  { code: "ind", en: "Indonesian", ru: "Индонезийский" },
  { code: "tha", en: "Thai", ru: "Тайский" },
  { code: "chi_sim", en: "Chinese (Simplified)", ru: "Китайский (упрощённый)" },
  { code: "jpn", en: "Japanese", ru: "Японский" },
  { code: "kor", en: "Korean", ru: "Корейский" },
];

const LANGUAGE_CODES = new Set(OCR_LANGUAGES.map((l) => l.code));

/** The Tesseract.js release the mount loads. Pinned so a breaking 8.x cannot land live. */
export const TESSERACT_VERSION = "7.0.0";

/** Where {@link tesseractScriptUrl} loads Tesseract.js from unless told otherwise. */
export const TESSERACT_DEFAULT_CDN = "https://cdn.jsdelivr.net/npm";

/**
 * URL of the Tesseract.js UMD build, which exposes `window.Tesseract`. This module does
 * not load anything itself; the caller adds the script. The UMD build fetches its worker,
 * WASM core and language data from the same CDN by default, so a caller that must not
 * use a third-party CDN should self-host all of them and pass its own `cdn` base (and
 * configure Tesseract's `workerPath`, `corePath` and `langPath` accordingly).
 */
export function tesseractScriptUrl(
  version: string = TESSERACT_VERSION,
  cdn: string = TESSERACT_DEFAULT_CDN,
): string {
  return `${cdn.replace(/\/+$/, "")}/tesseract.js@${version}/dist/tesseract.min.js`;
}

/** The default {@link tesseractScriptUrl}: the pinned version from jsDelivr. */
export const TESSERACT_SCRIPT_URL = tesseractScriptUrl();

/**
 * Drops unknown codes, removes duplicates and keeps the order the caller asked for.
 * Falls back to English rather than throwing, because an empty language list makes
 * Tesseract fail deep inside the worker with an unhelpful message.
 */
export function resolveOcrLanguages(codes: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const code of codes) {
    if (LANGUAGE_CODES.has(code)) seen.add(code);
  }
  return seen.size > 0 ? [...seen] : ["eng"];
}

/** Joined the way Tesseract.js expects a multi-language request: "rus+eng". */
export function ocrLanguageParam(codes: readonly string[]): string {
  return resolveOcrLanguages(codes).join("+");
}

export type OcrLayout = "auto" | "column" | "block" | "line" | "sparse";

/**
 * Page segmentation mode. Tesseract takes these as numeric strings; the numbers come
 * from its own enum (3 = fully automatic, 11 = sparse text with no layout analysis).
 */
export function layoutToPsm(layout: OcrLayout): string {
  switch (layout) {
    case "column":
      return "4";
    case "block":
      return "6";
    case "line":
      return "7";
    case "sparse":
      return "11";
    default:
      return "3";
  }
}

/**
 * Tesseract was trained on roughly 300 DPI scans and reads small type badly: a 12 px
 * line of text in a screenshot has about a third of the x-height it expects. Upscaling
 * costs nothing in accuracy and often turns gibberish into clean text.
 */
export const OCR_TARGET_MIN_SIDE = 1400;
/** Above this, the WASM heap and the time per page both stop being reasonable. */
export const OCR_MAX_SIDE = 3500;

export interface OcrScalePlan {
  width: number;
  height: number;
  /** Multiplier applied to both axes. 1 means the image was used as it came in. */
  factor: number;
  upscaled: boolean;
  downscaled: boolean;
}

export function planOcrScale(
  width: number,
  height: number,
  options: { upscale?: boolean } = {},
): OcrScalePlan {
  const w = Math.max(1, Math.floor(width) || 1);
  const h = Math.max(1, Math.floor(height) || 1);
  const upscale = options.upscale !== false;

  let factor = 1;
  if (upscale) {
    const shortest = Math.min(w, h);
    if (shortest < OCR_TARGET_MIN_SIDE) factor = OCR_TARGET_MIN_SIDE / shortest;
  }

  const longest = Math.max(w, h) * factor;
  if (longest > OCR_MAX_SIDE) factor *= OCR_MAX_SIDE / longest;

  // Sub-pixel targets make canvas resampling blurry for no benefit.
  const outW = Math.max(1, Math.round(w * factor));
  const outH = Math.max(1, Math.round(h * factor));

  return {
    width: outW,
    height: outH,
    factor,
    upscaled: factor > 1.001,
    downscaled: factor < 0.999,
  };
}

export interface OcrPreprocessOptions {
  /** Flatten to luminance and stretch contrast — helps faded scans and phone photos. */
  boost?: boolean;
  /** Flip light-on-dark text, which Tesseract reads far worse than dark-on-light. */
  invert?: boolean;
}

/** 256-bin luminance histogram, using the Rec. 601 weights the eye roughly follows. */
export function luminanceHistogram(data: Uint8ClampedArray): number[] {
  const histogram = new Array<number>(256).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const y = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    const bin = Math.round(y);
    histogram[bin < 0 ? 0 : bin > 255 ? 255 : bin]++;
  }
  return histogram;
}

/**
 * Otsu's method: the threshold that maximises the variance between the dark and the
 * light half of the histogram. Used here only to decide whether a page is light-on-dark,
 * not to binarise — Tesseract's own binarisation beats anything done out here.
 */
export function otsuThreshold(histogram: readonly number[]): number {
  const total = histogram.reduce((sum, n) => sum + n, 0);
  if (total === 0) return 128;

  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * histogram[i];

  let weightBelow = 0;
  let sumBelow = 0;
  let best = 0;
  let threshold = 128;

  for (let i = 0; i < 256; i++) {
    weightBelow += histogram[i];
    if (weightBelow === 0) continue;
    const weightAbove = total - weightBelow;
    if (weightAbove === 0) break;

    sumBelow += i * histogram[i];
    const meanBelow = sumBelow / weightBelow;
    const meanAbove = (sumAll - sumBelow) / weightAbove;
    const variance = weightBelow * weightAbove * (meanBelow - meanAbove) ** 2;

    if (variance > best) {
      best = variance;
      threshold = i;
    }
  }

  return threshold;
}

/**
 * True when most of the page is darker than the Otsu split, i.e. the text is light on
 * a dark background — a dark-mode screenshot, a slide deck, a film still.
 */
export function looksLightOnDark(histogram: readonly number[]): boolean {
  const threshold = otsuThreshold(histogram);
  let dark = 0;
  let light = 0;
  for (let i = 0; i < 256; i++) {
    if (i <= threshold) dark += histogram[i];
    else light += histogram[i];
  }
  return dark > light;
}

/**
 * Rewrites `data` in place. Grayscale plus a linear stretch between the 2nd and the
 * 98th luminance percentile: clipping the tails is what pulls a washed-out photo of a
 * page back towards black on white without eating the thin strokes.
 */
export function preprocessPixels(
  data: Uint8ClampedArray,
  options: OcrPreprocessOptions = {},
): void {
  const { boost = false, invert = false } = options;
  if (!boost && !invert) return;

  let low = 0;
  let high = 255;

  if (boost) {
    const histogram = luminanceHistogram(data);
    const total = histogram.reduce((sum, n) => sum + n, 0);
    const clip = Math.floor(total * 0.02);

    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += histogram[i];
      if (acc > clip) {
        low = i;
        break;
      }
    }
    acc = 0;
    for (let i = 255; i >= 0; i--) {
      acc += histogram[i];
      if (acc > clip) {
        high = i;
        break;
      }
    }
    // A nearly flat image (a blank scan, a solid colour) would divide by ~0 below.
    if (high - low < 16) {
      low = 0;
      high = 255;
    }
  }

  const span = high - low;

  for (let i = 0; i < data.length; i += 4) {
    const y = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    let value = boost ? ((y - low) / span) * 255 : y;
    if (invert) value = 255 - value;
    const clamped = value < 0 ? 0 : value > 255 ? 255 : value;
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
}

export interface OcrCleanOptions {
  /**
   * Join the lines of a paragraph back into one. OCR returns one line per *visual*
   * line, which is almost never what you want to paste somewhere else.
   */
  unwrapLines?: boolean;
  /** Re-join a word the original broke across two lines with a hyphen. */
  dehyphenate?: boolean;
  /** Collapse runs of spaces and remove the space OCR often leaves before a comma. */
  tidySpacing?: boolean;
}

/**
 * Soft hyphen, the three zero-width joiners, both Unicode line separators, the BOM and
 * the form feed. All invisible, all common in text lifted off a page, and every one of
 * them breaks a later search for a word that looks perfectly ordinary on screen. Kept
 * as code points because the characters themselves cannot be reviewed in a diff.
 */
const INVISIBLE_CODES = [0xad, 0x200b, 0x200c, 0x200d, 0x2028, 0x2029, 0xfeff, 0x0c];

/** Unicode hyphen and non-breaking hyphen, folded to ASCII before the line-wrap rule. */
const HYPHEN_CODES = [0x2010, 0x2011];

function swapCodePoints(text: string, codes: readonly number[], replacement: string): string {
  let out = text;
  for (const code of codes) {
    const ch = String.fromCharCode(code);
    if (out.includes(ch)) out = out.split(ch).join(replacement);
  }
  return out;
}

/** A line that stops mid-word: a letter, a hyphen, a newline, then a lowercase letter. */
const WRAP_HYPHEN = /(\p{L})-\n(\p{Ll})/gu;

/**
 * A hyphen at a line break before a capital or a digit belongs to a compound
 * (Jean-Paul, COVID-19): the line is re-joined but the hyphen stays.
 */
const COMPOUND_HYPHEN = /([\p{L}\p{N}])-\n([\p{Lu}\p{N}])/gu;

/** A line is treated as ending a paragraph when it stops on sentence punctuation. */
const SENTENCE_END = /[.!?:;»”"')\]]\s*$/u;

/** "- item", "• item", "1. item", "(2) item" — structure that must survive unwrapping. */
const LIST_ITEM = /^\s*([-*•·–]|\(?\d{1,3}[.)])\s/;

/** Spaces and tabs removed from the end of a line, in one pass. */
function trimSpacesEnd(line: string): string {
  let end = line.length;
  while (end > 0 && (line[end - 1] === " " || line[end - 1] === "\t")) end--;
  return end === line.length ? line : line.slice(0, end);
}

export function cleanOcrText(raw: string, options: OcrCleanOptions = {}): string {
  const { unwrapLines = true, dehyphenate = true, tidySpacing = true } = options;

  let text = swapCodePoints(raw.replace(/\r\n?/g, "\n"), INVISIBLE_CODES, "");

  // Trailing spaces go first: they would otherwise block both the hyphen rule and the
  // unwrap rule, because both anchor on the newline.
  text = text.split("\n").map(trimSpacesEnd).join("\n");

  if (dehyphenate) {
    text = swapCodePoints(text, HYPHEN_CODES, "-")
      .replace(WRAP_HYPHEN, "$1$2")
      .replace(COMPOUND_HYPHEN, "$1-$2");
  }

  if (unwrapLines) {
    text = text
      .split(/\n{2,}/)
      .map((paragraph) => {
        const lines = paragraph.split("\n").filter((l) => l.trim().length > 0);
        if (lines.length < 2) return lines.join("");

        let out = lines[0];
        for (let i = 1; i < lines.length; i++) {
          const previous = lines[i - 1];
          const current = lines[i];
          // Keep the break where the previous line clearly finished a thought, or where
          // the next one opens a list item — unwrapping those destroys the structure.
          const keep = SENTENCE_END.test(previous) || LIST_ITEM.test(current);
          out += keep ? `\n${current}` : ` ${current}`;
        }
        return out;
      })
      .join("\n\n");
  }

  if (tidySpacing) {
    // The look-behinds make each pattern start only where a run of spaces starts; without
    // them a long run not followed by the punctuation is rescanned from every position.
    text = text
      .replace(/[ \t]{2,}/g, " ")
      .replace(/(?<! ) +([,.;:!?])/g, "$1")
      .replace(/\(\s+/g, "(")
      .replace(/(?<!\s)\s+\)/g, ")");
  }

  // However the options combine, never return more than one blank line in a row.
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

export interface OcrTextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  lines: number;
  paragraphs: number;
}

const EMPTY_STATS: OcrTextStats = {
  characters: 0,
  charactersNoSpaces: 0,
  words: 0,
  lines: 0,
  paragraphs: 0,
};

export function summarizeOcrText(text: string): OcrTextStats {
  const trimmed = text.trim();
  if (!trimmed) return { ...EMPTY_STATS };

  return {
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    words: trimmed.split(/\s+/).filter(Boolean).length,
    lines: text.split("\n").filter((l) => l.trim().length > 0).length,
    paragraphs: trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0).length,
  };
}

export type ConfidenceBand = "high" | "medium" | "low";

/**
 * Tesseract's mean word confidence, bucketed. 88 and 75 are the points where the error
 * rate stops being a typo here and there and starts being something you have to read
 * line by line.
 */
export function confidenceBand(confidence: number): ConfidenceBand {
  if (!Number.isFinite(confidence)) return "low";
  if (confidence >= 88) return "high";
  if (confidence >= 75) return "medium";
  return "low";
}

/** photo.JPG → photo.txt; a name with no extension just gains one. */
export function ocrFileName(source: string): string {
  const base = source.replace(/\.[^.]+$/, "") || "ocr";
  return `${base}.txt`;
}

export interface OcrPageResult {
  name: string;
  text: string;
  confidence: number;
}

/**
 * One text file out of several pages. The `=== name ===` header only appears when there
 * is more than one page, so the single-screenshot case stays directly paste-able.
 */
export function joinOcrPages(pages: readonly OcrPageResult[]): string {
  const filled = pages.filter((p) => p.text.trim().length > 0);
  if (filled.length === 0) return "";
  if (filled.length === 1) return filled[0].text.trim();
  return filled.map((p) => `=== ${p.name} ===\n\n${p.text.trim()}`).join("\n\n");
}

/** Mean confidence across pages, weighted by how much text each one produced. */
export function averageConfidence(pages: readonly OcrPageResult[]): number {
  let weight = 0;
  let total = 0;
  for (const page of pages) {
    const chars = page.text.trim().length;
    if (chars === 0 || !Number.isFinite(page.confidence)) continue;
    weight += chars;
    total += page.confidence * chars;
  }
  return weight === 0 ? 0 : Math.round((total / weight) * 10) / 10;
}
