import {
  CALL_PROFILES,
  type CallProfile,
  FPS_BANDS,
  LIGHT_BANDS,
  type LightBand,
  NOISE_BANDS,
  type NoiseBand,
  SCAN_SIZES,
  USB2_ISO_BITS,
  analyzeVideoStream,
  callCompression,
  classifyFps,
  classifyLight,
  classifyNoise,
  rawVideoBits,
  usb2MaxFps,
} from "@belun/tool-engines/system/webcam-test";

/**
 * Reference tables for the webcam-test pages, computed by the same engine that prints the
 * readings and the verdict, so a row always carries the label the tool shows.
 */

export interface ResolutionRow {
  key: string;
  resolution: string;
  label: string;
  ratio: string;
  megapixels: number;
  /** Uncompressed YUY2 frames per second that fit into USB 2.0 */
  usb2Fps: number;
}

export const RESOLUTION_ROWS: ResolutionRow[] = SCAN_SIZES.map(({ width, height }) => {
  const info = analyzeVideoStream({ width, height });
  return {
    key: `${width}x${height}`,
    resolution: info.resolution,
    label: info.resolutionLabel,
    ratio: info.aspectRatio,
    megapixels: info.megapixels,
    usb2Fps: usb2MaxFps(width, height),
  };
});

/** The row of one size; the build fails when the copy names a size the scan does not try. */
export function resolutionRow(key: string): ResolutionRow {
  const row = RESOLUTION_ROWS.find((r) => r.key === key);
  if (!row) throw new Error(`webcam-tables: no ${key} in SCAN_SIZES`);
  return row;
}

/** Usable USB 2.0 camera bandwidth and raw Full HD at 30 fps, Mbit/s. */
export const USB2_MBIT = Math.round(USB2_ISO_BITS / 1e6);
export const RAW_FULL_HD_MBIT = Math.round(rawVideoBits(1920, 1080, 30) / 1e6);

export interface BandRow<Id extends string> {
  id: Id;
  min: number;
  /** Exclusive upper bound; null for the open top band */
  below: number | null;
}

function bandRows<Id extends string>(bands: readonly { id: Id; min: number }[]): BandRow<Id>[] {
  const ascending = [...bands].sort((a, b) => a.min - b.min);
  return ascending.map((band, i) => ({ ...band, below: ascending[i + 1]?.min ?? null }));
}

/** Frame-rate bands, best first. */
export const FPS_ROWS = bandRows(FPS_BANDS).reverse();
/** Light bands, darkest first. */
export const LIGHT_ROWS = bandRows(LIGHT_BANDS);
/** Noise bands, cleanest first. */
export const NOISE_ROWS = bandRows(NOISE_BANDS);

/** Band names: the tiles and the tables print the same words. */
export const LIGHT_NAMES: Record<"en" | "ru", Record<LightBand["id"], string>> = {
  en: { none: "Black", dark: "Dark", dim: "Dim", good: "Good", bright: "Too bright" },
  ru: { none: "Черно", dark: "Темно", dim: "Сумрак", good: "Хорошо", bright: "Пересвет" },
};
export const NOISE_NAMES: Record<"en" | "ru", Record<NoiseBand["id"], string>> = {
  en: { low: "Low", visible: "Visible", strong: "Strong" },
  ru: { low: "Мало", visible: "Заметно", strong: "Сильно" },
};

// A band and the classifier must not drift apart.
for (const row of FPS_ROWS)
  if (classifyFps(row.min || 1) !== row.id) throw new Error(`webcam-tables: fps band ${row.id}`);
for (const row of LIGHT_ROWS)
  if (classifyLight(row.min) !== row.id) throw new Error(`webcam-tables: light band ${row.id}`);

for (const row of NOISE_ROWS)
  if (classifyNoise(row.min) !== row.id) throw new Error(`webcam-tables: noise band ${row.id}`);

export interface CallRow extends CallProfile {
  /** 16:9 frame of the profile */
  resolution: string;
  /** Uncompressed 30 fps video of that frame, Mbit/s */
  rawMbit: number;
  /** How many times smaller the call makes it */
  times: number;
}

/** The call preview profiles, smallest first. */
export const CALL_ROWS: CallRow[] = CALL_PROFILES.map((profile) => {
  const height = profile.lines;
  // 240p at 16:9 is 426 pixels wide: encoders take even sides.
  const width = Math.floor((height * 16) / 9 / 2) * 2;
  return {
    ...profile,
    resolution: `${width} × ${height}`,
    rawMbit: Math.round(rawVideoBits(width, height, 30) / 1e6),
    times: callCompression(width, height, 30, profile.kbps),
  };
});

/** Longest exposure a frame rate leaves, ms: a frame cannot be exposed longer than it lasts. */
export function frameMs(fps: number): number {
  return Math.round(1000 / fps);
}
