import { minifyCss } from "@belun/tool-engines/dev/css-minifier";
import { bindCopy } from "../../lib/copy";
import { formatInt, formatNumber } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");

  if (!input || !output) return;

  const btnMinify = container.querySelector<HTMLButtonElement>("[data-btn-minify]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elOriginalBytes = container.querySelector<HTMLElement>("[data-original-bytes]");
  const elMinifiedBytes = container.querySelector<HTMLElement>("[data-minified-bytes]");
  const elSavings = container.querySelector<HTMLElement>("[data-savings]");

  function run() {
    const result = minifyCss(input.value);
    output.value = result.minified;
    if (elOriginalBytes) elOriginalBytes.textContent = formatInt(result.originalBytes);
    if (elMinifiedBytes) elMinifiedBytes.textContent = formatInt(result.minifiedBytes);
    if (elSavings) elSavings.textContent = formatNumber(result.savingsPercent, { maxDecimals: 1 });
  }

  input.addEventListener("input", run);
  if (btnMinify) btnMinify.addEventListener("click", run);

  bindCopy(btnCopy, () => output.value);

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      input.value = "";
      output.value = "";
      if (elOriginalBytes) elOriginalBytes.textContent = "0";
      if (elMinifiedBytes) elMinifiedBytes.textContent = "0";
      if (elSavings) elSavings.textContent = "0";
    });
  }

  run();
}
