import { formatNumber, formatPercent } from "@belun/tool-engines/_num";
import {
  type PadResult,
  calcAspectRatio,
  cropToRatio,
  fitToFormat,
  padToCanvas,
} from "@belun/tool-engines/math/aspect-ratio-calculator";

/**
 * Rows of the aspect-ratio-calculator reference tables (EN and RU). Every ratio, share and bar
 * is computed by the calculator's engine, so a row never disagrees with the tool.
 */

export type Lang = "en" | "ru";
type Text = Record<Lang, string>;

export const num = (n: number, lang: Lang, maxDecimals = 2) =>
  formatNumber(n, lang, { maxDecimals, grouping: false });
/** A share 0…1 as whole percent. */
export const pct = (part: number, lang: Lang) =>
  formatPercent(part * 100, lang, { maxDecimals: 0 });
export const ratioOf = (w: number, h: number) => calcAspectRatio(w, h).ratioString;
/** "2.37:1" / "1:2.17" */
export const decimalOf = (w: number, h: number, lang: Lang) =>
  w >= h ? `${num(w / h, lang)}:1` : `1:${num(h / w, lang)}`;
/** The name a size is sold under: the reduced ratio itself or the nearest standard. */
export const nameOf = (w: number, h: number, lang: Lang) => {
  const r = calcAspectRatio(w, h);
  if (!r.nearest) return r.ratioString;
  const label = lang === "ru" ? r.nearest.label.replace(".", ",") : r.nearest.label;
  return `${r.nearest.exact ? "" : "≈ "}${label}`;
};

function must<T>(v: T | null): T {
  if (v === null) throw new Error("aspect-ratio-calculator: the engine rejected a table row");
  return v;
}

/** Height for a width in a ratio, marked with ≈ when it is not a whole number of pixels. */
export const heightCell = (width: number, rw: number, rh: number) => {
  const exact = (width * rh) / rw;
  return `${Number.isInteger(exact) ? "" : "≈ "}${calcAspectRatio(rw, rh, width).scaledHeight}`;
};

/** A frame fitted whole into a canvas. */
export const padOf = (w: number, h: number, cw: number, ch: number): PadResult =>
  must(padToCanvas(w, h, cw, ch));

export function barsText(p: PadResult, lang: Lang): string {
  const ru = lang === "ru";
  if (!p.bars) return ru ? "нет" : "none";
  const sides = p.bars === "sides";
  if (ru) {
    const [a, b] = sides ? ["слева", "справа"] : ["сверху", "снизу"];
    if (p.before === p.after) return `по ${p.before} px ${a} и ${b}`;
    return p.before === 0 ? `${p.after} px ${b}` : `${p.before} px ${a} и ${p.after} px ${b}`;
  }
  const [a, b] = sides ? ["left", "right"] : ["top", "bottom"];
  if (p.before === p.after) return `${p.before} px each, ${a} and ${b}`;
  return p.before === 0 ? `${p.after} px ${b}` : `${p.before} px ${a}, ${p.after} px ${b}`;
}

interface Resolution {
  w: number;
  h: number;
  alias: string | Text;
  where: string | Text;
}

