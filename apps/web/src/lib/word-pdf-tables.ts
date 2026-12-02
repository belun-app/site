/**
 * Reference tables for the Word to PDF pages, generated from the converter's own data: the font
 * map it uses (packages/tool-engines/src/pdf/_docx-fonts.ts) and its list of supported features.
 */
import {
  BUILTIN_SOURCE,
  DOCX_SUPPORT,
  METRIC_FONTS,
  SIMILAR_FONTS,
  type Support,
} from "@belun/tool-engines/pdf/word-to-pdf";

export type Lang = "en" | "ru";

export interface MetricRow {
  font: string;
  substitute: string;
}

/** Fonts whose letter widths are reproduced exactly. */
export const metricRows: MetricRow[] = METRIC_FONTS.map((f) => ({
  font: f.name,
  substitute: BUILTIN_SOURCE[f.use],
}));

/** The Microsoft font each built-in family is as wide as. */
const ORIGINAL = { serif: "Times New Roman", sans: "Arial", calib: "Calibri", mono: "Courier New" };

export interface WidthRow {
  font: string;
  compared: string;
  /** Change in text length when the font is replaced with `compared`, percent. */
  change: number;
  /** Line height of the font itself, em. */
  line: number;
}

/** How much shorter or longer text gets when a font is replaced by a standard one. */
export const widthRows: WidthRow[] = SIMILAR_FONTS.map((f) => ({
  font: f.name,
  compared: ORIGINAL[f.use],
  change: Math.round((1 / f.width - 1) * 100),
  line: f.line[0] + f.line[1] + f.line[2],
})).sort((a, b) => a.change - b.change || a.font.localeCompare(b.font, "en"));

export function signedPercent(n: number, lang: Lang): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n)}${lang === "ru" ? " %" : "%"}`;
}

export function decimal(n: number, digits: number, lang: Lang): string {
  const s = n.toFixed(digits);
  return lang === "ru" ? s.replace(".", ",") : s;
}

const FEATURES: Record<string, { en: [string, string]; ru: [string, string] }> = {
  text: {
    en: [
      "Text formatting",
      "Font, size, colour, bold, italic, underline, highlight, super- and subscript",
    ],
    ru: ["Оформление текста", "Шрифт, размер, цвет, начертания, подчёркивание, выделение, индексы"],
  },
  paragraph: {
    en: [
      "Paragraphs",
      "Alignment, justification, indents, line spacing, tab stops, borders, shading",
    ],
    ru: ["Абзацы", "Выравнивание, по ширине, отступы, интервалы, табуляция, рамки, заливка"],
  },
  lists: {
    en: ["Lists", "Bullets and multi-level numbering (1.1.1, a, iv)"],
    ru: ["Списки", "Маркеры и многоуровневая нумерация (1.1.1, а, iv)"],
  },
  tables: {
    en: ["Tables", "Merged cells, borders, shading, nesting, repeated header rows"],
    ru: ["Таблицы", "Объединённые ячейки, границы, заливка, вложенные таблицы, повтор шапки"],
  },
  images: {
    en: ["Pictures", "JPEG, PNG, GIF, BMP, WebP, SVG; cropping and rotation"],
    ru: ["Картинки", "JPEG, PNG, GIF, BMP, WebP, SVG; обрезка и поворот"],
  },
  headers: {
    en: ["Headers and footers", "Page numbers, first-page and odd/even variants"],
    ru: ["Колонтитулы", "Номера страниц, особые для первой и чётных страниц"],
  },
  footnotes: {
    en: ["Footnotes and endnotes", "Footnotes at the bottom of their page"],
    ru: ["Сноски", "Обычные внизу своей страницы, концевые в конце"],
  },
  columns: {
    en: ["Columns and drop caps", "Any number of columns, with a separating line"],
    ru: ["Колонки и буквицы", "Любое число колонок, с разделителем"],
  },
  links: {
    en: ["Links and bookmarks", "Web links, the table of contents, PDF bookmarks from headings"],
    ru: ["Ссылки и закладки", "Ссылки, оглавление, закладки PDF из заголовков"],
  },
  sections: {
    en: ["Page size and breaks", "Portrait and landscape sections in one file"],
    ru: ["Формат и разрывы", "Книжные и альбомные разделы в одном файле"],
  },
  fonts: {
    en: [
      "Typeface",
      "Same letters if the font is embedded or added, otherwise a match from the table",
    ],
    ru: ["Рисунок шрифта", "Тот же, если шрифт вложен или добавлен, иначе замена из таблицы ниже"],
  },
  rtl: {
    en: [
      "Arabic and Hebrew",
      "Words, lists and table columns run right to left; letters come from a font of your device",
    ],
    ru: [
      "Арабский и иврит",
      "Слова, списки и столбцы таблиц идут справа налево; буквы рисует шрифт устройства",
    ],
  },
  wrap: {
    en: ["Text around pictures", "Left or right of the picture; tight contours become a rectangle"],
    ru: ["Обтекание", "Слева или справа от картинки; контур заменяется прямоугольником"],
  },
  textboxes: {
    en: ["Text boxes", "Text, fill and frame; text does not wrap around the box"],
    ru: ["Надписи", "Текст, заливка и рамка; обтекание надписи не учитывается"],
  },
  equations: {
    en: ["Equations", "Written in one line: (a+b)/2"],
    ru: ["Формулы", "Записываются в строку: (a+b)/2"],
  },
  revisions: {
    en: ["Tracked changes", "Printed as if accepted; comments are left out"],
    ru: ["Правки", "Печатаются как принятые, примечания не выводятся"],
  },
  charts: {
    en: ["Charts and SmartArt", "Paste them into Word as a picture first"],
    ru: ["Диаграммы и SmartArt", "Заранее вставьте их в Word как рисунок"],
  },
  shapes: {
    en: ["Arrows, shapes, WordArt", "Left out; the report next to the preview counts them"],
    ru: ["Стрелки, фигуры, WordArt", "Пропускаются, отчёт рядом с предпросмотром их считает"],
  },
  metafiles: {
    en: ["EMF, WMF, TIFF pictures", "A frame marks their place"],
    ru: ["Картинки EMF, WMF, TIFF", "Их место отмечает рамка"],
  },
  doc: {
    en: ["Old .doc files, passwords", "Save as .docx without a password first"],
    ru: ["Старый .doc, пароль", "Сначала сохраните как .docx без пароля"],
  },
};

const LEVEL: Record<Support, { en: string; ru: string }> = {
  full: { en: "Yes", ru: "Да" },
  partial: { en: "Partly", ru: "Частично" },
  none: { en: "No", ru: "Нет" },
};

export interface SupportRow {
  name: string;
  level: string;
  note: string;
}

export function supportRows(lang: Lang): SupportRow[] {
  return DOCX_SUPPORT.map(({ id, level }) => {
    const f = FEATURES[id];
    if (!f) throw new Error(`word-pdf-tables: no text for feature "${id}"`);
    return { name: f[lang][0], level: LEVEL[level][lang], note: f[lang][1] };
  });
}
