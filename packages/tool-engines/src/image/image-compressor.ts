/**
 * Output format choice and size statistics for compressing an image in the browser; the
 * encoding itself is done by a canvas in the caller.
 */

export type CompressibleFormat = "jpeg" | "png" | "webp";

export interface CompressFormatInfo {
  value: CompressibleFormat;
  label: string;
  mime: string;
  ext: string;
  /** Whether the quality parameter has any effect when encoding to this format. */
  lossy: boolean;
}

export const COMPRESS_FORMATS: CompressFormatInfo[] = [
  { value: "jpeg", label: "JPEG", mime: "image/jpeg", ext: "jpg", lossy: true },
  { value: "png", label: "PNG", mime: "image/png", ext: "png", lossy: false },
  { value: "webp", label: "WebP", mime: "image/webp", ext: "webp", lossy: true },
];

export type OutputChoice = "keep" | "jpeg" | "webp";

export interface OutputTarget {
  mime: string;
  ext: string;
  lossy: boolean;
}

/** Map a browser MIME type onto a known compressible format, or null if unrecognised. */
export function detectFormat(mimeType: string): CompressFormatInfo | null {
  const normalised = mimeType.toLowerCase();
  if (normalised === "image/jpg") return COMPRESS_FORMATS[0];
  return COMPRESS_FORMATS.find((f) => f.mime === normalised) ?? null;
}

/** Resolve the encoder MIME, file extension, and lossy flag from the input type and user choice. */
export function resolveOutput(inputMime: string, choice: OutputChoice): OutputTarget {
  if (choice === "jpeg") return { mime: "image/jpeg", ext: "jpg", lossy: true };
  if (choice === "webp") return { mime: "image/webp", ext: "webp", lossy: true };
  const info = detectFormat(inputMime);
  if (info) return { mime: info.mime, ext: info.ext, lossy: info.lossy };
  // Unknown input (e.g. BMP, GIF) — fall back to JPEG so the file still shrinks.
  return { mime: "image/jpeg", ext: "jpg", lossy: true };
}

export interface CompressionResult {
  originalBytes: number;
  compressedBytes: number;
  /** originalBytes − compressedBytes; negative when the output grew. */
  savedBytes: number;
  /** Percentage of the original size removed; negative when the output grew. */
  savedPercent: number;
  smaller: boolean;
}

export function analyzeCompression(
  originalBytes: number,
  compressedBytes: number,
): CompressionResult {
  if (originalBytes <= 0) {
    return {
      originalBytes: Math.max(0, originalBytes),
      compressedBytes: Math.max(0, compressedBytes),
      savedBytes: 0,
      savedPercent: 0,
      smaller: false,
    };
  }
  const savedBytes = originalBytes - compressedBytes;
  const savedPercent = Math.round((savedBytes / originalBytes) * 100);
  return { originalBytes, compressedBytes, savedBytes, savedPercent, smaller: savedBytes > 0 };
}

export function formatBytes(bytes: number): string {
  const abs = Math.abs(bytes);
  if (abs < 1024) return `${bytes} B`;
  if (abs < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getCompressedFilename(originalName: string, ext: string): string {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  return `${base}-compressed.${ext}`;
}
