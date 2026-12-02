/**
 * The heavy half of the converter: reading PDFs, writing .docx, drawing pages, OCR. The mount
 * loads this module after the page itself, or at the first sign that a file is coming.
 */
import {
  OCR_LANGUAGES,
  TESSERACT_SCRIPT_URL,
  ocrLanguageParam,
  planOcrScale,
} from "@belun/tool-engines/image/image-to-text-ocr";
import {
  type RenderedPage,
  buildZip,
  openPdf,
  pageViewport,
  renderPage,
} from "@belun/tool-engines/pdf/pdf-to-jpg";
import {
  type ConvertOptions,
  type OcrLine,
  type OcrPage,
  type OcrPicture,
  type PageBoxArea,
  buildSamplePdf,
  convertPdf,
  scanPictures,
  xHeightOf,
} from "@belun/tool-engines/pdf/pdf-to-word";
import { canDeflate, deflate, deflateRaw, inflate } from "../../lib/inflate";
import { paintPage } from "../pdf-to-jpg-converter/mount";

export { OCR_LANGUAGES, buildSamplePdf, buildZip };

/* ------------------------------------------------------------------ *
 * Drawing
 * ------------------------------------------------------------------ */

const toBytes = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Uint8Array | null>((resolve) => {
    canvas.toBlob(
      async (blob) => resolve(blob ? new Uint8Array(await blob.arrayBuffer()) : null),
      type,
      quality,
    );
  });

/** Draws the page once and cuts the boxes out of it. */
async function rasterize(page: RenderedPage, boxes: PageBoxArea[]) {
  const vp = pageViewport(page, 1);
  const scale = Math.min(2.5, 4000 / Math.max(vp.width, vp.height, 1));
  const full = document.createElement("canvas");
  await paintPage(full, page, scale, true);
  const out: Array<{ bytes: Uint8Array; ext: "png" | "jpeg" } | null> = [];
  for (const b of boxes) {
    const cut = document.createElement("canvas");
    cut.width = Math.max(1, Math.round((b.x1 - b.x0) * scale));
    cut.height = Math.max(1, Math.round((b.y1 - b.y0) * scale));
    cut.getContext("2d")?.drawImage(full, -Math.round(b.x0 * scale), -Math.round(b.y0 * scale));
    const whole = b.x1 - b.x0 > 0.9 * vp.width && b.y1 - b.y0 > 0.9 * vp.height;
    const bytes = await toBytes(cut, whole ? "image/jpeg" : "image/png", 0.85);
    out.push(bytes ? { bytes, ext: whole ? "jpeg" : "png" } : null);
    cut.width = 0;
  }
  full.width = 0;
  return out;
}

async function decodeJpeg(bytes: Uint8Array) {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as unknown as BlobPart]));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return ctx?.getImageData(0, 0, canvas.width, canvas.height) ?? null;
  } catch {
    return null;
  }
}

/** `convertPdf` with the browser's compressors, canvas and JPEG decoder. */
export function convert(data: Uint8Array, options: ConvertOptions) {
  return convertPdf(data, inflate, {
    ...options,
    ...(canDeflate ? { deflate, deflateRaw } : {}),
    rasterize,
    decodeJpeg,
  });
}

/* ------------------------------------------------------------------ *
 * Tesseract (only loaded when the user asks to recognize scanned pages)
 * ------------------------------------------------------------------ */

interface TesseractLine {
  words: Array<{
    text: string;
    bbox: PageBoxArea;
    symbols?: Array<{ text: string; bbox: PageBoxArea }>;
  }>;
  bbox: PageBoxArea;
  baseline?: PageBoxArea;
  rowAttributes?: { rowHeight: number; ascenders: number; descenders: number };
}

interface TesseractBlock {
  paragraphs?: Array<{ lines?: TesseractLine[] }>;
}

interface TesseractWorker {
  setParameters(params: Record<string, string>): Promise<unknown>;
  recognize(
    image: HTMLCanvasElement,
    options: Record<string, never>,
    output: { text: boolean; blocks: boolean },
  ): Promise<{ data: { text: string; blocks?: TesseractBlock[] | null } }>;
  terminate(): Promise<unknown>;
}

interface TesseractGlobal {
  createWorker(
    langs: string,
    oem: number,
    options: { logger?: (m: { status: string; progress: number }) => void },
  ): Promise<TesseractWorker>;
}

function tesseract(): TesseractGlobal | undefined {
  return (window as unknown as { Tesseract?: TesseractGlobal }).Tesseract;
}

let scriptPromise: Promise<TesseractGlobal> | null = null;