/** Popular resolutions: the name people use and where the size is met. */
export const RESOLUTIONS: Resolution[] = [
  {
    w: 640,
    h: 480,
    alias: "VGA",
    where: { en: "SD video, old monitors", ru: "SD-видео, старые мониторы" },
  },
  {
    w: 800,
    h: 600,
    alias: "SVGA",
    where: { en: "projectors, screenshots", ru: "проекторы, скриншоты" },
  },
  {
    w: 1024,
    h: 768,
    alias: "XGA",
    where: { en: "projectors, classic slides", ru: "проекторы, «классические» слайды" },
  },
  {
    w: 1280,
    h: 720,
    alias: "HD, 720p",
    where: { en: "web video, streams", ru: "веб-видео, стримы" },
  },
  { w: 1280, h: 800, alias: "WXGA", where: { en: "laptops", ru: "ноутбуки" } },
  {
    w: 1280,
    h: 1024,
    alias: "SXGA",
    where: { en: "2000s office LCD monitors", ru: "офисные ЖК-мониторы 2000-х" },
  },
  { w: 1366, h: 768, alias: "HD", where: { en: "budget laptops", ru: "бюджетные ноутбуки" } },
  {
    w: 1440,
    h: 900,
    alias: "WXGA+",
    where: { en: "laptops and monitors", ru: "ноутбуки и мониторы" },
  },
  { w: 1600, h: 900, alias: "HD+", where: { en: "budget monitors", ru: "бюджетные мониторы" } },
  {
    w: 1920,
    h: 1080,
    alias: "Full HD, 1080p",
    where: { en: "monitors, TVs, YouTube", ru: "мониторы, телевизоры, YouTube" },
  },
  { w: 1920, h: 1200, alias: "WUXGA", where: { en: "work monitors", ru: "рабочие мониторы" } },
  {
    w: 2048,
    h: 858,
    alias: { en: "DCI Scope, 2.39:1", ru: "DCI Scope, 2,39:1" },
    where: { en: "widescreen cinema", ru: "широкоэкранное кино" },
  },
  {
    w: 2560,
    h: 1080,
    alias: "UltraWide FHD",
    where: { en: "ultrawide monitors", ru: "ультраширокие мониторы" },
  },
  {
    w: 2560,
    h: 1440,
    alias: "QHD, 1440p",
    where: { en: "gaming monitors", ru: "игровые мониторы" },
  },
  {
    w: 2560,
    h: 1600,
    alias: "WQXGA",
    where: { en: "high-DPI laptops", ru: "ноутбуки с высоким DPI" },
  },
  {
    w: 3440,
    h: 1440,
    alias: "UltraWide QHD",
    where: { en: "ultrawide monitors", ru: "ультраширокие мониторы" },
  },
  {
    w: 3840,
    h: 1080,
    alias: "Super UltraWide",
    where: { en: "super-ultrawide monitors", ru: "сверхширокие мониторы" },
  },
  {
    w: 3840,
    h: 1600,
    alias: "UltraWide QHD+",
    where: { en: "38-inch ultrawide monitors", ru: "ультраширокие мониторы 38″" },
  },
  {
    w: 3840,
    h: 2160,
    alias: "4K UHD, 2160p",
    where: { en: "4K TVs and monitors", ru: "телевизоры и мониторы 4K" },
  },
  {
    w: 4096,
    h: 2160,
    alias: { en: "DCI 4K, about 17:9", ru: "DCI 4K, почти 17:9" },
    where: { en: "film production", ru: "кинопроизводство" },
  },
  {
    w: 5120,
    h: 1440,
    alias: "Super UltraWide QHD",
    where: { en: "super-ultrawide monitors", ru: "сверхширокие мониторы" },
  },
  { w: 7680, h: 4320, alias: "8K UHD", where: { en: "8K TVs", ru: "телевизоры 8K" } },
  {
    w: 1080,
    h: 1920,
    alias: { en: "vertical Full HD", ru: "вертикальное Full HD" },
    where: "Shorts, Reels, TikTok",
  },
  {
    w: 1080,
    h: 2400,
    alias: "FHD+",
    where: { en: "Android phones", ru: "смартфоны на Android" },
  },
  { w: 1206, h: 2622, alias: "Super Retina XDR", where: "iPhone 16 Pro" },
  { w: 1440, h: 3120, alias: "QHD+", where: "Galaxy S24 Ultra" },
  {
    w: 1080,
    h: 1350,
    alias: { en: "portrait post", ru: "вертикальный пост" },
    where: { en: "social media feeds", ru: "лента соцсетей" },
  },
  {
    w: 1080,
    h: 1080,
    alias: { en: "square", ru: "квадрат" },
    where: { en: "profile pictures, square posts", ru: "аватарки, квадратные посты" },
  },
];

interface Source {
  name: string;
  url: string;
}

export interface PlatformRow {
  where: string;
  w: number;
  h: number;
  note?: string;
  source?: Source;
}

const YOUTUBE = "https://support.google.com/youtube/answer";
const PPT = "office/040a811c-be43-40b9-8d04-0de5ed79987e";
const SRC = {
  en: {
    youtube: { name: "YouTube Help", url: `${YOUTUBE}/6375112?hl=en` },
    thumb: { name: "YouTube Help", url: `${YOUTUBE}/72431?hl=en` },
    meta: {
      name: "Meta carousel ad specs",
      url: "https://www.facebook.com/business/help/1114358518575630",
    },
    ppt: { name: "Microsoft Support", url: `https://support.microsoft.com/en-us/${PPT}` },
  },
  ru: {
    youtube: { name: "Справка YouTube", url: `${YOUTUBE}/6375112?hl=ru` },
    thumb: { name: "Справка YouTube", url: `${YOUTUBE}/72431?hl=ru` },
    vk: { name: "ВКонтакте для бизнеса", url: "https://vk.ru/@business-razmery" },
    wb: {
      name: "Справка Wildberries",
      url: "https://seller.wildberries.ru/instructions/ru/ru/material/A-164",
    },
    ppt: { name: "Поддержка Microsoft", url: `https://support.microsoft.com/ru-ru/${PPT}` },
  },
};

