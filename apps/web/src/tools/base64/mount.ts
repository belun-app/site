import { decodeBase64, encodeBase64 } from "@belun/tool-engines/dev/base64";
import { bindCopy } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const btnEncode = container.querySelector<HTMLButtonElement>("[data-btn-encode]");
  const btnDecode = container.querySelector<HTMLButtonElement>("[data-btn-decode]");
  const btnSwap = container.querySelector<HTMLButtonElement>("[data-btn-swap]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const status = container.querySelector<HTMLElement>("[data-status]");

  if (!input || !output || !btnEncode || !btnDecode || !btnSwap || !btnCopy || !status) return;

  function setStatus(valid: boolean, msg: string) {
    status.textContent = msg;
    status.className = valid
      ? "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50"
      : "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50";
  }

  btnEncode.addEventListener("click", () => {
    if (!input.value) return;
    output.value = encodeBase64(input.value);
    setStatus(true, "✓ Encoded to Base64");
  });

  btnDecode.addEventListener("click", () => {
    if (!input.value) return;
    const result = decodeBase64(input.value);
    if (result.result !== null) {
      output.value = result.result;
      setStatus(true, "✓ Decoded from Base64");
    } else {
      setStatus(false, `✕ ${result.error}`);
    }
  });

  btnSwap.addEventListener("click", () => {
    const tmp = input.value;
    input.value = output.value;
    output.value = tmp;
    status.textContent = "";
    status.className = "";
  });

  bindCopy(btnCopy, () => output.value);
}
