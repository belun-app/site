import {
  HEIC_FORMATS,
  type HeicInfo,
  type HeicOutputFormat,
  type ZipEntry,
  buildZip,
  extractEmbeddedJpeg,
  fitWithin,
  heicFormat,
  heicOutputName,
  isHeicFile,
  megapixels,
  parseHeic,
} from "@belun/tool-engines/image/heic-to-jpg-converter";
import { formatBytes } from "../../lib/bytes";
import { formatInt } from "../../lib/num";
import { countOf } from "../../lib/plural";

/** How the pixels were obtained. */
type DecodeSource = "bitmap" | "decoder" | "img" | "preview";

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  via: DecodeSource;
  release(): void;
}

interface Item {
  file: File;
  info: HeicInfo | null;
  /** Object URL of the small preview thumbnail. */
  thumbUrl: string;
  /** Converted output, regenerated whenever the settings change. */
  blob: Blob | null;
  blobUrl: string;
  outName: string;
  width: number;
  height: number;
  via: DecodeSource | null;
  /** Set when the file could not be decoded at all. */
  failed: boolean;
  scaled: boolean;
}

/**
 * WebCodecs `ImageDecoder` is the second path to try: on Chromium builds whose platform
 * exposes an HEVC still-image decoder it opens HEIC even though `<img>` refuses to.
 * It is not in the DOM typings yet, hence the hand-written shape.
 */
interface ImageDecoderResult {
  image: CanvasImageSource & { displayWidth: number; displayHeight: number; close(): void };
}
interface ImageDecoderLike {
  decode(): Promise<ImageDecoderResult>;
  close(): void;
}
interface ImageDecoderCtor {
  new (init: { data: ArrayBuffer | Uint8Array; type: string }): ImageDecoderLike;
  isTypeSupported(type: string): Promise<boolean>;
}

