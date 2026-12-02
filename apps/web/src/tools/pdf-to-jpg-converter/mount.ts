import {
  type ImageSource,
  type PathCmd,
  type PdfDocument,
  type RenderedPage,
  buildZip,
  openPdf,
  pageFileName,
  pageViewport,
  renderPage,
} from "@belun/tool-engines/pdf/pdf-to-jpg";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";

const MAX_PAGES = 100;

function tracePath(ctx: CanvasRenderingContext2D, cmds: PathCmd[]): void {
  ctx.beginPath();
  for (const cmd of cmds) {
    if (cmd.c === "m") ctx.moveTo(cmd.p[0], cmd.p[1]);
    else if (cmd.c === "l") ctx.lineTo(cmd.p[0], cmd.p[1]);
    else if (cmd.c === "b")
      ctx.bezierCurveTo(cmd.p[0], cmd.p[1], cmd.p[2], cmd.p[3], cmd.p[4], cmd.p[5]);
    else ctx.closePath();
  }
}

const CAPS: CanvasLineCap[] = ["butt", "round", "square"];
const JOINS: CanvasLineJoin[] = ["miter", "round", "bevel"];

/** Turns a decoded image into something drawImage accepts, compositing alpha where needed. */
async function toDrawable(image: ImageSource): Promise<CanvasImageSource | null> {
  if (image.kind === "jpeg") {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(
        new Blob([image.bytes as unknown as BlobPart], { type: "image/jpeg" }),
      );
    } catch {
      return null;
    }
    if (!image.alpha) return bitmap;

    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return bitmap;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { width: aw, height: ah, data: alpha } = image.alpha;
    for (let y = 0; y < canvas.height; y++) {
      const ay = Math.min(ah - 1, Math.floor((y * ah) / canvas.height));
      for (let x = 0; x < canvas.width; x++) {
        const ax = Math.min(aw - 1, Math.floor((x * aw) / canvas.width));
        data.data[(y * canvas.width + x) * 4 + 3] = alpha[ay * aw + ax];
      }
    }
    ctx.putImageData(data, 0, 0);
    bitmap.close();
    return canvas;
  }

  if (image.kind === "rgba") {
    const data = new ImageData(
      new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.length),
      image.width,
      image.height,
    );
    try {
      return await createImageBitmap(data);
    } catch {
      return null;
    }
  }

  // Stencil mask: paint the current fill colour through the 1-bit shape.
  const match = image.color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  const r = match ? Number(match[1]) : 0;
  const g = match ? Number(match[2]) : 0;
  const b = match ? Number(match[3]) : 0;
  const pixels = new Uint8ClampedArray(image.width * image.height * 4);
  for (let i = 0; i < image.bits.length; i++) {
    const at = i * 4;
    pixels[at] = r;
    pixels[at + 1] = g;
    pixels[at + 2] = b;
    pixels[at + 3] = image.bits[i] ? 255 : 0;
  }
  try {
    return await createImageBitmap(new ImageData(pixels, image.width, image.height));
  } catch {
    return null;
  }
}

