import { formatNumber } from "@belun/tool-engines/_num";
/**
 * Tables of the word cloud pages, computed by the engine at build time.
 */
import {
  CLOUD_SHAPES,
  type CloudMode,
  type CloudShape,
  STOP_LANGUAGES,
  STOP_LISTS,
  type StopLanguage,
  buildCloud,
  cloudFontSize,
  polygonArea,
  shapeAspect,
  shapeOutline,
} from "@belun/tool-engines/utility/word-cloud-generator";
import { WORD_CLOUD_STRINGS } from "./word-cloud-strings";

type Lang = "en" | "ru";

/** Long side of the PNG, px. */
export const PNG_SIZES = [900, 1800, 3600] as const;

const num = (n: number, lang: Lang, maxDecimals = 0) => formatNumber(n, lang, { maxDecimals });

/** What the sample text of the tool gives in each mode: the five biggest entries. */
export function modeRows(lang: Lang): Array<{ mode: CloudMode; total: string; top: string }> {
  const text = WORD_CLOUD_STRINGS[lang].samples.words;
  return (["words", "phrases", "lines"] as const).map((mode) => {
    const r = buildCloud(text, { mode, locale: lang === "ru" ? "ru-RU" : "en-US" });
    const repeated = r.entries.filter((e) => e.count > 1);
    return {
      mode,
      total: num(r.unique, lang),
      top: repeated
        .slice(0, 5)
        .map((e) => `${e.word} ×${e.count}`)
        .join(", "),
    };
  });
}

/** Font of a word on the 900 × 480 canvas, before the cloud is grown or shrunk to fit. */
export function sizeRows(
  lang: Lang,
): Array<{ count: string; sqrt: string; linear: string; log: string }> {
  const max = 100;
  const px = (count: number, scale: "sqrt" | "linear" | "log") =>
    num(cloudFontSize(count, max, 13, 86, scale), lang);
  return [100, 75, 50, 25, 10, 5, 1].map((count) => ({
    count: num(count, lang),
    sqrt: px(count, "sqrt"),
    linear: px(count, "linear"),
    log: px(count, "log"),
  }));
}

/** Share of the smallest rectangle around a shape that words can use. */
export function shapeRows(lang: Lang): Array<{ shape: CloudShape; name: string; share: string }> {
  const names: Record<string, string> = WORD_CLOUD_STRINGS[lang].ui.shapes;
  return CLOUD_SHAPES.filter((s) => s !== "rectangle")
    .map((shape) => {
      const aspect = shapeAspect(shape) || 1.5;
      const width = 1200;
      const height = width / aspect;
      const outline = shapeOutline(shape, width, height) ?? [];
      const xs = outline.map((p) => p.x);
      const ys = outline.map((p) => p.y);
      const around = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      return { shape, name: names[shape], value: polygonArea(outline) / around };
    })
    .sort((a, b) => b.value - a.value)
    .map(({ shape, name, value }) => ({
      shape,
      name,
      share: `${num(value * 100, lang)}${lang === "ru" ? " %" : "%"}`,
    }));
}

/** PNG sizes in print at 300 dots per inch. */
export function printRows(lang: Lang): Array<{ px: string; inches: string; cm: string }> {
  return PNG_SIZES.map((px) => ({
    px: num(px, lang),
    inches: num(px / 300, lang, 1),
    cm: num((px / 300) * 2.54, lang, 1),
  }));
}

/** Function words the filter knows, per language. */
export function stopRows(lang: Lang): Array<{ id: StopLanguage; name: string; count: string }> {
  return STOP_LANGUAGES.map((id) => ({
    id,
    name: WORD_CLOUD_STRINGS[lang].ui.languages[id],
    count: num(STOP_LISTS[id].size, lang),
  }));
}