function loadTesseract(): Promise<TesseractGlobal> {
  const ready = tesseract();
  if (ready) return Promise.resolve(ready);
  scriptPromise ??= new Promise<TesseractGlobal>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TESSERACT_SCRIPT_URL;
    script.async = true;
    const fail = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("tesseract-blocked"));
    };
    script.onload = () => {
      const T = tesseract();
      if (T) resolve(T);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** Recognised lines with their places, pixels turned into points. */
function ocrLines(blocks: TesseractBlock[], scale: number): OcrLine[] {
  const points = (b: PageBoxArea): PageBoxArea => ({
    x0: b.x0 / scale,
    y0: b.y0 / scale,
    x1: b.x1 / scale,
    y1: b.y1 / scale,
  });
  const out: OcrLine[] = [];
  for (const block of blocks)
    for (const paragraph of block.paragraphs ?? [])
      for (const line of paragraph.lines ?? []) {
        const a = line.rowAttributes;
        const letters = line.words.flatMap((w) => w.symbols ?? []);
        const small = xHeightOf(letters.map((l) => ({ text: l.text, ...l.bbox })));
        const row = a ? Math.max(0, a.rowHeight - a.ascenders - a.descenders) : 0;
        const words = line.words.filter((w) => w.text.trim() !== "");
        if (words.length === 0) continue;
        const foot = { ...line.bbox, y0: line.bbox.y1 };
        out.push({
          words: words.map((w) => ({ text: w.text, ...points(w.bbox) })),
          baseline: points(line.baseline ?? foot),
          xHeight: (small || row) / scale,
        });
      }
  return out;
}

/** The pictures of a scanned page, cut out of its image. */
async function ocrPictures(
  canvas: HTMLCanvasElement,
  lines: OcrLine[],
  scale: number,
): Promise<OcrPicture[]> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const words = lines.flatMap((l) =>
    l.words.map((w) => ({
      x0: w.x0 * scale,
      y0: w.y0 * scale,
      x1: w.x1 * scale,
      y1: w.y1 * scale,
    })),
  );
  const out: OcrPicture[] = [];
  for (const b of scanPictures(pixels, words)) {
    const cut = document.createElement("canvas");
    cut.width = b.x1 - b.x0;
    cut.height = b.y1 - b.y0;
    cut.getContext("2d")?.drawImage(canvas, -b.x0, -b.y0);
    const bytes = await toBytes(cut, "image/jpeg", 0.88);
    cut.width = 0;
    if (bytes)
      out.push({
        x0: b.x0 / scale,
        y0: b.y0 / scale,
        x1: b.x1 / scale,
        y1: b.y1 / scale,
        bytes,
        ext: "jpeg",
      });
  }
  return out;
}

let worker: TesseractWorker | null = null;
let workerKey = "";

export interface RecognizeJob {
  file: File;
  password: string;
  /** 1-based page numbers. */
  pages: number[];
  languages: string[];
  onLoading(progress: number): void;
  onPage(page: number, index: number): void;
  onText(page: number, ocr: OcrPage | string): void;
  cancelled(): boolean;
}

/** Throws "tesseract-blocked" when the OCR engine cannot be downloaded. */
export async function recognize(job: RecognizeJob): Promise<void> {
  const canvas = document.createElement("canvas");
  try {
    const langs = ocrLanguageParam(job.languages);
    if (!worker || workerKey !== langs) {
      await worker?.terminate().catch(() => undefined);
      worker = null;
      const T = await loadTesseract();
      worker = await T.createWorker(langs, 1, {
        logger: (m) => {
          if (m.status !== "recognizing text") job.onLoading(m.progress);
        },
      });
      workerKey = langs;
    }
    const data = new Uint8Array(await job.file.arrayBuffer());
    const opened = await openPdf(data, inflate, { password: job.password });
    if (!opened.ok || !opened.doc) throw new Error("open");
    for (const [i, n] of job.pages.entries()) {
      if (job.cancelled()) return;
      job.onPage(n, i);
      const page = await renderPage(opened.doc, n - 1, inflate);
      if (!page) continue;
      const vp = pageViewport(page, 1);
      const scale = planOcrScale(vp.width, vp.height).factor;
      await paintPage(canvas, page, scale, true);
      // A canvas carries no resolution; without one Tesseract guesses and complains.
      await worker.setParameters({
        tessedit_pageseg_mode: "3",
        user_defined_dpi: String(Math.max(70, Math.round(72 * scale))),
      });
      const { data: out } = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const text = (out.text ?? "").trim();
      if (!text) continue;
      const lines = ocrLines(out.blocks ?? [], scale);
      if (lines.length === 0) job.onText(n, text);
      else job.onText(n, { lines, pictures: await ocrPictures(canvas, lines, scale) });
    }
  } finally {
    canvas.width = 0;
  }
}