/** Replays a rendered page onto a canvas. Shared with the page reorder tool's thumbnails. */
export async function paintPage(
  canvas: HTMLCanvasElement,
  page: RenderedPage,
  scale: number,
  opaque: boolean,
): Promise<void> {
  const viewport = pageViewport(page, scale);
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (opaque) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const base = viewport.transform;
  const reset = () => ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
  reset();
  ctx.lineJoin = "miter";
  ctx.miterLimit = 10;

  let depth = 0;

  for (const op of page.ops) {
    switch (op.t) {
      case "save":
        ctx.save();
        depth++;
        break;
      case "restore":
        // Stray Q operators are common; never unwind past our own baseline.
        if (depth > 0) {
          ctx.restore();
          depth--;
        }
        break;
      case "clip":
        tracePath(ctx, op.path);
        ctx.clip(op.evenOdd ? "evenodd" : "nonzero");
        break;
      case "fill":
        ctx.globalAlpha = op.alpha;
        ctx.fillStyle = op.color;
        tracePath(ctx, op.path);
        ctx.fill(op.evenOdd ? "evenodd" : "nonzero");
        ctx.globalAlpha = 1;
        break;
      case "stroke":
        ctx.globalAlpha = op.alpha;
        ctx.strokeStyle = op.color;
        ctx.lineWidth = op.width;
        ctx.lineCap = CAPS[op.cap] ?? "butt";
        ctx.lineJoin = JOINS[op.join] ?? "miter";
        ctx.setLineDash(op.dash);
        ctx.lineDashOffset = op.dashPhase;
        tracePath(ctx, op.path);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        break;
      case "text": {
        ctx.save();
        ctx.transform(op.m[0], op.m[1], op.m[2], op.m[3], op.m[4], op.m[5]);
        // A 100px reference size keeps the browser off its hinting fast paths; the real
        // size arrives through the per-glyph scale, which also undoes the page's y flip.
        ctx.font = `${op.style} ${op.weight} 100px ${op.family}`;
        ctx.textBaseline = "alphabetic";
        ctx.globalAlpha = op.alpha;
        if (op.fill) ctx.fillStyle = op.fill;
        if (op.stroke) ctx.strokeStyle = op.stroke;
        for (const glyph of op.glyphs) {
          ctx.save();
          ctx.translate(glyph.x, op.rise);
          ctx.scale((op.size * op.hScale) / 100, -op.size / 100);
          if (op.fill) ctx.fillText(glyph.c, 0, 0);
          if (op.stroke) {
            ctx.lineWidth = 100 / Math.max(op.size, 0.001);
            ctx.strokeText(glyph.c, 0, 0);
          }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
        break;
      }
      case "image": {
        const drawable = await toDrawable(op.image);
        if (!drawable) break;
        const w = "width" in drawable ? Number(drawable.width) : 1;
        const h = "height" in drawable ? Number(drawable.height) : 1;
        ctx.save();
        ctx.transform(op.m[0], op.m[1], op.m[2], op.m[3], op.m[4], op.m[5]);
        ctx.transform(1 / w, 0, 0, -1 / h, 0, 1);
        ctx.globalAlpha = op.alpha;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(drawable, 0, 0);
        ctx.globalAlpha = 1;
        ctx.restore();
        if ("close" in drawable && typeof drawable.close === "function") drawable.close();
        break;
      }
    }
  }

  while (depth > 0) {
    ctx.restore();
    depth--;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))),
      type,
      quality,
    );
  });
}

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const optionsEl = container.querySelector<HTMLElement>("[data-options]");
  const formatEl = container.querySelector<HTMLSelectElement>("[data-format]");
  const dpiEl = container.querySelector<HTMLSelectElement>("[data-dpi]");
  const qualityEl = container.querySelector<HTMLInputElement>("[data-quality]");
  const qualityValueEl = container.querySelector<HTMLElement>("[data-quality-value]");
  const qualityRow = container.querySelector<HTMLElement>("[data-quality-row]");
  const convertBtn = container.querySelector<HTMLButtonElement>("[data-btn-convert]");
  const zipBtn = container.querySelector<HTMLAnchorElement>("[data-btn-zip]");
  const resultsEl = container.querySelector<HTMLElement>("[data-results]");

  if (!dropZone) return;

  const t = {
    reading: dropZone.dataset.readingText ?? "Reading PDF…",
    rendering: dropZone.dataset.renderingText ?? "Rendering page",
    of: dropZone.dataset.ofText ?? "of",
    notPdf: dropZone.dataset.notPdfText ?? "Please choose a PDF file.",
    loaded: dropZone.dataset.loadedText ?? "pages ready to convert",
    page: dropZone.dataset.pageText ?? "Page",
    download: dropZone.dataset.downloadText ?? "Download",
    failed: dropZone.dataset.failedText ?? "Could not read this PDF.",
    capped: dropZone.dataset.cappedText ?? "Only the first 100 pages are converted.",
    done: dropZone.dataset.doneText ?? "Done",
    damaged:
      dropZone.dataset.damagedText ??
      "Part of the content is damaged and missing from the pictures of pages:",
    blankWarning:
      dropZone.dataset.blankText ??
      "Some pages came out blank — they may use an image format the browser cannot decode.",
  };

  let doc: PdfDocument | null = null;
  let pageCount = 0;
  let baseName = "document";
  let busy = false;
  const urls: string[] = [];

  function setStatus(message: string, tone: "info" | "error" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = message
      ? `text-sm ${tone === "error" ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`
      : "";
  }

  function releaseUrls() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls.length = 0;
  }

  function clearResults() {
    releaseUrls();
    if (resultsEl) resultsEl.textContent = "";
    zipBtn?.classList.add("hidden");
  }

  function syncQualityRow() {
    const isJpeg = (formatEl?.value ?? "jpeg") === "jpeg";
    qualityRow?.classList.toggle("hidden", !isJpeg);
    if (qualityValueEl && qualityEl) qualityValueEl.textContent = `${qualityEl.value}%`;
  }

  async function load(file: File) {
    if (busy) return;
    if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
      setStatus(t.notPdf, "error");
      return;
    }

    busy = true;
    clearResults();
    setStatus(t.reading);
    baseName = file.name.replace(/\.pdf$/i, "") || "document";

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await openPdf(bytes, inflate);
      busy = false;
      if (!result.ok || !result.doc) {
        doc = null;
        optionsEl?.classList.add("hidden");
        setStatus(result.error ?? t.failed, "error");
        return;
      }
      doc = result.doc;
      pageCount = result.pageCount;
      optionsEl?.classList.remove("hidden");
      setStatus(`${pageCount} ${t.loaded}${pageCount > MAX_PAGES ? ` — ${t.capped}` : ""}`);
    } catch {
      busy = false;
      doc = null;
      setStatus(t.failed, "error");
    }
  }

  async function convert() {
    if (!doc || busy) return;
    busy = true;
    if (convertBtn) convertBtn.disabled = true;
    clearResults();

    const format = formatEl?.value === "png" ? "png" : "jpeg";
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const extension = format === "png" ? "png" : "jpg";
    const quality = Math.min(1, Math.max(0.3, Number(qualityEl?.value ?? 85) / 100));
    const scale = Math.max(0.5, Number(dpiEl?.value ?? 150) / 72);

    const total = Math.min(pageCount, MAX_PAGES);
    const blobs: Array<{ name: string; blob: Blob }> = [];
    let blankPages = 0;
    const damaged: number[] = [];

    for (let i = 0; i < total; i++) {
      setStatus(`${t.rendering} ${i + 1} ${t.of} ${total}…`);
      // Yield so the status text repaints between pages.
      await new Promise((resolve) => setTimeout(resolve, 0));

      const page = await renderPage(doc, i, inflate);
      if (!page) continue;
      if (page.blank) blankPages++;
      if (page.lostParts > 0) damaged.push(i + 1);

      const canvas = document.createElement("canvas");
      await paintPage(canvas, page, scale, format === "jpeg");

      let blob: Blob;
      try {
        blob = await canvasToBlob(canvas, mime, quality);
      } catch {
        continue;
      }

      const name = pageFileName(baseName, i, total, extension);
      blobs.push({ name, blob });

      const url = URL.createObjectURL(blob);
      urls.push(url);

      const card = document.createElement("div");
      card.className =
        "rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900";
      const thumb = document.createElement("img");
      thumb.src = url;
      thumb.alt = `${t.page} ${i + 1}`;
      thumb.loading = "lazy";
      thumb.className = "w-full h-auto block bg-white";
      const bar = document.createElement("div");
      bar.className = "flex items-center justify-between gap-2 px-3 py-2 text-xs";
      const label = document.createElement("span");
      label.className = "text-zinc-500 dark:text-zinc-400";
      label.textContent = `${t.page} ${i + 1} · ${formatBytes(blob.size)}`;
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.textContent = t.download;
      link.className =
        "font-medium rounded-lg px-3 py-1 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-300 transition-colors";
      bar.append(label, link);
      card.append(thumb, bar);
      resultsEl?.append(card);
    }

    if (blobs.length > 1 && zipBtn) {
      const entries = await Promise.all(
        blobs.map(async (item) => ({
          name: item.name,
          data: new Uint8Array(await item.blob.arrayBuffer()),
        })),
      );
      const zip = buildZip(entries);
      const zipUrl = URL.createObjectURL(
        new Blob([zip as unknown as BlobPart], { type: "application/zip" }),
      );
      urls.push(zipUrl);
      zipBtn.href = zipUrl;
      zipBtn.download = `${baseName}-pages.zip`;
      zipBtn.classList.remove("hidden");
    }

    busy = false;
    if (convertBtn) convertBtn.disabled = false;
    if (damaged.length > 0) setStatus(`${t.damaged} ${damaged.join(", ")}`, "error");
    else if (blankPages > 0 && blankPages === blobs.length) setStatus(t.blankWarning, "error");
    else setStatus(`${t.done}: ${blobs.length}/${total}`);
  }

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void load(file);
    fileInput.value = "";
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
    const file = (event as DragEvent).dataTransfer?.files?.[0];
    if (file) void load(file);
  });

  formatEl?.addEventListener("change", syncQualityRow);
  qualityEl?.addEventListener("input", syncQualityRow);
  convertBtn?.addEventListener("click", () => void convert());

  syncQualityRow();
}
