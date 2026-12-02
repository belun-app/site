/**
 * Reference tables for the Image Color Picker pages, computed at build time from the
 * tool's own engine, so the page and the tool can never disagree.
 */
import {
  CSS_NAMED_COLORS,
  MIXED_SPREAD,
  SAMPLE_SIZES,
  averagePixels,
  namedColorGroups,
  nearestNamedColor,
  pickColor,
  sampleRect,
} from "@belun/tool-engines/image/image-color-picker";

type Lang = "en" | "ru";

export { MIXED_SPREAD };

/** Colour keywords in CSS Color 4, synonyms counted separately (148). */
export const CSS_KEYWORD_COUNT = CSS_NAMED_COLORS.length;

export interface FormatRow {
  format: string;
  value: string;
  use: string;
}

const USE: Record<Lang, Record<string, string>> = {
  en: {
    HEX: "CSS, Figma, Canva, Photoshop: the default to copy",
    RGB: "Canvas and image code, Office color dialogs",
    HSL: "Lighter or darker shades of the same hue (change L)",
    HSV: "The color square in Photoshop, GIMP and Procreate",
    CMYK: "A starting point for print; the printer's profile gives the final numbers",
    OKLCH: "Modern CSS: equal L steps look equally lighter",
    "CSS name": "Readable stylesheets and quick mock-ups",
  },
  ru: {
    HEX: "CSS, Figma, Canva, Photoshop: копируйте его, если не знаете, что нужно",
    RGB: "Код для canvas и графики, окна выбора цвета в Word и PowerPoint",
    HSL: "Светлее или темнее при том же тоне (меняется L)",
    HSV: "Квадрат выбора цвета в Photoshop, GIMP и Procreate",
    CMYK: "Отправная точка для печати; точные числа даст профиль типографии",
    OKLCH: "Современный CSS: равные шаги L выглядят одинаково светлее",
    "CSS name": "Читаемые стили и быстрые макеты",
  },
};

/** One colour in every format the tool prints, with what each format is for. */
export function formatRows(lang: Lang, r = 63, g = 162, b = 196): FormatRow[] {
  const c = pickColor(r, g, b);
  const near = nearestNamedColor(r, g, b);
  const nameValue =
    near.deltaE === 0
      ? near.names.join(" / ")
      : `≈ ${near.names.join(" / ")} (${near.hex}, ΔE ${lang === "ru" ? String(near.deltaE).replace(".", ",") : near.deltaE})`;
  const u = USE[lang];
  return [
    { format: "HEX", value: c.hex, use: u.HEX },
    { format: "RGB", value: c.rgb, use: u.RGB },
    { format: "HSL", value: c.hsl, use: u.HSL },
    { format: "HSV", value: c.hsv, use: u.HSV },
    { format: "CMYK", value: c.cmyk, use: u.CMYK },
    { format: "OKLCH", value: c.oklch, use: u.OKLCH },
    { format: lang === "ru" ? "Имя CSS" : "CSS name", value: nameValue, use: u["CSS name"] },
  ];
}

/** Deterministic noise in -amp..amp (a small LCG), so the demo is the same on every build. */
function noise(seed: number, amp: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s % (2 * amp + 1)) - amp;
  };
}

const PATCH = 11;
const BASE = [42, 111, 209] as const; // #2A6FD1

/**
 * Two 11×11 test patches: a flat #2A6FD1 fill with JPEG-like noise of ±4 per channel,
 * and the same fill with a white area starting three pixels right of the centre.
 */
function patch(kind: "flat" | "edge"): Uint8ClampedArray {
  const rnd = noise(kind === "flat" ? 7 : 11, 4);
  const data = new Uint8ClampedArray(PATCH * PATCH * 4);
  for (let y = 0; y < PATCH; y++) {
    for (let x = 0; x < PATCH; x++) {
      const o = (y * PATCH + x) * 4;
      const white = kind === "edge" && x >= 8;
      const blend = kind === "edge" && x === 7; // one anti-aliased column
      for (let ch = 0; ch < 3; ch++) {
        const v = white ? 255 : blend ? Math.round((BASE[ch] + 255) / 2) : BASE[ch];
        data[o + ch] = v + rnd();
      }
      data[o + 3] = 255;
    }
  }
  return data;
}

function crop(data: Uint8ClampedArray, size: number): Uint8ClampedArray {
  const c = (PATCH - 1) / 2;
  const r = sampleRect(c, c, size, PATCH, PATCH);
  const out = new Uint8ClampedArray(r.width * r.height * 4);
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * PATCH + r.x) * 4;
    out.set(data.subarray(from, from + r.width * 4), y * r.width * 4);
  }
  return out;
}

export interface SampleRow {
  size: number;
  flatHex: string;
  flatSpread: number;
  edgeHex: string;
  edgeSpread: number;
  edgeMixed: boolean;
}

/** What each sample size reads at the centre of the two test patches. */
export function sampleRows(): SampleRow[] {
  const flat = patch("flat");
  const edge = patch("edge");
  return SAMPLE_SIZES.map((size) => {
    const f = averagePixels(crop(flat, size));
    const e = averagePixels(crop(edge, size));
    return {
      size,
      flatHex: f.color.hex,
      flatSpread: f.spread,
      edgeHex: e.color.hex,
      edgeSpread: e.spread,
      edgeMixed: e.mixed,
    };
  });
}

export const SAMPLE_BASE_HEX = pickColor(...BASE).hex;

export interface NamedRow {
  names: string;
  hex: string;
  rgb: string;
}

/** The CSS named colours, synonyms folded (aqua / cyan), in alphabetical order. */
export function namedRows(): NamedRow[] {
  return namedColorGroups().map((g) => ({
    names: g.names.join(" / "),
    hex: g.hex,
    rgb: `${g.r}, ${g.g}, ${g.b}`,
  }));
}
