import type {
  Bitmap,
  BuiltinFace,
  ConvertHost,
  ExtraFont,
  Op,
  OpenedDocx,
  RasterText,
} from "@belun/tool-engines/pdf/word-to-pdf";
import { formatBytes } from "../../lib/bytes";
import { pageLang } from "../../lib/num";
import { countOf } from "../../lib/plural";

type Engine = typeof import("@belun/tool-engines/pdf/word-to-pdf");

/** The engine is loaded with the first file: the page itself stays light. */
let enginePromise: Promise<Engine> | null = null;
const loadEngine = (): Promise<Engine> => {
  enginePromise ??= import("@belun/tool-engines/pdf/word-to-pdf").catch((e) => {
    enginePromise = null;
    throw e;
  });
  return enginePromise;
};

const FONT_URLS = import.meta.glob("./fonts/*.ttf", {
  query: "?url",
  import: "default",
  eager: true,
}) as Record<string, string>;

async function pipeThrough(
  stream: CompressionStream | DecompressionStream,
  data: Uint8Array,
): Promise<Uint8Array> {
  const pump = (async () => {
    const writer = stream.writable.getWriter();
    await writer.write(data as unknown as BufferSource);
    await writer.close();
  })();
  // a damaged stream rejects both ends; the reader's error is the one that counts
  pump.catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

type RasterOp = Extract<Op, { op: "raster" }>;

/** Text no embedded font covers (emoji, Chinese, Arabic) is drawn with the device's own fonts. */
const RASTER_FONTS =
  "'Times New Roman', 'Noto Serif', 'Segoe UI Emoji', 'Apple Color Emoji', serif";
/** Named, or the browser takes the characters of one sentence from different fonts. */
const CJK_FONTS: Record<RasterOp["lang"], string> = {
  "": "",
  zh: "SimSun, 'Songti SC', 'Noto Serif CJK SC', 'Noto Serif SC', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Noto Sans SC', ",
  ja: "'Yu Mincho', 'MS Mincho', 'Hiragino Mincho ProN', 'Noto Serif CJK JP', 'Noto Serif JP', 'Yu Gothic', 'MS Gothic', 'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', ",
  ko: "Batang, AppleMyungjo, 'Noto Serif CJK KR', 'Noto Serif KR', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans CJK KR', 'Noto Sans KR', ",
};
const rasterFont = (
  px: number,
  bold: boolean,
  italic: boolean,
  lang: RasterOp["lang"] = "",
): string =>
  `${italic ? "italic " : ""}${bold ? "700 " : ""}${px}px ${CJK_FONTS[lang]}${RASTER_FONTS}`;
const RASTER_SCALE = 4; // 288 dpi

/** Larger files are refused before they are read into memory. */
const MAX_FILE_BYTES = 200 * 1024 * 1024;

function canvasOf(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  return { canvas, ctx };
}

const measurer = (() => {
  let ctx: CanvasRenderingContext2D | null = null;
  return () => {
    ctx ??= canvasOf(1, 1).ctx;
    return ctx;
  };
})();

function rasterWidth(text: string, size: number, bold: boolean, italic: boolean): number {
  const ctx = measurer();
  ctx.font = rasterFont(100, bold, italic, /[\uac00-\ud7af]/.test(text) ? "ko" : "");
  return (ctx.measureText(text).width * size) / 100;
}

function toBlob(data: Uint8Array, type: string): Blob {
  return new Blob([data as unknown as BlobPart], { type });
}

async function imageSource(
  data: Uint8Array,
  mime: string,
): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void } | null> {
  const blob = toBlob(data, mime);
  if (mime !== "image/svg+xml" && typeof createImageBitmap === "function") {
    try {
      const b = await createImageBitmap(blob);
      return { src: b, w: b.width, h: b.height, done: () => b.close() };
    } catch {
      return null;
    }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
  const w = img.naturalWidth || 600;
  const h = img.naturalHeight || 400;
  return { src: img, w, h, done: () => URL.revokeObjectURL(url) };
}

async function decodeImage(
  data: Uint8Array,
  mime: string,
  maxSide: number,
): Promise<Bitmap | null> {
  const img = await imageSource(data, mime);
  if (!img) return null;
  try {
    const k =
      mime === "image/svg+xml"
        ? maxSide / Math.max(img.w, img.h)
        : Math.min(1, maxSide / Math.max(img.w, img.h));
    const { canvas, ctx } = canvasOf(img.w * k, img.h * k);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img.src, 0, 0, canvas.width, canvas.height);
    const { data: rgba } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width: canvas.width, height: canvas.height, rgba };
  } catch {
    return null;
  } finally {
    img.done();
  }
}

