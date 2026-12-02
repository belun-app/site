/**
 * The "Pages" block: the text is laid out in the chosen font, size, paper and margins, and the
 * pages are shown for single, 1.5 and double spacing. Optional markup, like the other panels.
 */
import {
  type PageFont,
  type PageFormat,
  type PagePaper,
  layoutPages,
} from "@belun/tool-engines/text/word-counter";
import { formatInt, formatNumber } from "../../lib/num";
import { lsGetJson, lsSetJson } from "./store";

const KEY = "belun:word-counter:page";

export interface PagesControl {
  update(text: string, words: number): void;
}

export function mountPages(
  container: HTMLElement,
  getText: () => string,
  getWords: () => number,
): PagesControl | null {
  const box = container.querySelector<HTMLElement>("[data-pages]");
  if (!box) return null;
  const font = box.querySelector<HTMLSelectElement>("[data-page-font]");
  const size = box.querySelector<HTMLSelectElement>("[data-page-size]");
  const paper = box.querySelector<HTMLSelectElement>("[data-page-paper]");
  const margin = box.querySelector<HTMLSelectElement>("[data-page-margin]");
  const indent = box.querySelector<HTMLInputElement>("[data-page-indent]");
  const note = box.querySelector<HTMLElement>("[data-page-note]");
  if (!font || !size || !paper || !margin || !indent || !note) return null;
  const outs = [...box.querySelectorAll<HTMLElement>("[data-page-out]")];
  const selects = { font, size, paper, margin };

  const saved = lsGetJson(KEY);
  if (saved && typeof saved === "object") {
    const s = saved as Record<string, unknown>;
    for (const [name, el] of Object.entries(selects)) {
      const v = s[name];
      if (typeof v === "string" && [...el.options].some((o) => o.value === v)) el.value = v;
    }
    if (typeof s.indent === "boolean") indent.checked = s.indent;
  }

  function update(text: string, words: number) {
    if (!font || !size || !paper || !margin || !indent || !note) return;
    const format = (spacing: number): PageFormat => ({
      font: font.value as PageFont,
      size: Number(size.value),
      spacing,
      paper: paper.value as PagePaper,
      margin: Number(margin.value),
      indent: indent.checked ? 0.5 : 0,
      skipBlank: true,
    });
    // Lines do not depend on the spacing, so the text is broken into lines once.
    const lines = layoutPages(text, format(1))?.lines ?? 0;
    let perDouble = 0;
    for (const el of outs) {
      const spacing = Number(el.dataset.pageOut);
      const perPage = layoutPages("", format(spacing))?.linesPerPage ?? 1;
      const pages = lines / perPage;
      if (spacing === 2) perDouble = pages;
      el.textContent = formatNumber(pages, { minDecimals: 2, maxDecimals: 2 });
    }
    // A figure per page means something from the first full page on.
    const template = perDouble >= 1 ? note.dataset.template : note.dataset.short;
    note.textContent =
      words && lines
        ? (template ?? "")
            .replace("{lines}", formatInt(lines))
            .replace("{words}", formatInt(words / Math.max(perDouble, 1e-9)))
        : (note.dataset.empty ?? "");
  }

  for (const el of [font, size, paper, margin, indent]) {
    el.addEventListener("change", () => {
      lsSetJson(KEY, {
        font: font.value,
        size: size.value,
        paper: paper.value,
        margin: margin.value,
        indent: indent.checked,
      });
      update(getText(), getWords());
    });
  }
  return { update };
}
