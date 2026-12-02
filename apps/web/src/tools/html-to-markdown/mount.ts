import { htmlToMarkdown } from "@belun/tool-engines/convert/html-to-markdown";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");

  if (!input || !output) return;

  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elLines = container.querySelector<HTMLElement>("[data-lines]");
  const elChars = container.querySelector<HTMLElement>("[data-chars]");

  function run() {
    const result = htmlToMarkdown(input.value);
    output.value = result.markdown;
    if (elLines) elLines.textContent = formatInt(result.lineCount);
    if (elChars) elChars.textContent = formatInt(result.charCount);
  }

  input.addEventListener("input", run);

  bindCopy(btnCopy, () => output.value);

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      input.value = "";
      output.value = "";
      if (elLines) elLines.textContent = "0";
      if (elChars) elChars.textContent = "0";
    });
  }

  run();
}