/** Sizes for video, social media and slides. A row without a note or source is customary. */
export const PLATFORMS: Record<Lang, PlatformRow[]> = {
  en: [
    { where: "YouTube video", w: 1920, h: 1080, source: SRC.en.youtube },
    {
      where: "YouTube thumbnail",
      w: 3840,
      h: 2160,
      note: "at least 640 px wide",
      source: SRC.en.thumb,
    },
    {
      where: "Shorts thumbnail",
      w: 2160,
      h: 3840,
      note: "at least 640 px tall",
      source: SRC.en.thumb,
    },
    { where: "Shorts, Reels, TikTok", w: 1080, h: 1920 },
    { where: "Instagram Story", w: 1080, h: 1920, source: SRC.en.meta },
    {
      where: "Instagram portrait post",
      w: 1080,
      h: 1350,
      note: "at least 600×750",
      source: SRC.en.meta,
    },
    { where: "Instagram square post", w: 1080, h: 1080, source: SRC.en.meta },
    {
      where: "PowerPoint slide, widescreen",
      w: 1920,
      h: 1080,
      note: "slide 13.333×7.5 in",
      source: SRC.en.ppt,
    },
    {
      where: "PowerPoint slide, 4:3",
      w: 1024,
      h: 768,
      note: "slide 10×7.5 in",
      source: SRC.en.ppt,
    },
    { where: "24 MP camera frame", w: 6000, h: 4000 },
    { where: "12 MP phone photo", w: 4032, h: 3024 },
    { where: "4×6 in print", w: 1200, h: 1800, note: "at 300 dots per inch" },
  ],
  ru: [
    { where: "Видео на YouTube", w: 1920, h: 1080, source: SRC.ru.youtube },
    {
      where: "Обложка видео на YouTube",
      w: 3840,
      h: 2160,
      note: "ширина от 640",
      source: SRC.ru.thumb,
    },
    { where: "Обложка Shorts", w: 2160, h: 3840, note: "высота от 640", source: SRC.ru.thumb },
    { where: "Shorts, Reels, TikTok, клипы", w: 1080, h: 1920 },
    { where: "История ВКонтакте", w: 720, h: 1280, note: "это минимум", source: SRC.ru.vk },
    {
      where: "Карточка товара Wildberries",
      w: 900,
      h: 1200,
      note: "минимум 700×933",
      source: SRC.ru.wb,
    },
    { where: "Вертикальный пост в ленте", w: 1080, h: 1350 },
    { where: "Квадратный пост", w: 1080, h: 1080 },
    {
      where: "Слайд PowerPoint, широкий",
      w: 1920,
      h: 1080,
      note: "лист 33,867×19,05 см",
      source: SRC.ru.ppt,
    },
    {
      where: "Слайд PowerPoint, 4:3",
      w: 1024,
      h: 768,
      note: "лист 25,4×19,05 см",
      source: SRC.ru.ppt,
    },
    { where: "Кадр камеры 24 Мп", w: 6000, h: 4000 },
    { where: "Кадр смартфона 12 Мп", w: 4032, h: 3024 },
  ],
};

/** A 16:9 video on screens of other shapes. */
export const SCREENS = [
  { w: 1024, h: 768 },
  { w: 1280, h: 1024 },
  { w: 1366, h: 768 },
  { w: 1920, h: 1200 },
  { w: 2560, h: 1600 },
  { w: 2400, h: 1080 },
  { w: 2560, h: 1080 },
  { w: 3440, h: 1440 },
  { w: 5120, h: 1440 },
].map((s) => ({ ...s, pad: padOf(1920, 1080, s.w, s.h) }));

/** What a crop removes. */
export const CROPS = [
  { w: 4032, h: 3024, rw: 16, rh: 9 },
  { w: 1024, h: 768, rw: 16, rh: 9 },
  { w: 6000, h: 4000, rw: 16, rh: 9 },
  { w: 4032, h: 3024, rw: 3, rh: 2 },
  { w: 1920, h: 1080, rw: 4, rh: 3 },
  { w: 1920, h: 1080, rw: 1, rh: 1 },
  { w: 1920, h: 1080, rw: 4, rh: 5 },
  { w: 1920, h: 1080, rw: 9, rh: 16 },
  { w: 1080, h: 1080, rw: 16, rh: 9 },
].map((c) => ({ ...c, crop: must(cropToRatio(c.w, c.h, c.rw, c.rh)) }));

/** A 12 MP phone photo cut to the 3:2 of 10×15 cm paper. */
export const PHONE_TO_32 = must(cropToRatio(4032, 3024, 3, 2));

/** Bars when the frame is kept whole. */
export const PADS = [
  { w: 4032, h: 3024, cw: 3840, ch: 2160 },
  { w: 1024, h: 768, cw: 1920, ch: 1080 },
  { w: 6000, h: 4000, cw: 3840, ch: 2160 },
  { w: 1920, h: 1080, cw: 1024, ch: 768 },
  { w: 1920, h: 1080, cw: 1080, ch: 1080 },
  { w: 1920, h: 1080, cw: 1080, ch: 1350 },
  { w: 1920, h: 1080, cw: 1080, ch: 1920 },
  { w: 1080, h: 1080, cw: 1920, ch: 1080 },
].map((p) => ({ ...p, pad: padOf(p.w, p.h, p.cw, p.ch) }));

/** 1920×1080 → 1080×1920, and the same shape cut from 4K. */
export const TO_VERTICAL = must(
  fitToFormat(1920, 1080, { kind: "size", width: 1080, height: 1920 }),
);
export const VERTICAL_FROM_4K = must(cropToRatio(3840, 2160, 9, 16));

const { crop: verticalCrop, pad: verticalPad } = TO_VERTICAL;
export const FFMPEG = [
  `ffmpeg -i in.mp4 -vf "crop=${verticalCrop.width}:${verticalCrop.height},scale=1080:1920" out.mp4`,
  `ffmpeg -i in.mp4 -vf "scale=${verticalPad.frameWidth}:${verticalPad.frameHeight},pad=1080:1920:0:${verticalPad.before}" out.mp4`,
];