const THUMB_SIDE = 96;
const DECODE_TYPES = ["image/heic", "image/heif", "image/heic-sequence"];

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const list = container.querySelector<HTMLElement>("[data-list]");
  const rowTemplate = container.querySelector<HTMLTemplateElement>("[data-row-template]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");
  const summaryEl = container.querySelector<HTMLElement>("[data-summary]");
  const detailsEl = container.querySelector<HTMLElement>("[data-details]");
  const detailsBody = container.querySelector<HTMLElement>("[data-details-body]");

  const formatBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-format]")];
  const qualityGroup = container.querySelector<HTMLElement>("[data-quality-group]");
  const qualityRange = container.querySelector<HTMLInputElement>("[data-quality]");
  const qualityLabel = container.querySelector<HTMLElement>("[data-quality-label]");
  const maxSideInput = container.querySelector<HTMLInputElement>("[data-max-side]");
  const addMoreBtn = container.querySelector<HTMLButtonElement>("[data-add-more]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const zipBtn = container.querySelector<HTMLButtonElement>("[data-zip]");

  if (!dropzone || !fileInput || !workspace || !list || !rowTemplate) return;

  const t =
    lang === "ru"
      ? {
          reading: (n: number, total: number) => `Обработка: ${n} из ${total}…`,
          converting: "Пересчёт…",
          ready: (n: number, bytes: string) => `Готово файлов: ${formatInt(n)} · ${bytes}`,
          notImage: (name: string) => `«${name}» не похож на изображение — файл пропущен.`,
          failed: "не удалось раскодировать",
          previewOnly: (w: number, h: number) => `только превью ${w}×${h}`,
          download: "Скачать",
          noDecoder:
            "Этот браузер не умеет раскодировать HEIC: Chrome и Firefox на Windows и Linux обходятся без системного HEVC-декодера. Откройте страницу в Safari на Mac или iPhone — там конвертация работает полностью. Или переключите iPhone: Настройки → Камера → Форматы → «Наиболее совместимый», и снимки будут сразу в JPG.",
          previewNotice:
            "Полный кадр раскодировать не удалось, поэтому взято встроенное превью из контейнера. Разрешение ниже оригинала — для полного качества откройте страницу в Safari.",
          zipped: (n: number) => `Готово, файлов в архиве: ${formatInt(n)}`,
          zipName: "heic-converted.zip",
          notHeic: (name: string) =>
            `«${name}» — не HEIC, файл будет сконвертирован как обычное изображение.`,
          detailsTitle: "Что внутри файла",
          labels: {
            container: "Контейнер",
            codec: "Кодек",
            size: "Размер",
            tiles: "Плитки",
            depth: "Глубина цвета",
            rotation: "Поворот",
            exif: "Метаданные",
            alpha: "Альфа-канал",
            depthMap: "Карта глубины",
            images: "Кадров в файле",
          },
          yes: "есть",
          no: "нет",
          stripped: "EXIF и GPS удалены при конвертации",
          bits: (n: number) => `${n} бит на канал`,
          tilesValue: (r: number, c: number, w: number, h: number) => `${r}×${c} по ${w}×${h} px`,
          single: "один кадр, без плиток",
          degrees: (n: number) => `${n}°`,
          mirrored: ", зеркально",
        }
      : {
          reading: (n: number, total: number) => `Processing ${n} of ${total}…`,
          converting: "Re-encoding…",
          ready: (n: number, bytes: string) => `${countOf(n, "file|files")} ready · ${bytes}`,
          notImage: (name: string) => `"${name}" is not an image file — skipped.`,
          failed: "could not be decoded",
          previewOnly: (w: number, h: number) => `preview only, ${w}×${h}`,
          download: "Download",
          noDecoder:
            "This browser has no HEIC decoder. Chrome and Firefox on Windows and Linux ship without the system HEVC still-image decoder that HEIC needs. Open this page in Safari on a Mac or iPhone and conversion works at full resolution. Alternatively, switch the phone itself: Settings → Camera → Formats → Most Compatible, and new photos are saved as JPG.",
          previewNotice:
            "The full frame could not be decoded, so the embedded preview was pulled out of the container instead. It is smaller than the original — open this page in Safari for full resolution.",
          zipped: (n: number) => `Done — ${countOf(n, "file|files")} in the zip`,
          zipName: "heic-converted.zip",
          notHeic: (name: string) => `"${name}" is not HEIC, converting it as a normal image.`,
          detailsTitle: "What is inside the file",
          labels: {
            container: "Container",
            codec: "Codec",
            size: "Size",
            tiles: "Tiles",
            depth: "Colour depth",
            rotation: "Rotation",
            exif: "Metadata",
            alpha: "Alpha channel",
            depthMap: "Depth map",
            images: "Frames in file",
          },
          yes: "present",
          no: "none",
          stripped: "EXIF and GPS dropped on conversion",
          bits: (n: number) => `${n}-bit per channel`,
          tilesValue: (r: number, c: number, w: number, h: number) => `${r}×${c} of ${w}×${h} px`,
          single: "single frame, not tiled",
          degrees: (n: number) => `${n}°`,
          mirrored: ", mirrored",
        };

  const items: Item[] = [];
  let format: HeicOutputFormat = "jpeg";
  let busy = false;
  let qualityTimer: ReturnType<typeof setTimeout> | null = null;
  let sawPreviewFallback = false;
  let sawNoDecoder = false;

  function setStatus(text: string) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.classList.toggle("hidden", text === "");
  }

  function setError(text: string) {
    if (!errorEl) return;
    errorEl.textContent = text;
    errorEl.classList.toggle("hidden", text === "");
  }

  function setNotice(text: string) {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    noticeEl.classList.toggle("hidden", text === "");
  }

  function quality(): number | undefined {
    const option = heicFormat(format);
    if (!option.supportsQuality) return undefined;
    return Number(qualityRange?.value ?? 90) / 100;
  }

  function maxSide(): number {
    const raw = Number(maxSideInput?.value ?? 0);
    return Number.isFinite(raw) && raw >= 64 ? Math.round(raw) : 0;
  }

  // ---------------------------------------------------------------- decoding

  async function tryCreateImageBitmap(blob: Blob): Promise<Decoded | null> {
    try {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width === 0) {
        bitmap.close();
        return null;
      }
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        via: "bitmap",
        release: () => bitmap.close(),
      };
    } catch {
      return null;
    }
  }

  async function tryImageDecoder(bytes: Uint8Array): Promise<Decoded | null> {
    const ctor = (globalThis as unknown as { ImageDecoder?: ImageDecoderCtor }).ImageDecoder;
    if (!ctor || typeof ctor.isTypeSupported !== "function") return null;
    for (const type of DECODE_TYPES) {
      try {
        if (!(await ctor.isTypeSupported(type))) continue;
        const decoder = new ctor({ data: bytes, type });
        const { image } = await decoder.decode();
        return {
          source: image,
          width: image.displayWidth,
          height: image.displayHeight,
          via: "decoder",
          // The decoder is kept open until the frame has been drawn: closing it first
          // is allowed to invalidate the frame it just handed back.
          release: () => {
            image.close();
            decoder.close();
          },
        };
      } catch {
        // Try the next MIME spelling; some builds accept image/heif but not image/heic.
      }
    }
    return null;
  }

  function tryImgElement(blob: Blob): Promise<Decoded | null> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (!img.naturalWidth) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }
        resolve({
          source: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          via: "img",
          release: () => URL.revokeObjectURL(url),
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  /**
   * Tries every decode path in turn: the normal one, then WebCodecs, then an `<img>`
   * element, then — when the browser genuinely has no HEVC decoder — the JPEG preview
   * that the container itself carries. Only the last one loses resolution.
   */
  async function decode(file: File, bytes: Uint8Array, info: HeicInfo | null) {
    // Windows reports an empty MIME type for .heic files, and `<img>` needs a real one.
    const typed = file.type ? file : new Blob([bytes], { type: "image/heic" });

    const native =
      (await tryCreateImageBitmap(typed)) ??
      (await tryImageDecoder(bytes)) ??
      (await tryImgElement(typed));
    if (native) return native;

    if (info) {
      const jpeg = extractEmbeddedJpeg(bytes, info);
      if (jpeg) {
        const copy = new Uint8Array(jpeg.length);
        copy.set(jpeg);
        const preview = await tryCreateImageBitmap(new Blob([copy], { type: "image/jpeg" }));
        if (preview) return { ...preview, via: "preview" as DecodeSource };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing

  /**
   * The container can ask a viewer to turn the picture (`irot`) or mirror it (`imir`).
   * Native decoders already honour that. An embedded JPEG preview normally does not, so
   * the transform is reapplied — but only when the preview's own aspect ratio shows it is
   * still in storage orientation, otherwise a correctly-oriented preview gets turned twice.
   */
  function needsManualTransform(decoded: Decoded, info: HeicInfo | null): boolean {
    if (decoded.via !== "preview" || !info) return false;
    if (info.rotation !== 90 && info.rotation !== 270)
      return info.rotation === 180 || info.mirrored;
    if (!info.width || !info.height || !decoded.height) return false;
    const stored = info.width / info.height;
    const displayed = info.height / info.width;
    const actual = decoded.width / decoded.height;
    return Math.abs(actual - stored) <= Math.abs(actual - displayed);
  }

  function render(decoded: Decoded, info: HeicInfo | null, longest: number) {
    const transform = needsManualTransform(decoded, info);
    const quarter = transform && (info?.rotation === 90 || info?.rotation === 270);
    const naturalW = quarter ? decoded.height : decoded.width;
    const naturalH = quarter ? decoded.width : decoded.height;

    const limit = longest > 0 ? Math.min(longest, 8192) : undefined;
    const fit = fitWithin(naturalW, naturalH, limit ?? undefined);

    const canvas = document.createElement("canvas");
    canvas.width = fit.width;
    canvas.height = fit.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    if (format === "jpeg") {
      // JPEG has no alpha; without this, transparent pixels come out black.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.imageSmoothingQuality = "high";
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    if (transform) {
      ctx.rotate(((info?.rotation ?? 0) * Math.PI) / 180);
      if (info?.mirrored) ctx.scale(-1, 1);
    }
    const drawW = quarter ? fit.height : fit.width;
    const drawH = quarter ? fit.width : fit.height;
    ctx.drawImage(decoded.source, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    return { canvas, width: fit.width, height: fit.height, scaled: fit.scaled };
  }

  function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
    const option = heicFormat(format);
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), option.mime, quality());
    });
  }

  function thumbnail(canvas: HTMLCanvasElement): string {
    const fit = fitWithin(canvas.width, canvas.height, THUMB_SIDE);
    const small = document.createElement("canvas");
    small.width = fit.width;
    small.height = fit.height;
    const ctx = small.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, fit.width, fit.height);
    }
    return small.toDataURL("image/jpeg", 0.8);
  }

  // ---------------------------------------------------------------- pipeline

  async function convertItem(item: Item, withThumb: boolean): Promise<void> {
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    if (!item.info) item.info = parseHeic(bytes);

    const decoded = await decode(item.file, bytes, item.info);
    if (!decoded) {
      item.failed = true;
      item.via = null;
      sawNoDecoder = true;
      return;
    }

    try {
      const drawn = render(decoded, item.info, maxSide());
      if (!drawn) {
        item.failed = true;
        return;
      }
      const blob = await toBlob(drawn.canvas);
      if (!blob) {
        item.failed = true;
        return;
      }
      if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
      item.blob = blob;
      item.blobUrl = URL.createObjectURL(blob);
      item.outName = uniqueName(item);
      item.width = drawn.width;
      item.height = drawn.height;
      item.scaled = drawn.scaled;
      item.via = decoded.via;
      item.failed = false;
      if (decoded.via === "preview") sawPreviewFallback = true;
      if (withThumb && !item.thumbUrl) item.thumbUrl = thumbnail(drawn.canvas);
    } finally {
      decoded.release();
    }
  }

  /** Two files called IMG_0042.HEIC from different folders must not collide in the zip. */
  function uniqueName(item: Item): string {
    const ext = heicFormat(format).ext;
    const taken = new Set(items.filter((i) => i !== item).map((i) => i.outName));
    let name = heicOutputName(item.file.name, ext);
    let n = 2;
    while (taken.has(name)) {
      name = heicOutputName(item.file.name, ext, String(n));
      n++;
    }
    return name;
  }

  async function reconvertAll() {
    if (busy || items.length === 0) return;
    busy = true;
    setStatus(t.converting);
    for (const item of items) {
      await convertItem(item, true);
    }
    busy = false;
    renderList();
  }

  async function addFiles(files: FileList | File[] | null | undefined) {
    if (!files) return;
    const picked = [...files];
    if (picked.length === 0) return;

    const messages: string[] = [];
    const accepted: File[] = [];
    for (const file of picked) {
      const heic = isHeicFile(file.name, file.type);
      const image = file.type.startsWith("image/");
      if (!heic && !image) {
        messages.push(t.notImage(file.name));
        continue;
      }
      if (!heic) messages.push(t.notHeic(file.name));
      accepted.push(file);
    }
    setError(messages.join(" "));
    if (accepted.length === 0) return;

    dropzone.classList.add("hidden");
    workspace.classList.remove("hidden");

    busy = true;
    let done = 0;
    for (const file of accepted) {
      done++;
      setStatus(t.reading(done, accepted.length));
      const item: Item = {
        file,
        info: null,
        thumbUrl: "",
        blob: null,
        blobUrl: "",
        outName: "",
        width: 0,
        height: 0,
        via: null,
        failed: false,
        scaled: false,
      };
      items.push(item);
      await convertItem(item, true);
      renderList();
    }
    busy = false;
    renderList();
  }

  // ---------------------------------------------------------------- rendering

  function describe(item: Item): string {
    if (item.failed) return t.failed;
    const parts = [`${item.width}×${item.height} px`];
    if (item.blob) parts.push(formatBytes(item.blob.size));
    if (item.via === "preview") parts.push(t.previewOnly(item.width, item.height));
    return parts.join(" · ");
  }

  function renderList() {
    list.innerHTML = "";
    for (const item of items) {
      const node = rowTemplate.content.firstElementChild?.cloneNode(true) as HTMLElement | null;
      if (!node) continue;

      const thumb = node.querySelector<HTMLImageElement>("[data-row-thumb]");
      if (thumb) {
        if (item.thumbUrl) {
          thumb.src = item.thumbUrl;
          thumb.alt = item.file.name;
        } else {
          thumb.classList.add("hidden");
        }
      }
      const nameEl = node.querySelector<HTMLElement>("[data-row-name]");
      if (nameEl) nameEl.textContent = item.file.name;
      const metaEl = node.querySelector<HTMLElement>("[data-row-meta]");
      if (metaEl) {
        metaEl.textContent = describe(item);
        metaEl.classList.toggle("text-red-500", item.failed);
      }
      const link = node.querySelector<HTMLAnchorElement>("[data-row-download]");
      if (link) {
        if (item.blob && item.blobUrl) {
          link.href = item.blobUrl;
          link.download = item.outName;
          link.textContent = t.download;
        } else {
          link.classList.add("hidden");
        }
      }
      const removeBtn = node.querySelector<HTMLButtonElement>("[data-row-remove]");
      removeBtn?.addEventListener("click", () => removeItem(item));
      const infoBtn = node.querySelector<HTMLButtonElement>("[data-row-info]");
      if (infoBtn) {
        if (item.info) infoBtn.addEventListener("click", () => showDetails(item));
        else infoBtn.classList.add("hidden");
      }

      list.appendChild(node);
    }

    const ok = items.filter((i) => i.blob);
    const total = ok.reduce((sum, i) => sum + (i.blob?.size ?? 0), 0);
    if (summaryEl) {
      summaryEl.textContent = ok.length ? t.ready(ok.length, formatBytes(total)) : "";
    }
    if (zipBtn) zipBtn.disabled = ok.length < 2;
    if (!busy) setStatus("");

    if (sawNoDecoder) setNotice(t.noDecoder);
    else if (sawPreviewFallback) setNotice(t.previewNotice);
    else setNotice("");
  }

  function removeItem(item: Item) {
    const index = items.indexOf(item);
    if (index < 0) return;
    if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
    items.splice(index, 1);
    if (items.length === 0) {
      sawNoDecoder = false;
      sawPreviewFallback = false;
      detailsEl?.classList.add("hidden");
      workspace.classList.add("hidden");
      dropzone.classList.remove("hidden");
      setError("");
    }
    renderList();
  }

  function row(label: string, value: string): string {
    const safe = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<div class="flex justify-between gap-4 py-1.5 border-b border-zinc-100 dark:border-zinc-800 last:border-0"><dt class="text-zinc-400">${safe(label)}</dt><dd class="text-right font-medium text-zinc-700 dark:text-zinc-300">${safe(value)}</dd></div>`;
  }

  function showDetails(item: Item) {
    const info = item.info;
    if (!info || !detailsEl || !detailsBody) return;
    const l = t.labels;
    const codec =
      info.codec === "hevc"
        ? "HEVC (H.265)"
        : info.codec === "av1"
          ? "AV1"
          : info.codec === "jpeg"
            ? "JPEG"
            : "—";
    const orientation =
      info.rotation === 0 && !info.mirrored
        ? t.no
        : `${t.degrees(info.rotation)}${info.mirrored ? t.mirrored : ""}`;

    const rows = [
      row(l.container, `${info.brand}${info.tiled ? " (grid)" : ""}`),
      row(l.codec, codec),
      row(
        l.size,
        info.width && info.height
          ? `${info.width}×${info.height} px · ${megapixels(info.width, info.height)} MP`
          : "—",
      ),
      row(
        l.tiles,
        info.tiled && info.tileRows
          ? t.tilesValue(info.tileRows, info.tileColumns, info.tileWidth, info.tileHeight)
          : t.single,
      ),
      row(l.depth, info.bitDepth ? t.bits(info.bitDepth) : "—"),
      row(l.rotation, orientation),
      row(l.images, String(Math.max(1, info.imageCount))),
      row(l.alpha, info.hasAlpha ? t.yes : t.no),
      row(l.depthMap, info.hasDepth ? t.yes : t.no),
      row(l.exif, info.hasExif || info.hasXmp ? t.stripped : t.no),
    ];

    detailsBody.innerHTML = `<p class="mb-2 truncate text-xs text-zinc-400">${item.file.name}</p><dl class="text-sm">${rows.join("")}</dl>`;
    detailsEl.classList.remove("hidden");
  }

  function setFormat(next: HeicOutputFormat) {
    format = next;
    for (const btn of formatBtns) {
      const active = btn.dataset.format === next;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
    qualityGroup?.classList.toggle("hidden", !heicFormat(next).supportsQuality);
    void reconvertAll();
  }

  // ---------------------------------------------------------------- wiring

  dropzone.addEventListener("click", (e) => {
    // The hidden input lives inside the drop zone, so its own click must not bounce back.
    if (e.target === fileInput) return;
    fileInput.click();
  });
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", () => {
    void addFiles(fileInput.files).then(() => {
      fileInput.value = "";
    });
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    void addFiles(e.dataTransfer?.files);
  });
  // Dropping onto the file list once the workspace is open should work too.
  workspace.addEventListener("dragover", (e) => e.preventDefault());
  workspace.addEventListener("drop", (e) => {
    e.preventDefault();
    void addFiles(e.dataTransfer?.files);
  });

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => setFormat(btn.dataset.format as HeicOutputFormat));
  }

  qualityRange?.addEventListener("input", () => {
    if (qualityLabel) qualityLabel.textContent = `${qualityRange.value}%`;
    if (qualityTimer) clearTimeout(qualityTimer);
    qualityTimer = setTimeout(() => void reconvertAll(), 450);
  });

  maxSideInput?.addEventListener("change", () => void reconvertAll());

  addMoreBtn?.addEventListener("click", () => fileInput.click());

  clearBtn?.addEventListener("click", () => {
    for (const item of items) {
      if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
    }
    items.length = 0;
    sawNoDecoder = false;
    sawPreviewFallback = false;
    detailsEl?.classList.add("hidden");
    workspace.classList.add("hidden");
    dropzone.classList.remove("hidden");
    setError("");
    renderList();
  });

  container
    .querySelector<HTMLButtonElement>("[data-details-close]")
    ?.addEventListener("click", () => {
      detailsEl?.classList.add("hidden");
    });

  zipBtn?.addEventListener("click", async () => {
    const entries: ZipEntry[] = [];
    for (const item of items) {
      if (!item.blob) continue;
      entries.push({ name: item.outName, data: new Uint8Array(await item.blob.arrayBuffer()) });
    }
    if (entries.length === 0) return;
    const zip = buildZip(entries);
    const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = t.zipName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(t.zipped(entries.length));
    setTimeout(() => setStatus(""), 3000);
  });

  if (qualityLabel && qualityRange) qualityLabel.textContent = `${qualityRange.value}%`;
  setFormat(format);
  for (const option of HEIC_FORMATS) {
    const btn = formatBtns.find((b) => b.dataset.format === option.value);
    if (btn) btn.textContent = option.label;
  }
}
