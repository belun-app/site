import {
  ASCII_ART_FONTS,
  type AsciiArtAlign,
  type AsciiArtBorder,
  DEFAULT_FONT,
  MAX_INPUT_LENGTH,
  generateAsciiArt,
} from "@belun/tool-engines/text/text-to-ascii-art-generator";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

/** Live preview of every font, rendered from one short sample word. */
const PREVIEW_SAMPLE = "Abc";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  if (!input || !output) return;

  const fontSelect = container.querySelector<HTMLSelectElement>("[data-font]");
  const fillWrap = container.querySelector<HTMLElement>("[data-fill-wrap]");
  const fillInput = container.querySelector<HTMLInputElement>("[data-fill]");
  const spacingInput = container.querySelector<HTMLInputElement>("[data-spacing]");
  const alignSelect = container.querySelector<HTMLSelectElement>("[data-align]");
  const borderSelect = container.querySelector<HTMLSelectElement>("[data-border]");
  const wrapInput = container.querySelector<HTMLInputElement>("[data-wrap]");
  const previewList = container.querySelector<HTMLElement>("[data-font-preview]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");

  const stat = (name: string) => container.querySelector<HTMLElement>(`[data-stat-${name}]`);
  const stats = {
    width: stat("width"),
    height: stat("height"),
    characters: stat("characters"),
    font: stat("font"),
  };

  const fontById = new Map(ASCII_ART_FONTS.map((font) => [font.id, font]));

  function currentFont() {
    const id = fontSelect?.value ?? DEFAULT_FONT;
    return fontById.get(id) ?? fontById.get(DEFAULT_FONT);
  }

  function readOptions() {
    const spacing = Number.parseInt(spacingInput?.value ?? "", 10);
    const wrap = Number.parseInt(wrapInput?.value ?? "", 10);
    return {
      font: fontSelect?.value ?? DEFAULT_FONT,
      fill: fillInput?.value ?? "",
      letterSpacing: Number.isFinite(spacing) ? spacing : undefined,
      align: (alignSelect?.value ?? "left") as AsciiArtAlign,
      border: (borderSelect?.value ?? "none") as AsciiArtBorder,
      maxWidth: Number.isFinite(wrap) ? wrap : 0,
    };
  }

  /** Renders the font picker's thumbnails. Only the fill character can change them. */
  function refreshPreviews() {
    if (!previewList) return;
    const fill = fillInput?.value ?? "";
    for (const card of previewList.querySelectorAll<HTMLElement>("[data-preview-font]")) {
      const id = card.dataset.previewFont ?? DEFAULT_FONT;
      const sample = card.querySelector<HTMLElement>("[data-preview-sample]");
      if (sample) sample.textContent = generateAsciiArt(PREVIEW_SAMPLE, { font: id, fill }).text;
      card.setAttribute("aria-pressed", String(id === fontSelect?.value));
      card.classList.toggle("border-zinc-900", id === fontSelect?.value);
      card.classList.toggle("dark:border-zinc-100", id === fontSelect?.value);
    }
  }

  function update() {
    const font = currentFont();
    if (fillWrap) fillWrap.classList.toggle("hidden", !font?.fillable);

    const result = generateAsciiArt(input.value, readOptions());
    output.textContent = result.text;

    if (stats.width) stats.width.textContent = String(result.width);
    if (stats.height) stats.height.textContent = String(result.height);
    if (stats.characters) stats.characters.textContent = formatInt(result.text.length);
    if (stats.font) stats.font.textContent = result.fontName;

    if (noticeEl) {
      const messages: string[] = [];
      if (result.truncated) {
        const template =
          noticeEl.dataset.truncatedMsg ?? "Only the first {n} characters were rendered.";
        messages.push(template.replace("{n}", String(MAX_INPUT_LENGTH)));
      }
      if (result.unsupported.length) {
        const template = noticeEl.dataset.unsupportedMsg ?? "This font has no glyph for: {chars}";
        messages.push(template.replace("{chars}", result.unsupported.join(" ")));
      }
      noticeEl.textContent = messages.join(" ");
      noticeEl.classList.toggle("hidden", messages.length === 0);
    }
  }

  function updateAll() {
    update();
    refreshPreviews();
  }

  input.addEventListener("input", update);
  fontSelect?.addEventListener("change", updateAll);
  fillInput?.addEventListener("input", updateAll);
  spacingInput?.addEventListener("input", update);
  alignSelect?.addEventListener("change", update);
  borderSelect?.addEventListener("change", update);
  wrapInput?.addEventListener("input", update);

  previewList?.addEventListener("click", (event) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>("[data-preview-font]");
    if (!card || !fontSelect) return;
    fontSelect.value = card.dataset.previewFont ?? DEFAULT_FONT;
    updateAll();
  });

  bindCopy(copyBtn, () => output.textContent ?? "");

  downloadBtn?.addEventListener("click", () => {
    const text = output.textContent ?? "";
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ascii-art.txt";
    link.click();
    URL.revokeObjectURL(url);
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });

  updateAll();
}
