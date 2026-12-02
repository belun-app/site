import { generateLoremIpsum } from "@belun/tool-engines/text/lorem-ipsum-generator";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const paragraphsInput = container.querySelector<HTMLInputElement>("[data-paragraphs]");
  const wordsSelect = container.querySelector<HTMLSelectElement>("[data-words-per-paragraph]");
  const startCheckbox = container.querySelector<HTMLInputElement>("[data-start-classic]");
  const generateBtn = container.querySelector<HTMLButtonElement>("[data-generate]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const wordCountEl = container.querySelector<HTMLElement>("[data-word-count]");

  if (!generateBtn || !output) return;

  function generate() {
    const paragraphs = Math.max(1, Number.parseInt(paragraphsInput?.value ?? "3", 10) || 3);
    const wordsPerParagraph = Number.parseInt(wordsSelect?.value ?? "100", 10) || 100;
    const startWithLoremIpsum = startCheckbox?.checked ?? true;

    const result = generateLoremIpsum(paragraphs, wordsPerParagraph, startWithLoremIpsum);
    output.value = result.text;
    if (wordCountEl) wordCountEl.textContent = formatInt(result.wordCount);
  }

  generateBtn.addEventListener("click", generate);

  bindCopy(copyBtn, () => output.value);

  generate();
}