async function encodeJpeg(b: Bitmap): Promise<Uint8Array | null> {
  const { canvas, ctx } = canvasOf(b.width, b.height);
  const pixels = ctx.createImageData(b.width, b.height);
  pixels.data.set(b.rgba);
  ctx.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.88);
  });
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

function paintRaster(ctx: CanvasRenderingContext2D, op: RasterOp, x: number, y: number): void {
  ctx.save();
  ctx.font = rasterFont(op.size, op.bold, op.italic, op.lang);
  ctx.textAlign = "left";
  ctx.direction = op.rtl ? "rtl" : "ltr";
  ctx.fillText(op.text, x, y);
  ctx.restore();
}

async function drawText(op: RasterOp): Promise<RasterText | null> {
  const pad = op.size * 0.2;
  const up = op.size * 1.1;
  const w = op.w + pad * 2;
  const h = op.size * 1.6;
  const { canvas, ctx } = canvasOf(w * RASTER_SCALE, h * RASTER_SCALE);
  ctx.scale(RASTER_SCALE, RASTER_SCALE);
  ctx.fillStyle = `#${op.color}`;
  ctx.textBaseline = "alphabetic";
  paintRaster(ctx, op, pad, up);
  const { data: rgba } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    bitmap: { width: canvas.width, height: canvas.height, rgba },
    dx: -pad,
    dy: -up,
    w: canvas.width / RASTER_SCALE,
    h: canvas.height / RASTER_SCALE,
  };
}

const fontFiles = new Map<BuiltinFace, Promise<Uint8Array | null>>();

function loadBuiltin(face: BuiltinFace): Promise<Uint8Array | null> {
  let p = fontFiles.get(face);
  if (!p) {
    p = fetch(FONT_URLS[`./fonts/${face}.ttf`])
      .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null))
      .catch(() => null)
      .then((data) => {
        if (!data) fontFiles.delete(face); // try again next time
        return data;
      });
    fontFiles.set(face, p);
  }
  return p;
}

const host: ConvertHost = {
  inflate: (d) => pipeThrough(new DecompressionStream("deflate-raw"), d),
  deflate: (d) => pipeThrough(new CompressionStream("deflate"), d),
  decodeImage,
  encodeJpeg,
  drawText,
  loadBuiltin,
  rasterWidth,
};

/* ------------------------------------------------------------------ preview */

const previewFonts = new Map<Uint8Array, Promise<string>>();
let fontSerial = 0;

