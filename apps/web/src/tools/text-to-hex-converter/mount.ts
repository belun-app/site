import { hexToText, textToHex } from "@belun/tool-engines/dev/text-to-hex-converter";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textEl = container.querySelector<HTMLTextAreaElement>("[data-text]");
  const hexEl = container.querySelector<HTMLTextAreaElement>("[data-hex]");
  const copyTextBtn = container.querySelector<HTMLButtonElement>("[data-copy-text]");
  const copyHexBtn = container.querySelector<HTMLButtonElement>("[data-copy-hex]");
  const charsEl = container.querySelector<HTMLElement>("[data-chars]");
  const bytesEl = container.querySelector<HTMLElement>("[data-bytes]");

  if (!textEl || !hexEl) return;

  let updating = false;

  function updateStats(charCount: number, byteCount: number): void {
    if (charsEl) charsEl.textContent = formatInt(charCount);
    if (bytesEl) bytesEl.textContent = formatInt(byteCount);
  }

  textEl.addEventListener("input", () => {
    if (updating) return;
    updating = true;
    const result = textToHex(textEl.value);
    hexEl.value = result.hex;
    hexEl.setAttribute("aria-invalid", "false");
    updateStats(result.charCount, result.byteCount);
    updating = false;
  });

  hexEl.addEventListener("input", () => {
    if (updating) return;
    updating = true;
    const result = hexToText(hexEl.value);
    if (result.isValid) {
      textEl.value = result.text;
      hexEl.setAttribute("aria-invalid", "false");
      updateStats(result.charCount, result.byteCount);
    } else {
      hexEl.setAttribute("aria-invalid", "true");
    }
    updating = false;
  });

  function copyValue(btn: HTMLButtonElement, value: string): void {
    if (!value) return;
    void copyWithFeedback(btn, value);
  }

  copyTextBtn?.addEventListener("click", () => copyValue(copyTextBtn, textEl.value));
  copyHexBtn?.addEventListener("click", () => copyValue(copyHexBtn, hexEl.value));
}
