import {
  BARCODE_FONT,
  CAPTION_FONT,
  type Drawing,
  type TextMask,
  isLatin1,
  withPngDpi,
} from "@belun/tool-engines/utility/barcode-generator";

/** Paints a drawing onto a canvas, `zoom` canvas pixels per dot. */
export function toCanvas(
  d: Drawing,
  options: { color: string; background: string | null; zoom: number },
): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = d.width * options.zoom;
  canvas.height = d.height * options.zoom;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = options.color;
  const z = options.zoom;
  for (const r of d.rects) ctx.fillRect(r.x * z, r.y * z, r.w * z, r.h * z);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const t of d.texts) {
    ctx.font = `${t.size * z}px ${t.kind === "caption" ? CAPTION_FONT : BARCODE_FONT}`;
    ctx.fillText(t.text, t.x * z, t.y * z, t.kind === "digit" ? undefined : (d.width - 4) * z);
  }
  return canvas;
}

/** PNG bytes; with `dpi` the file carries its print resolution. Null when the browser gives up. */
export async function toPng(
  d: Drawing,
  options: { color: string; background: string | null; zoom: number; dpi?: number },
): Promise<Uint8Array | null> {
  const canvas = toCanvas(d, options);
  if (!canvas) return null;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return options.dpi ? withPngDpi(bytes, options.dpi) : bytes;
}

/** Texts a PDF's built-in fonts lack (Cyrillic captions…) as 1-bit pictures. */
export function textMasks(drawings: Drawing[]): Map<string, TextMask> {
  const masks = new Map<string, TextMask>();
  const em = 64;
  for (const d of drawings) {
    for (const t of d.texts) {
      if (isLatin1(t.text) || masks.has(t.text)) continue;
      const canvas = document.createElement("canvas");
      let ctx = canvas.getContext("2d");
      if (!ctx) continue;
      const font = `${em}px ${t.kind === "caption" ? CAPTION_FONT : BARCODE_FONT}`;
      ctx.font = font;
      canvas.width = Math.max(1, Math.ceil(ctx.measureText(t.text).width) + 4);
      canvas.height = Math.ceil(em * 1.35);
      ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.font = font;
      ctx.fillStyle = "#000";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(t.text, 2, em);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const stride = Math.ceil(width / 8);
      const bits = new Uint8Array(stride * height);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if (data[(y * width + x) * 4 + 3] > 127) bits[y * stride + (x >> 3)] |= 128 >> (x & 7);
      masks.set(t.text, { width, height, baseline: em, em, bits });
    }
  }
  return masks;
}

/** Saves a blob as a file. The URL lives long enough for iOS Safari to read it. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function saveBytes(bytes: Uint8Array, name: string, type: string): void {
  saveBlob(new Blob([bytes as BlobPart], { type }), name);
}

/** Prints one SVG at its real size from a hidden frame. */
export function printSvg(svg: string): void {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  if (!win) {
    frame.remove();
    return;
  }
  win.document.open();
  win.document.write(
    `<!doctype html><title> </title><style>@page{margin:10mm}body{margin:0}</style>${svg}`,
  );
  win.document.close();
  win.addEventListener("afterprint", () => frame.remove());
  setTimeout(() => {
    win.focus();
    win.print();
  }, 50);
  setTimeout(() => frame.remove(), 120_000);
}
