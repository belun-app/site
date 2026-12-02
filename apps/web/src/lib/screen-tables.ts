import {
  APPLE_SCREENS,
  type AppleScreen,
  RESOLUTIONS,
  cssSize,
  iphonePrivateSize,
  physicalSize,
  realResolution,
  resolutionName,
  simplifyAspectRatio,
  tierCheck,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";

/**
 * Reference tables of the screen-resolution pages, computed by the engine that reads the
 * visitor's screen, so a row and the widget never disagree.
 */

export const size = (w: number, h: number): string => `${w} × ${h}`;

export interface NameRow {
  key: string;
  size: string;
  name: string;
  ratio: string;
  megapixels: number;
  /** Pixels as a percentage of 1920 × 1080 */
  ofFullHd: number;
}

export const NAME_ROWS: NameRow[] = RESOLUTIONS.map(({ w, h, name }) => {
  const fullHd = tierCheck(w, h).find((t) => t.id === "1080p");
  if (!fullHd) throw new Error("screen-tables: no 1080p tier");
  return {
    key: `${w}x${h}`,
    size: size(w, h),
    name,
    ratio: simplifyAspectRatio(w, h),
    megapixels: Math.round((w * h) / 100_000) / 10,
    ofFullHd: fullHd.percent,
  };
});

/** Windows scale steps of the scale table. */
export const SCALES = [1, 1.25, 1.5, 1.75, 2] as const;

const SCALE_PANELS = [
  [1366, 768],
  [1920, 1080],
  [1920, 1200],
  [2560, 1440],
  [2560, 1600],
  [3840, 2160],
] as const;

export interface ScaleRow {
  size: string;
  name: string;
  cells: Array<{ key: string; css: string }>;
}

export const SCALE_ROWS: ScaleRow[] = SCALE_PANELS.map(([w, h]) => ({
  size: size(w, h),
  name: resolutionName(w, h),
  cells: SCALES.map((s) => {
    const css = cssSize(w, h, s);
    return { key: `${w}x${h}@${s}`, css: size(css.width, css.height) };
  }),
}));

export const PPI_PANELS = [
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
] as const;

const PPI_DIAGONALS = [13.3, 14, 15.6, 17.3, 21.5, 23.8, 27, 31.5, 43] as const;

export interface PpiRow {
  inches: number;
  /** Width × height of the picture, cm */
  cm: [number, number];
  cells: Array<{ ppi: number; sharpCm: number }>;
}

export const PPI_ROWS: PpiRow[] = PPI_DIAGONALS.map((inches) => {
  const cells = PPI_PANELS.map(([w, h]) => physicalSize(w, h, inches));
  const first = cells[0];
  if (!first) throw new Error("screen-tables: no size");
  return {
    inches,
    cm: [first.widthMm / 10, first.heightMm / 10],
    cells: cells.map((c) => ({
      ppi: Math.round(c?.ppi ?? 0),
      sharpCm: Math.round(c?.sharpCm ?? 0),
    })),
  };
});

export interface AppleRow {
  key: string;
  models: string;
  points: string;
  scale: number;
  pixels: string;
  inches: number;
  ppi: number;
  /** What Safari reports instead in a private tab; "—" where it has no fixed sizes */
  privateSize: string;
}

const appleRow = (d: AppleScreen): AppleRow => {
  const [pw, ph] = d.panel ?? [d.w * d.scale, d.h * d.scale];
  const [mw, mh] = iphonePrivateSize(d.w);
  return {
    key: `${d.kind}:${d.w}x${d.h}@${d.scale}`,
    models: d.models,
    points: size(d.w, d.h),
    scale: d.scale,
    pixels: size(pw, ph),
    inches: d.inches,
    ppi: d.ppi,
    privateSize: d.kind === "iphone" && !d.noPrivateSize ? size(mw, mh) : "—",
  };
};

export const IPHONE_ROWS = APPLE_SCREENS.filter((d) => d.kind === "iphone").map(appleRow);
export const IPAD_ROWS = APPLE_SCREENS.filter((d) => d.kind === "ipad").map(appleRow);

/**
 * StatCounter Global Stats, worldwide, October 2026, per cent of page views
 * (gs.statcounter.com/screen-resolution-stats, CSV export read on 24 November 2026).
 */
const DESKTOP_SHARES = [
  [1920, 1080, 27.82],
  [1536, 864, 9.15],
  [800, 600, 8.69],
  [1366, 768, 7.49],
  [1280, 720, 4.45],
  [2560, 1440, 3.78],
  [1280, 1200, 3.46],
  [1440, 900, 2.8],
  [2560, 1600, 2.09],
  [1280, 800, 1.92],
] as const;

const MOBILE_SHARES = [
  [414, 896, 12.65],
  [360, 800, 8.58],
  [384, 832, 7.24],
  [390, 844, 5.32],
  [393, 873, 4.43],
  [360, 780, 3.31],
  [412, 915, 2.92],
  [385, 854, 2.89],
  [384, 854, 2.05],
  [412, 892, 1.85],
] as const;

export interface ShareRow {
  size: string;
  share: number;
  /** Panels that report this size and the scale they do it at. */
  panels: Array<{ size: string; name: string; scale: number }>;
  apple: string[];
}

/** Android densities in use (dpi / 160). */
const PHONE_SCALES = [2, 2.625, 2.75, 2.8125, 3, 3.5, 4];
const DESKTOP_SCALES = [1, 1.25, 1.5, 2];

function panelsFor(w: number, h: number, scales: readonly number[], named: boolean) {
  const out: ShareRow["panels"] = [];
  for (const s of scales) {
    const real = realResolution(w, h, s);
    const name = resolutionName(real.width, real.height);
    // Going back must give the same reading: the snap to a panel may be too generous.
    const back = cssSize(real.width, real.height, s);
    const same = Math.abs(back.width - w) <= 1 && Math.abs(back.height - h) <= 1;
    const known = named ? name !== "" : PHONE_WIDTHS.has(real.width) && real.exact;
    if (known && same) out.push({ size: size(real.width, real.height), name, scale: s });
  }
  return out;
}

/** Widths of common Android panels; other products are coincidences of the arithmetic. */
const PHONE_WIDTHS = new Set([720, 1080, 1440]);

export const DESKTOP_ROWS: ShareRow[] = DESKTOP_SHARES.map(([w, h, share]) => ({
  size: size(w, h),
  share,
  panels: panelsFor(w, h, DESKTOP_SCALES, true),
  apple: [],
}));

export const MOBILE_ROWS: ShareRow[] = MOBILE_SHARES.map(([w, h, share]) => ({
  size: size(w, h),
  share,
  panels: panelsFor(w, h, PHONE_SCALES, false),
  apple: APPLE_SCREENS.filter((d) => d.kind === "iphone" && d.w === w && d.h === h).map(
    (d) => d.models,
  ),
}));

/** One row of a share table; the build fails when the copy names a size the table lacks. */
export function shareOf(rows: ShareRow[], key: string): number {
  const row = rows.find((r) => r.size === key);
  if (!row) throw new Error(`screen-tables: no ${key} in the StatCounter rows`);
  return row.share;
}
