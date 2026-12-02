import {
  DEFAULT_OPTIONS,
  cleanAiTextWithStats,
  totalMarkers,
} from "@belun/tool-engines/text/ai-text-cleaner";
import type {
  AiMarkerCounts,
  AiTextCleanerOptions,
  DashMode,
  QuoteMode,
} from "@belun/tool-engines/text/ai-text-cleaner";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

type ToggleKey = Exclude<keyof AiTextCleanerOptions, "dashMode" | "quoteMode">;

const MARKER_KEYS: (keyof AiMarkerCounts)[] = [
  "emDashes",
  "enDashes",
  "smartQuotes",
  "zeroWidth",
  "unicodeSpaces",
  "ellipses",
  "bullets",
  "boldMarkers",
  "emoji",
  "doubleSpaces",
];

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const toggles = container.querySelectorAll<HTMLInputElement>("[data-option]");
  const dashSelect = container.querySelector<HTMLSelectElement>("[data-dash-mode]");
  const quoteSelect = container.querySelector<HTMLSelectElement>("[data-quote-mode]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const sampleBtn = container.querySelector<HTMLButtonElement>("[data-sample]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download]");
  const summary = container.querySelector<HTMLElement>("[data-summary]");

  const totalEl = container.querySelector<HTMLElement>("[data-total]");
  const charsBeforeEl = container.querySelector<HTMLElement>("[data-chars-before]");
  const charsAfterEl = container.querySelector<HTMLElement>("[data-chars-after]");
  const wordsEl = container.querySelector<HTMLElement>("[data-words]");

  const markerRows = new Map<keyof AiMarkerCounts, HTMLElement>();
  const markerCells = new Map<keyof AiMarkerCounts, HTMLElement>();
  for (const key of MARKER_KEYS) {
    const cell = container.querySelector<HTMLElement>(`[data-count="${key}"]`);
    if (cell) {
      markerCells.set(key, cell);
      const row = cell.closest<HTMLElement>("[data-marker-row]");
      if (row) markerRows.set(key, row);
    }
  }

  const cleanMessage = summary?.dataset.clean ?? "";
  const emptyMessage = summary?.dataset.empty ?? "";
  const foundMessage = summary?.dataset.found ?? "";
  const sampleText = sampleBtn?.dataset.sampleText ?? "";

  let objectUrl: string | null = null;

  function readOptions(): AiTextCleanerOptions {
    const options: AiTextCleanerOptions = { ...DEFAULT_OPTIONS };
    for (const toggle of toggles) {
      const key = toggle.dataset.option as ToggleKey | undefined;
      if (key && key in options) options[key] = toggle.checked;
    }
    if (dashSelect) options.dashMode = dashSelect.value as DashMode;
    if (quoteSelect) options.quoteMode = quoteSelect.value as QuoteMode;
    return options;
  }

  function setText(el: HTMLElement | null | undefined, value: string) {
    if (el) el.textContent = value;
  }

  function update() {
    const result = cleanAiTextWithStats(input.value, readOptions());
    output.value = result.text;

    const found = totalMarkers(result.before);
    setText(totalEl, formatInt(result.fixes));
    setText(charsBeforeEl, formatInt(result.charactersBefore));
    setText(charsAfterEl, formatInt(result.charactersAfter));
    setText(wordsEl, formatInt(result.words));

    for (const key of MARKER_KEYS) {
      const beforeCount = result.before[key];
      const afterCount = result.after[key];
      setText(markerCells.get(key), `${beforeCount} → ${afterCount}`);
      // Only the markers that actually turned up are worth showing.
      markerRows.get(key)?.classList.toggle("hidden", beforeCount === 0);
    }

    if (summary) {
      if (!input.value.trim()) summary.textContent = emptyMessage;
      else if (found === 0) summary.textContent = cleanMessage;
      else summary.textContent = foundMessage.replace("{n}", formatInt(found));
    }

    if (downloadLink) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(new Blob([result.text], { type: "text/plain" }));
      downloadLink.href = objectUrl;
    }
  }

  input.addEventListener("input", update);
  dashSelect?.addEventListener("change", update);
  quoteSelect?.addEventListener("change", update);
  for (const toggle of toggles) {
    toggle.addEventListener("change", update);
  }

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });

  sampleBtn?.addEventListener("click", () => {
    input.value = sampleText;
    update();
  });

  bindCopy(copyBtn, () => output.value);

  update();
}
