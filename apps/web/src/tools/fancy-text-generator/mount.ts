import {
  FANCY_TEXT_STYLES,
  MAX_INPUT_LENGTH,
  generateFancyText,
} from "@belun/tool-engines/text/fancy-text-generator";
import { copyWithFeedback } from "../../lib/copy";

/** What the gallery shows before anyone types. */
const PLACEHOLDER = "belun";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const list = container.querySelector<HTMLElement>("[data-results]");
  if (!input || !list) return;

  const decorationSelect = container.querySelector<HTMLSelectElement>("[data-decoration]");
  const flourishSelect = container.querySelector<HTMLSelectElement>("[data-flourish]");
  const filterInput = container.querySelector<HTMLInputElement>("[data-filter]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const copiedLabel = list.dataset.copiedLabel;

  const stat = (name: string) => container.querySelector<HTMLElement>(`[data-stat-${name}]`);
  const stats = {
    styles: stat("styles"),
    input: stat("input"),
    unsupported: stat("unsupported"),
  };

  /** One row per style, built once — only the text inside them changes as you type. */
  const rows = new Map<
    string,
    { row: HTMLElement; sample: HTMLElement; count: HTMLElement; warning: HTMLElement }
  >();

  for (const style of FANCY_TEXT_STYLES) {
    const row = list.querySelector<HTMLElement>(`[data-style="${style.id}"]`);
    const sample = row?.querySelector<HTMLElement>("[data-sample]");
    const count = row?.querySelector<HTMLElement>("[data-count]");
    const warning = row?.querySelector<HTMLElement>("[data-warning]");
    if (row && sample && count && warning) rows.set(style.id, { row, sample, count, warning });
  }

  function readOptions() {
    return {
      decoration: decorationSelect?.value ?? "none",
      flourish: flourishSelect?.value ?? "none",
    };
  }

  function update() {
    const raw = input.value;
    const result = generateFancyText(raw || PLACEHOLDER, readOptions());
    const missing = new Set<string>();

    for (const variant of result.variants) {
      const cells = rows.get(variant.id);
      if (!cells) continue;

      cells.sample.textContent = variant.text;
      cells.count.textContent = String(variant.length);

      // Only complain about what the user actually typed — the placeholder is ours.
      const unsupported = raw ? variant.unsupported : [];
      for (const ch of unsupported) missing.add(ch);
      cells.warning.textContent = unsupported.length
        ? (cells.warning.dataset.template ?? "no glyph for {chars}").replace(
            "{chars}",
            unsupported.join(" "),
          )
        : "";
      cells.warning.classList.toggle("hidden", unsupported.length === 0);
    }

    if (stats.styles) stats.styles.textContent = String(result.variants.length);
    if (stats.input) stats.input.textContent = String(raw ? result.inputLength : 0);
    if (stats.unsupported) stats.unsupported.textContent = String(missing.size);

    if (noticeEl) {
      const messages: string[] = [];
      if (result.truncated && raw) {
        messages.push(
          (noticeEl.dataset.truncatedMsg ?? "Only the first {n} characters were styled.").replace(
            "{n}",
            String(MAX_INPUT_LENGTH),
          ),
        );
      }
      if (missing.size) {
        messages.push(
          (
            noticeEl.dataset.unsupportedMsg ??
            "Unicode has no styled form for: {chars}. Those characters are left as they are."
          ).replace("{chars}", [...missing].join(" ")),
        );
      }
      noticeEl.textContent = messages.join(" ");
      noticeEl.classList.toggle("hidden", messages.length === 0);
    }
  }

  /** Substring match on the style name, so "bold" narrows twenty-three rows to five. */
  function applyFilter() {
    const needle = (filterInput?.value ?? "").trim().toLowerCase();
    for (const style of FANCY_TEXT_STYLES) {
      const cells = rows.get(style.id);
      if (!cells) continue;
      const hit = !needle || style.name.toLowerCase().includes(needle);
      cells.row.classList.toggle("hidden", !hit);
    }
  }

  async function copy(text: string, button: HTMLElement) {
    await copyWithFeedback(button, text, { copiedLabel, duration: 1400 });
  }

  list.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-copy]");
    if (!button) return;
    const row = button.closest<HTMLElement>("[data-style]");
    const text = row?.querySelector<HTMLElement>("[data-sample]")?.textContent ?? "";
    if (text) copy(text, button);
  });

  input.addEventListener("input", update);
  decorationSelect?.addEventListener("change", update);
  flourishSelect?.addEventListener("change", update);
  filterInput?.addEventListener("input", applyFilter);

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    if (filterInput) filterInput.value = "";
    applyFilter();
    update();
    input.focus();
  });

  update();
}
