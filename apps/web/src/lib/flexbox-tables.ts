/**
 * Reference content of the flexbox generator pages: layouts with their code and the free-space
 * table. The code comes from the same engine as the tool, so the two cannot disagree.
 */
import {
  JUSTIFY_VALUES,
  type JustifyContent,
  type PresetId,
  buildFlexbox,
  encodeLayout,
  presetLayout,
} from "@belun/tool-engines/dev/css-flexbox-generator";
import { type Lang, PRESET_TEXT } from "../tools/css-flexbox-generator/strings";

export interface LayoutExample {
  css: string;
  /** Fragment link that opens the layout in the generator. */
  href: string;
}

export function layoutExample(lang: Lang, id: PresetId): LayoutExample {
  const layout = presetLayout(id, PRESET_TEXT[lang][id].items);
  return { css: buildFlexbox(layout).css, href: encodeLayout(layout) };
}

function rule(selector: string, declarations: readonly string[]): string {
  return `${selector} {\n${declarations.map((d) => `  ${d}`).join("\n")}\n}`;
}

/** Header, three columns, footer: a column container with a row container inside. */
export function holyGrail(): { css: string; html: string } {
  const page = buildFlexbox({ direction: "column", rowGap: 0, columnGap: 0 });
  const middle = buildFlexbox({
    rowGap: 24,
    columnGap: 24,
    items: [
      { grow: 1, basis: 0, basisUnit: "%", minZero: true },
      { shrink: 0, basis: 200, basisUnit: "px" },
    ],
  });
  const [main, side] = middle.itemDeclarations;
  return {
    css: [
      rule(".page", [...page.container.declarations, "min-height: 100vh;"]),
      rule(".middle", [...middle.container.declarations, "flex: 1 1 auto;"]),
      rule(".middle > main", main ?? []),
      rule(".middle > nav,\n.middle > aside", side ?? []),
    ].join("\n\n"),
    html: [
      '<div class="page">',
      "  <header></header>",
      '  <div class="middle">',
      "    <nav></nav>",
      "    <main></main>",
      "    <aside></aside>",
      "  </div>",
      "  <footer></footer>",
      "</div>",
    ].join("\n"),
  };
}

export interface JustifyRow {
  value: JustifyContent;
  /** Free space before the first item, between two items and after the last one, px. */
  before: number;
  between: number;
  after: number;
}

/** Where `free` px of main-axis space go with `items` items (CSS Box Alignment, gap 0). */
export function justifyRows(free: number, items: number): JustifyRow[] {
  const share = (value: JustifyContent): [number, number, number] => {
    switch (value) {
      case "flex-end":
        return [free, 0, 0];
      case "center":
        return [free / 2, 0, free / 2];
      case "space-between":
        return [0, free / (items - 1), 0];
      case "space-around":
        return [free / items / 2, free / items, free / items / 2];
      case "space-evenly":
        return [free / (items + 1), free / (items + 1), free / (items + 1)];
      default:
        return [0, 0, free];
    }
  };
  return JUSTIFY_VALUES.map((value) => {
    const [before, between, after] = share(value);
    return { value, before, between, after };
  });
}
