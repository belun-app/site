/**
 * Aspect-ratio arithmetic and output file names for resizing an image; the resampling itself
 * is done by a canvas in the caller.
 */

export interface ResizeDimensions {
  width: number;
  height: number;
}

export type ResizeFormat = "jpeg" | "png" | "webp";

export const RESIZE_FORMATS = [
  { value: "jpeg" as ResizeFormat, label: "JPEG", mime: "image/jpeg", ext: "jpg" },
  { value: "png" as ResizeFormat, label: "PNG", mime: "image/png", ext: "png" },
  { value: "webp" as ResizeFormat, label: "WebP", mime: "image/webp", ext: "webp" },
];

export function heightFromWidth(newWidth: number, origWidth: number, origHeight: number): number {
  if (!origWidth || !origHeight || !newWidth) return 0;
  return Math.max(1, Math.round((newWidth / origWidth) * origHeight));
}

export function widthFromHeight(newHeight: number, origWidth: number, origHeight: number): number {
  if (!origWidth || !origHeight || !newHeight) return 0;
  return Math.max(1, Math.round((newHeight / origHeight) * origWidth));
}

/**
 * "photo.jpg" -> "photo-800x600.png". With `format` the extension follows the encoded
 * output (the file really is a PNG/WebP/JPEG); without it the original extension is kept.
 */
export function getResizeFilename(
  originalName: string,
  width: number,
  height: number,
  format?: ResizeFormat,
): string {
  const base = originalName.replace(/\.[^.]+$/, "");
  const known = RESIZE_FORMATS.find((f) => f.value === format);
  const ext = known
    ? `.${known.ext}`
    : (originalName.match(/\.[^.]+$/) ?? [".jpg"])[0].toLowerCase();
  return `${base}-${width}x${height}${ext}`;
}
