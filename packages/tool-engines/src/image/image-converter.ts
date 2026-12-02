/**
 * Output formats (JPEG, PNG, WebP, AVIF), input checks and output file names for converting
 * images in the browser; the decoding and encoding itself is done by a canvas in the caller.
 */

export type OutputFormat = "jpeg" | "png" | "webp" | "avif";

export interface FormatOption {
  value: OutputFormat;
  label: string;
  mime: string;
  ext: string;
  supportsQuality: boolean;
  /** The format can store transparency; when false the canvas gets a white matte first. */
  alpha: boolean;
  /** Every browser's canvas encodes it; the others must be probed before they are offered. */
  universal: boolean;
}

export const FORMAT_OPTIONS: FormatOption[] = [
  {
    value: "jpeg",
    label: "JPEG",
    mime: "image/jpeg",
    ext: "jpg",
    supportsQuality: true,
    alpha: false,
    universal: true,
  },
  {
    value: "png",
    label: "PNG",
    mime: "image/png",
    ext: "png",
    supportsQuality: false,
    alpha: true,
    universal: true,
  },
  {
    value: "webp",
    label: "WebP",
    mime: "image/webp",
    ext: "webp",
    supportsQuality: true,
    alpha: true,
    universal: false,
  },
  {
    value: "avif",
    label: "AVIF",
    mime: "image/avif",
    ext: "avif",
    supportsQuality: true,
    alpha: true,
    universal: false,
  },
];

export const DEFAULT_QUALITY = 85;

export function formatOption(format: string): FormatOption {
  return FORMAT_OPTIONS.find((f) => f.value === format) ?? FORMAT_OPTIONS[0];
}

/**
 * A canvas asked for a format it cannot encode does not fail: per the HTML standard it
 * falls back to PNG. The blob is only the requested format when its type says so.
 */
export function isEncodedAs(format: OutputFormat, blobType: string | null | undefined): boolean {
  return (blobType ?? "").toLowerCase() === formatOption(format).mime;
}

export function getOutputFilename(originalName: string, format: OutputFormat): string {
  // ".png" has no base name; fall back to "image" like the compressor and cropper do.
  const base = originalName.replace(/\.[^.]+$/, "").trim() || "image";
  return `${base}.${formatOption(format).ext}`;
}

/** Two files called photo.png from different folders must not collide in the ZIP. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  const taken = new Set(names.map((n) => n.toLowerCase()));
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let n = count + 1;
    let candidate = `${stem} (${n})${ext}`;
    while (taken.has(candidate.toLowerCase())) {
      n++;
      candidate = `${stem} (${n})${ext}`;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

const HEIC_RE = /\.(heic|heif|hif|heics|heifs|avci)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|jfif|png|apng|webp|gif|bmp|avif|ico|svg)$/i;

export type InputKind = "image" | "heic" | "not-image";

/**
 * What the page can do with a picked file. Browsers outside Safari cannot decode HEIC, and
 * Windows reports an empty MIME type for it (and sometimes for AVIF), so the name decides
 * when the type is missing.
 */
export function classifyInput(name: string, mimeType = ""): InputKind {
  const type = mimeType.toLowerCase();
  if (HEIC_RE.test(name) || type === "image/heic" || type === "image/heif") return "heic";
  if (type.startsWith("image/")) return "image";
  if (!type && IMAGE_EXT_RE.test(name)) return "image";
  return "not-image";
}