/** Forgets the preview fonts of documents that are gone. */
async function releasePreviewFonts(): Promise<void> {
  const families = await Promise.all([...previewFonts.values()]);
  previewFonts.clear();
  for (const face of [...document.fonts]) {
    if (families.includes(face.family.replace(/["']/g, ""))) document.fonts.delete(face);
  }
}

/** Registers an embedded font with the page under a private name. */
function previewFamily(data: Uint8Array): Promise<string> {
  let p = previewFonts.get(data);
  if (!p) {
    const family = `w2p-${++fontSerial}`;
    p = new FontFace(family, data as unknown as BufferSource)
      .load()
      .then((f) => {
        document.fonts.add(f);
        return family;
      })
      .catch(() => "serif");
    previewFonts.set(data, p);
  }
  return p;
}

async function paintPage(
  canvas: HTMLCanvasElement,
  opened: OpenedDocx,
  index: number,
  current: () => boolean,
): Promise<void> {
  const page = opened.layout.pages[index];
  const cssWidth = Math.max(280, Math.min(720, canvas.clientWidth || 420));
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const k = (cssWidth * dpr) / page.width;
  const families = new Map<Uint8Array, string>();
  const images = new Map<string, Awaited<ReturnType<typeof imageSource>>>();
  const engine = await loadEngine();
  for (const o of page.ops) {
    if (o.op === "text" && !families.has(o.face.font.data)) {
      families.set(o.face.font.data, await previewFamily(o.face.font.data));
    } else if (o.op === "image" && !images.has(o.image.part)) {
      const data = opened.doc.media.get(o.image.part);
      const mime = data ? engine.imageMime(data) : "";
      images.set(o.image.part, data && mime ? await imageSource(data, mime) : null);
    }
  }
  const release = () => {
    for (const i of images.values()) i?.done();
  };
  if (!current()) return release();
  canvas.width = Math.round(page.width * k);
  canvas.height = Math.round(page.height * k);
  canvas.style.aspectRatio = `${page.width} / ${page.height}`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return release();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(k, k);
  if ("fontKerning" in ctx) ctx.fontKerning = "none";
  ctx.textBaseline = "alphabetic";
  for (const o of page.ops) {
    switch (o.op) {
      case "rect":
        ctx.fillStyle = `#${o.color}`;
        ctx.fillRect(o.x, o.y, o.w, o.h);
        break;
      case "line":
        ctx.strokeStyle = `#${o.color}`;
        ctx.lineWidth = o.width;
        ctx.setLineDash(
          o.dash === "dashed" ? [o.width * 4, o.width * 2] : o.dash === "dotted" ? [1, 1.5] : [],
        );
        ctx.beginPath();
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
        break;
      case "text":
        paintText(ctx, o, families.get(o.face.font.data) ?? "serif");
        break;
      case "raster":
        ctx.fillStyle = `#${o.color}`;
        paintRaster(ctx, o, o.x, o.y);
        break;
      case "image":
        paintImage(ctx, o, images.get(o.image.part) ?? null);
        break;
    }
  }
  release();
}

const RTL_LETTERS = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

function paintText(
  ctx: CanvasRenderingContext2D,
  o: Extract<Op, { op: "text" }>,
  family: string,
): void {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.transform(1, 0, o.face.fakeItalic ? -0.21 : 0, 1, 0, 0);
  ctx.font = `${o.size}px ${family}, serif`;
  ctx.fillStyle = `#${o.color}`;
  ctx.strokeStyle = `#${o.color}`;
  ctx.lineWidth = o.size / 30;
  // word by word at the engine's own positions, so the preview matches the PDF
  const chars = [...o.text];
  let x = 0;
  let word = "";
  let from = 0;
  const flush = () => {
    if (!word) return;
    ctx.save();
    ctx.translate(from, 0);
    ctx.scale(o.scale, 1);
    // the letters are in the order they are seen: the browser must not turn them round again
    const shown = RTL_LETTERS.test(word) ? `\u202d${word}\u202c` : word;
    ctx.fillText(shown, 0, 0);
    if (o.face.fakeBold) ctx.strokeText(shown, 0, 0);
    ctx.restore();
    word = "";
  };
  chars.forEach((c, i) => {
    const adv = o.face.font.advance(o.gids[i]) * o.size * o.scale + o.charSpace;
    if (c === " " || o.charSpace !== 0) flush();
    if (c !== " ") {
      if (!word) from = x;
      word += c;
    }
    x += adv + (c === " " ? o.wordSpace : 0);
  });
  flush();
  ctx.restore();
}

function paintImage(
  ctx: CanvasRenderingContext2D,
  o: Extract<Op, { op: "image" }>,
  img: { src: CanvasImageSource; w: number; h: number } | null,
): void {
  ctx.save();
  if (o.image.rotate) {
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.rotate((o.image.rotate * Math.PI) / 180);
    ctx.translate(-o.x - o.w / 2, -o.y - o.h / 2);
  }
  if (img) {
    const [l, t, r, b] = o.image.crop;
    const sw = img.w * Math.max(0.01, 1 - l - r);
    const sh = img.h * Math.max(0.01, 1 - t - b);
    ctx.drawImage(img.src, img.w * l, img.h * t, sw, sh, o.x, o.y, o.w, o.h);
  } else {
    ctx.strokeStyle = "#b3b3b3";
    ctx.lineWidth = 0.5;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ widget */

interface Item {
  id: number;
  file: File;
  data: Uint8Array;
  opened?: OpenedDocx;
  pdf?: Uint8Array;
  pages: number;
  failedImages: number;
  url?: string;
  busy: boolean;
}

/** Chromium's Local Font Access API; other browsers do not have it. */
interface LocalFont {
  family: string;
  style: string;
  postscriptName: string;
  blob(): Promise<Blob>;
}
type LocalFontQuery = () => Promise<LocalFont[]>;

const fill = (s: string, values: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mount(container: HTMLElement): void {
  const t = JSON.parse(container.dataset.t ?? "{}") as Record<string, string>;
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const fileInput = $<HTMLInputElement>("[data-file-input]");
  const dropZone = $("[data-drop-zone]");
  const statusEl = $("[data-status]");
  const errorsEl = $("[data-errors]");
  const filesEl = $("[data-files]");
  const actionsEl = $("[data-actions]");
  const mergeBtn = $<HTMLButtonElement>("[data-btn-merge]");
  const zipBtn = $<HTMLButtonElement>("[data-btn-zip]");
  const clearBtn = $<HTMLButtonElement>("[data-btn-clear]");
  const detailsEl = $("[data-details]");
  const canvas = $<HTMLCanvasElement>("[data-preview]");
  const pageLabel = $("[data-page-label]");
  const prevBtn = $<HTMLButtonElement>("[data-prev]");
  const nextBtn = $<HTMLButtonElement>("[data-next]");
  const fontsEl = $("[data-fonts]");
  const fontInput = $<HTMLInputElement>("[data-font-input]");
  const localBtn = $<HTMLButtonElement>("[data-btn-local]");
  const fontStatus = $("[data-font-status]");
  const carriedEl = $("[data-carried]");
  const lostEl = $("[data-lost]");
  if (!fileInput || !dropZone || !filesEl || !canvas) return;

  let items: Item[] = [];
  let selected = 0;
  let pageIndex = 0;
  let serial = 0;
  let paintSerial = 0;
  let added: ExtraFont[] = [];
  let queue: Promise<void> = Promise.resolve();
  /** Grows on Clear, so work started before it is dropped. */
  let epoch = 0;

  const setStatus = (text: string) => {
    if (statusEl) statusEl.textContent = text;
  };
  const addError = (text: string) => {
    errorsEl?.append(el("li", "", text));
  };
  const current = (): Item | undefined => items.find((i) => i.id === selected);

  const saveAs = (data: Uint8Array, type: string, name: string) => {
    const url = URL.createObjectURL(toBlob(data, type));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  function errorText(code: string, name: string): string {
    const map: Record<string, string> = {
      empty: "errEmpty",
      notZip: "errNotDocx",
      noDocument: "errNotDocx",
      oldDoc: "errOldDoc",
      encrypted: "errEncrypted",
      otherOffice: "errOther",
      blank: "errBlank",
      tooBig: "errTooBig",
      fonts: "errFonts",
      browser: "errBrowser",
      broken: "errBroken",
      unreadable: "errBroken",
    };
    return fill(t[map[code] ?? "errFailed"] ?? "", { name });
  }

  /** Converts one file; on failure the row goes away and the reason stays. */
  async function convert(item: Item, at: number): Promise<void> {
    item.busy = true;
    renderFiles();
    setStatus(t.reading);
    const drop = (code: string) => {
      if (at !== epoch || !items.includes(item)) return;
      if (item.pdf) {
        // converting again (with another font) failed: the first PDF is still good
        addError(errorText(code, item.file.name));
        return;
      }
      items = items.filter((i) => i !== item);
      if (selected === item.id) select(items[items.length - 1]?.id ?? 0);
      addError(errorText(code, item.file.name));
    };
    try {
      if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") {
        drop("browser");
        return;
      }
      const engine = await loadEngine().catch(() => null);
      if (!engine) {
        drop("fonts");
        return;
      }
      // let the row with its "converting" note show up first
      await new Promise((resolve) => setTimeout(resolve, 0));
      const opened = await engine.openDocx(item.data, host, added);
      if (at !== epoch || !items.includes(item)) return;
      if (!opened.ok) {
        drop(opened.error);
        return;
      }
      const out = await engine.toPdf([opened], host);
      if (at !== epoch || !items.includes(item)) return;
      if (item.url) URL.revokeObjectURL(item.url);
      item.opened = opened;
      item.pdf = out.bytes;
      item.pages = out.pages;
      item.failedImages = out.failedImages;
      item.url = URL.createObjectURL(toBlob(out.bytes, "application/pdf"));
      item.busy = false;
      setStatus(fill(t.doneStatus, { name: item.file.name }));
      if (!selected || !current()?.opened || selected === item.id) select(item.id);
    } catch {
      drop("failed");
    } finally {
      item.busy = false;
      if (at === epoch) {
        if (items.every((i) => !i.busy) && statusEl?.textContent === t.reading) setStatus("");
        renderFiles();
      }
    }
  }

  const enqueue = (item: Item) => {
    const at = epoch;
    queue = queue.then(() =>
      at === epoch && items.includes(item) ? convert(item, at) : undefined,
    );
  };

  async function addFiles(files: File[]): Promise<void> {
    const at = epoch;
    errorsEl?.replaceChildren();
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        addError(errorText("tooBig", file.name));
        continue;
      }
      const data = await file.arrayBuffer().then(
        (b) => new Uint8Array(b),
        () => null,
      );
      if (at !== epoch) return;
      if (!data) {
        addError(errorText("broken", file.name));
        continue;
      }
      const item: Item = { id: ++serial, file, data, pages: 0, failedImages: 0, busy: true };
      items.push(item);
      enqueue(item);
    }
    renderFiles();
  }

  function renderFiles(): void {
    if (!filesEl) return;
    const focused = document.activeElement as HTMLElement | null;
    const focusKey = focused?.dataset.key;
    filesEl.replaceChildren(
      ...items.map((item, i) => {
        const li = el(
          "li",
          `flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3 ${
            item.id === selected && items.length > 1
              ? "border-zinc-900 dark:border-zinc-100"
              : "border-zinc-200 dark:border-zinc-800"
          }`,
        );
        li.dataset.file = String(item.id);
        const info = el("div", "min-w-0 flex-1 basis-full sm:basis-48");
        info.append(
          el("p", "text-sm font-medium break-words", item.file.name),
          el(
            "p",
            "text-xs text-zinc-500 dark:text-zinc-400 tabular-nums",
            item.busy
              ? t.reading
              : `${countOf(item.pages, t.pages)} · ${formatBytes(item.pdf?.length ?? 0)}`,
          ),
        );
        li.append(info);
        const small =
          "inline-flex items-center justify-center min-h-11 sm:min-h-9 px-3 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
        const button = (label: string, key: string, aria: string, run: () => void) => {
          const b = el("button", small, label);
          b.type = "button";
          b.dataset.key = `${key}-${item.id}`;
          b.setAttribute("aria-label", `${aria}: ${item.file.name}`);
          b.addEventListener("click", run);
          return b;
        };
        if (item.url && !item.busy) {
          const a = el(
            "a",
            "inline-flex items-center justify-center min-h-11 sm:min-h-9 px-4 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-300 transition-colors",
            t.download,
          );
          a.href = item.url;
          a.download = item.file.name.replace(/\.(docx|docm|dotx|dotm)$/i, "").trim() || "document";
          a.download += ".pdf";
          a.dataset.download = "";
          a.dataset.key = `dl-${item.id}`;
          li.append(a);
          if (items.length > 1) {
            li.append(button(t.show, "show", t.show, () => select(item.id)));
          }
        }
        if (i > 0) {
          li.append(
            button("↑", "up", t.up, () => {
              items.splice(i, 1);
              items.splice(i - 1, 0, item);
              renderFiles();
            }),
          );
        }
        li.append(
          button("×", "rm", t.remove, () => {
            if (item.url) URL.revokeObjectURL(item.url);
            items = items.filter((x) => x !== item);
            if (selected === item.id) select(items.find((x) => x.opened)?.id ?? 0);
            renderFiles();
            fileInput?.focus();
          }),
        );
        return li;
      }),
    );
    if (focusKey) {
      filesEl.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus();
    }
    const ready = items.filter((i) => i.pdf && !i.busy).length;
    const all = ready > 1 && ready === items.length;
    if (actionsEl) actionsEl.hidden = items.length === 0;
    if (mergeBtn) mergeBtn.hidden = !all;
    if (zipBtn) zipBtn.hidden = !all;
  }

  function select(id: number): void {
    if (id !== selected) pageIndex = 0;
    selected = id;
    renderFiles();
    renderDetails();
  }

  function renderDetails(): void {
    const item = current();
    if (detailsEl) detailsEl.hidden = !item?.opened;
    if (!item?.opened) return;
    const { opened } = item;
    pageIndex = Math.min(pageIndex, opened.layout.pages.length - 1);
    renderPage();

    fontsEl?.replaceChildren(
      ...opened.fonts.map((f) => {
        const tr = el("tr", "border-t border-zinc-200 dark:border-zinc-800 align-top");
        const label: Record<string, string> = {
          embedded: t.matchEmbedded,
          added: t.matchAdded,
          metric: t.matchMetric,
          similar: t.matchSimilar,
          unknown: t.matchUnknown,
        };
        const pct = Math.round(f.width * 100);
        tr.append(
          el("td", "py-1.5 pr-3 font-medium", f.family),
          el("td", "py-1.5", fill(label[f.match] ?? "", { name: f.substitute, pct })),
        );
        tr.dataset.match = f.match;
        return tr;
      }),
    );
    if (localBtn) {
      const missing = opened.fonts.some((f) => f.match !== "embedded" && f.match !== "added");
      localBtn.hidden = !("queryLocalFonts" in window) || !missing;
    }

    const r = opened.doc.report;
    const parts = [
      countOf(r.paragraphs, t.paragraphs),
      ...(["headings", "tables", "images", "lists", "footnotes", "links"] as const)
        .filter((k) => r[k] > 0)
        .map((k) => countOf(r[k], t[k])),
      ...(r.headers ? [t.headers] : []),
    ];
    if (carriedEl) carriedEl.textContent = `${parts.join(", ")}.`;

    const lost = { ...r.lost };
    if (item.failedImages > 0) lost.picture = (lost.picture ?? 0) + item.failedImages;
    const names: Record<string, string> = {
      chart: t.lostChart,
      smartart: t.lostSmartart,
      shape: t.lostShape,
      equation: t.lostEquation,
      ole: t.lostOle,
      watermark: t.lostWatermark,
      picture: t.lostPicture,
      rtl: t.lostRtl,
    };
    const rows = Object.entries(lost).filter(([, n]) => n > 0);
    lostEl?.replaceChildren(
      ...(rows.length > 0
        ? rows.map(([k, n]) => el("li", "", countOf(n, names[k])))
        : [el("li", "", t.lostNone)]),
    );
  }

  function renderPage(): void {
    const item = current();
    if (!item?.opened || !canvas) return;
    const total = item.opened.layout.pages.length;
    const label = fill(t.pageOf, { n: pageIndex + 1, total });
    if (pageLabel) pageLabel.textContent = `${label}. ${t.previewHint}`;
    canvas.setAttribute("aria-label", `${t.preview}: ${label}`);
    if (prevBtn) prevBtn.disabled = pageIndex <= 0;
    if (nextBtn) nextBtn.disabled = pageIndex >= total - 1;
    const me = ++paintSerial;
    void paintPage(canvas, item.opened, pageIndex, () => me === paintSerial).catch(() => {});
  }

  function reconvert(): void {
    for (const item of items) {
      item.busy = true;
      enqueue(item);
    }
    renderFiles();
  }

  async function addFonts(
    files: Array<{ name: string; data: Uint8Array; ps?: string }>,
    at = epoch,
  ): Promise<void> {
    const engine = await loadEngine().catch(() => null);
    if (at !== epoch) return;
    if (!engine) {
      addError(t.errFonts);
      return;
    }
    const ok: string[] = [];
    const bad: string[] = [];
    for (const f of files) {
      const font = engine.readAddedFont(f.data, f.ps);
      if (!font) {
        bad.push(fill(t.fontBad, { name: f.name }));
        continue;
      }
      added = added.filter(
        (a) => a.family !== font.family || a.bold !== font.bold || a.italic !== font.italic,
      );
      added.push(font);
      ok.push(font.family);
    }
    const names = [...new Set(ok)].join(", ");
    if (fontStatus) {
      fontStatus.textContent = [names ? fill(t.fontAdded, { name: names }) : "", ...bad]
        .filter(Boolean)
        .join(" ");
    }
    if (ok.length > 0) reconvert();
  }

  async function useLocalFonts(): Promise<void> {
    const query = (window as unknown as { queryLocalFonts?: LocalFontQuery }).queryLocalFonts;
    const opened = current()?.opened;
    if (!query || !opened) return;
    const at = epoch;
    let list: LocalFont[];
    try {
      list = await query.call(window);
    } catch {
      if (fontStatus) fontStatus.textContent = t.localDenied;
      return;
    }
    const wanted = new Set(
      items.flatMap((i) => i.opened?.fonts ?? []).map((f) => f.family.toLowerCase()),
    );
    // regular, bold, italic and bold italic; not every width and weight of the family
    const hits = list.filter(
      (f) =>
        wanted.has(f.family.toLowerCase()) &&
        /^(regular|normal|roman|book|bold|italic|oblique|bold italic|bold oblique)$/i.test(f.style),
    );
    if (hits.length === 0) {
      if (fontStatus) fontStatus.textContent = t.localNone;
      return;
    }
    const files: Array<{ name: string; data: Uint8Array; ps: string }> = [];
    for (const f of hits.slice(0, 40)) {
      try {
        const data = new Uint8Array(await (await f.blob()).arrayBuffer());
        files.push({ name: f.family, data, ps: f.postscriptName });
      } catch {
        // one unreadable file does not stop the rest
      }
    }
    await addFonts(files, at);
  }

  function clear(): void {
    epoch++;
    for (const i of items) if (i.url) URL.revokeObjectURL(i.url);
    items = [];
    added = [];
    void releasePreviewFonts();
    selected = 0;
    pageIndex = 0;
    errorsEl?.replaceChildren();
    if (fontStatus) fontStatus.textContent = "";
    setStatus("");
    renderFiles();
    renderDetails();
    fileInput?.focus();
  }

  fileInput.addEventListener("change", () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = "";
    if (files.length > 0) void addFiles(files);
  });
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
    const files = [...((event as DragEvent).dataTransfer?.files ?? [])];
    if (files.length > 0) void addFiles(files);
  });
  fontInput?.addEventListener("change", () => {
    const files = [...(fontInput.files ?? [])];
    fontInput.value = "";
    const at = epoch;
    void Promise.all(
      files.map(async (f) => ({
        name: f.name,
        // a file that cannot be read is reported as not a font
        data: await f.arrayBuffer().then(
          (b) => new Uint8Array(b),
          () => new Uint8Array(),
        ),
      })),
    ).then((list) => addFonts(list, at));
  });
  localBtn?.addEventListener("click", () => void useLocalFonts());
  clearBtn?.addEventListener("click", clear);
  prevBtn?.addEventListener("click", () => {
    pageIndex = Math.max(0, pageIndex - 1);
    renderPage();
  });
  nextBtn?.addEventListener("click", () => {
    const total = current()?.opened?.layout.pages.length ?? 1;
    pageIndex = Math.min(pageIndex + 1, total - 1);
    renderPage();
  });
  mergeBtn?.addEventListener("click", async () => {
    const opened = items.flatMap((i) => (i.opened ? [i.opened] : []));
    try {
      const engine = await loadEngine();
      const out = await engine.toPdf(opened, host);
      saveAs(out.bytes, "application/pdf", t.mergeName);
    } catch {
      addError(errorText("failed", t.mergeName));
    }
  });
  zipBtn?.addEventListener("click", async () => {
    const engine = await loadEngine().catch(() => null);
    if (!engine) return;
    const zip = engine.buildZip(
      items.flatMap((i) => (i.pdf ? [{ name: engine.pdfName(i.file.name), data: i.pdf }] : [])),
    );
    saveAs(zip, "application/zip", t.zipName);
  });

  let resizeTimer = 0;
  let lastWidth = canvas.clientWidth;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (canvas.clientWidth === lastWidth) return;
      lastWidth = canvas.clientWidth;
      renderPage();
    }, 200);
  });
  container.dataset.lang = pageLang();
}
