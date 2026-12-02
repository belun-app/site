/**
 * Crop rectangle geometry: clamping to the image, a centred default crop for an aspect
 * ratio, scaling between display and image pixels, and the output file name.
 */

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropFormat = "jpeg" | "png" | "webp";

export const CROP_FORMATS = [
  { value: "jpeg" as CropFormat, label: "JPEG", mime: "image/jpeg", ext: "jpg" },
  { value: "png" as CropFormat, label: "PNG", mime: "image/png", ext: "png" },
  { value: "webp" as CropFormat, label: "WebP", mime: "image/webp", ext: "webp" },
];

export interface AspectPreset {
  label: string;
  /** width / height, or null for a free-form crop */
  ratio: number | null;
}

export const ASPECT_PRESETS: AspectPreset[] = [
  { label: "Free", ratio: null },
  { label: "1:1", ratio: 1 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "9:16", ratio: 9 / 16 },
];

/** Keep a crop rectangle fully inside the image bounds, never smaller than 1px. */
export function clampCropRect(rect: CropRect, imgWidth: number, imgHeight: number): CropRect {
  if (imgWidth <= 0 || imgHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const width = Math.max(1, Math.min(rect.width, imgWidth));
  const height = Math.max(1, Math.min(rect.height, imgHeight));
  const x = Math.max(0, Math.min(rect.x, imgWidth - width));
  const y = Math.max(0, Math.min(rect.y, imgHeight - height));
  return { x, y, width, height };
}

/**
 * Centered starting crop. With a ratio, the largest rectangle of that ratio
 * that fits the image is centered; without one, 80% of the image is used.
 */
export function getDefaultCrop(
  imgWidth: number,
  imgHeight: number,
  ratio: number | null,
): CropRect {
  if (imgWidth <= 0 || imgHeight <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  if (ratio === null) {
    const width = Math.round(imgWidth * 0.8);
    const height = Math.round(imgHeight * 0.8);
    return clampCropRect(
      {
        x: Math.round((imgWidth - width) / 2),
        y: Math.round((imgHeight - height) / 2),
        width,
        height,
      },
      imgWidth,
      imgHeight,
    );
  }
  let width = imgWidth;
  let height = Math.round(width / ratio);
  if (height > imgHeight) {
    height = imgHeight;
    width = Math.round(height * ratio);
  }
  return clampCropRect(
    {
      x: Math.round((imgWidth - width) / 2),
      y: Math.round((imgHeight - height) / 2),
      width,
      height,
    },
    imgWidth,
    imgHeight,
  );
}

/** Scale a crop rectangle from displayed pixels to the image's natural pixels. */
export function scaleCropRect(rect: CropRect, scaleX: number, scaleY: number): CropRect {
  return {
    x: Math.round(rect.x * scaleX),
    y: Math.round(rect.y * scaleY),
    width: Math.max(1, Math.round(rect.width * scaleX)),
    height: Math.max(1, Math.round(rect.height * scaleY)),
  };
}

export function getCropFilename(originalName: string, width: number, height: number): string {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  return `${base}-crop-${width}x${height}`;
}
