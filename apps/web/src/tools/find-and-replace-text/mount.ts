import { findAndReplace } from "@belun/tool-engines/text/find-and-replace-text";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const STRINGS = {
  en: {
    badRegex: (message: string) => `Invalid regular expression: ${message}`,
    limit: "Stopped after 100,000 matches — the rest of the text was left alone.",
  },
  ru: {
    badRegex: (message: string) => `Ошибка в регулярном выражении: ${message}`,
    limit: "Остановлено после 100 000 совпадений — остальной текст не тронут.",
  },
};

export function mount(container: HTMLElement): void {
  const t = document.documentElement.lang === "ru" ? STRINGS.ru : STRINGS.en;

  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const findField = container.querySelector<HTMLInputElement>("[data-find]");
  const replaceField = container.querySelector<HTMLInputElement>("[data-replace]");
  if (!input || !output || !findField || !replaceField) return;

  const useRegex = container.querySelector<HTMLInputElement>("[data-regex]");
  const caseSensitive = container.querySelector<HTMLInputElement>("[data-case-sensitive]");
  const wholeWord = container.querySelector<HTMLInputElement>("[data-whole-word]");
  const preserveCase = container.querySelector<HTMLInputElement>("[data-preserve-case]");
  const firstOnly = container.querySelector<HTMLInputElement>("[data-first-only]");
  const toggles = [useRegex, caseSensitive, wholeWord, preserveCase, firstOnly];

  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const applyBtn = container.querySelector<HTMLButtonElement>("[data-apply]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const errorBox = container.querySelector<HTMLElement>("[data-error]");

  const stats = {
    matches: container.querySelector<HTMLElement>("[data-matches]"),
    replacements: container.querySelector<HTMLElement>("[data-replacements]"),
    lines: container.querySelector<HTMLElement>("[data-lines-affected]"),
  };

  function update() {
    const result = findAndReplace(input.value, findField.value, replaceField.value, {
      useRegex: useRegex?.checked ?? false,
      caseSensitive: caseSensitive?.checked ?? false,
      wholeWord: wholeWord?.checked ?? false,
      preserveCase: preserveCase?.checked ?? false,
      firstOnly: firstOnly?.checked ?? false,
    });

    output.value = result.output;
    if (stats.matches) stats.matches.textContent = formatInt(result.matchCount);
    if (stats.replacements) stats.replacements.textContent = formatInt(result.replacements);
    if (stats.lines) stats.lines.textContent = formatInt(result.linesAffected);

    if (errorBox) {
      let message = "";
      if (!result.valid) message = t.badRegex(result.error);
      else if (result.limitReached) message = t.limit;

      errorBox.textContent = message;
      errorBox.classList.toggle("hidden", message === "");
    }
  }

  input.addEventListener("input", update);
  findField.addEventListener("input", update);
  replaceField.addEventListener("input", update);
  for (const toggle of toggles) toggle?.addEventListener("change", update);

  bindCopy(copyBtn, () => output.value);

  applyBtn?.addEventListener("click", () => {
    if (!output.value) return;
    input.value = output.value;
    update();
    input.focus();
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });

  update();
}
