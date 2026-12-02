import { decodeURL, encodeURL } from "@belun/tool-engines/dev/url-encoder";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const btnEncode = container.querySelector<HTMLButtonElement>("[data-btn-encode]");
  const btnDecode = container.querySelector<HTMLButtonElement>("[data-btn-decode]");
  const btnSwap = container.querySelector<HTMLButtonElement>("[data-btn-swap]");
  const status = container.querySelector<HTMLElement>("[data-status]");

  if (!input || !output || !btnEncode || !btnDecode || !btnSwap || !status) return;

  function setStatus(valid: boolean, msg: string) {
    status.textContent = msg;
    status.className = valid
      ? "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50"
      : "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50";
  }

  btnEncode.addEventListener("click", () => {
    if (!input.value) return;
    output.value = encodeURL(input.value);
    setStatus(true, "✓ Encoded");
  });

  btnDecode.addEventListener("click", () => {
    if (!input.value) return;
    const result = decodeURL(input.value);
    if (result.result !== null) {
      output.value = result.result;
      setStatus(true, "✓ Decoded");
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
}
