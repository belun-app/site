import {
  type RemoveLineBreaksMode,
  removeLineBreaks,
} from "@belun/tool-engines/text/remove-line-breaks";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const SEPARATORS: Record<string, string> = {
  space: " ",
  none: "",
  comma: ", ",
};

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const modeSel = container.querySelector<HTMLSelectElement>("[data-mode]");
  const separatorSel = container.querySelector<HTMLSelectElement>("[data-separator]");
  const customWrap = container.querySelector<HTMLElement>("[data-custom-wrap]");
  const customInput = container.querySelector<HTMLInputElement>("[data-custom-separator]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elLines = container.querySelector<HTMLElement>("[data-lines]");
  const elRemoved = container.querySelector<HTMLElement>("[data-removed]");
  const elChars = container.querySelector<HTMLElement>("[data-chars]");

  function separator(): string {
    const choice = separatorSel?.value ?? "space";
    if (choice === "custom") return customInput?.value ?? "";
    return SEPARATORS[choice] ?? " ";
  }

  function run() {
    const mode: RemoveLineBreaksMode = modeSel?.value === "paragraphs" ? "paragraphs" : "all";
    const result = removeLineBreaks(input.value, { mode, separator: separator() });

    output.value = result.output;
    if (elLines) elLines.textContent = formatInt(result.inputLines);
    if (elRemoved) elRemoved.textContent = formatInt(result.breaksRemoved);
    if (elChars) elChars.textContent = formatInt(result.outputCharacters);
  }

  function toggleCustom() {
    if (!customWrap) return;
    customWrap.classList.toggle("hidden", separatorSel?.value !== "custom");
  }

  input.addEventListener("input", run);
  modeSel?.addEventListener("change", run);
  separatorSel?.addEventListener("change", () => {
    toggleCustom();
    run();
  });
  customInput?.addEventListener("input", run);

  bindCopy(btnCopy, () => output.value);

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      input.value = "";
      output.value = "";
      if (elLines) elLines.textContent = "0";
      if (elRemoved) elRemoved.textContent = "0";
      if (elChars) elChars.textContent = "0";
    });
  }

  toggleCustom();
  run();
}
