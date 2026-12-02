import { type LineSortMode, sortLines } from "@belun/tool-engines/text/text-line-sorter";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const modeSelect = container.querySelector<HTMLSelectElement>("[data-mode]");
  const caseSensitive = container.querySelector<HTMLInputElement>("[data-case-sensitive]");
  const removeDuplicates = container.querySelector<HTMLInputElement>("[data-remove-duplicates]");
  const trimLines = container.querySelector<HTMLInputElement>("[data-trim]");
  const removeEmpty = container.querySelector<HTMLInputElement>("[data-remove-empty]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");

  const stats = {
    inputLines: container.querySelector<HTMLElement>("[data-input-lines]"),
    outputLines: container.querySelector<HTMLElement>("[data-output-lines]"),
    duplicates: container.querySelector<HTMLElement>("[data-duplicates-removed]"),
  };

  const toggles = [caseSensitive, removeDuplicates, trimLines, removeEmpty];

  function update() {
    const result = sortLines(input.value, {
      mode: (modeSelect?.value as LineSortMode) ?? "alpha-asc",
      caseSensitive: caseSensitive?.checked ?? false,
      removeDuplicates: removeDuplicates?.checked ?? false,
      trimLines: trimLines?.checked ?? false,
      removeEmpty: removeEmpty?.checked ?? false,
    });

    output.value = result.output;
    if (stats.inputLines) stats.inputLines.textContent = formatInt(result.inputLines);
    if (stats.outputLines) stats.outputLines.textContent = formatInt(result.outputLines);
    if (stats.duplicates) stats.duplicates.textContent = formatInt(result.duplicatesRemoved);
  }

  input.addEventListener("input", update);
  modeSelect?.addEventListener("change", update);
  for (const toggle of toggles) toggle?.addEventListener("change", update);

  bindCopy(copyBtn, () => output.value);

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });

  update();
}
