import {
  decodeHtmlEntities,
  encodeHtmlEntities,
} from "@belun/tool-engines/dev/html-entity-encoder";
import { bindCopy } from "../../lib/copy";

const OK =
  "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50";
const WARN =
  "text-xs px-3 py-2 rounded-lg text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50";

/** How many unknown names the status lists before "…". */
const UNKNOWN_SHOWN = 5;

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const btnEncode = container.querySelector<HTMLButtonElement>("[data-btn-encode]");
  const btnDecode = container.querySelector<HTMLButtonElement>("[data-btn-decode]");
  const btnSwap = container.querySelector<HTMLButtonElement>("[data-btn-swap]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const nonAscii = container.querySelector<HTMLInputElement>("[data-non-ascii]");
  const status = container.querySelector<HTMLElement>("[data-status]");

  if (!input || !output || !btnEncode || !btnDecode || !btnSwap || !status) return;

  // Status texts come from the page so each language shows its own.
  const d = container.dataset;
  const label = {
    encoded: d.labelEncoded || "✓ Encoded",
    decoded: d.labelDecoded || "✓ Decoded ({n} replaced)",
    none: d.labelNone || "No entities found, the text is unchanged",
    unknown: d.labelUnknown || "Not in the HTML standard, left as typed: {list}",
  };

  function clearStatus() {
    status.textContent = "";
    status.className = "";
  }

  function setStatus(ok: boolean, msg: string) {
    status.textContent = msg;
    status.className = ok ? OK : WARN;
  }

  btnEncode.addEventListener("click", () => {
    if (!input.value) {
      output.value = "";
      clearStatus();
      return;
    }
    output.value = encodeHtmlEntities(input.value, nonAscii?.checked ?? false);
    setStatus(true, label.encoded);
  });

  btnDecode.addEventListener("click", () => {
    if (!input.value) {
      output.value = "";
      clearStatus();
      return;
    }
    const res = decodeHtmlEntities(input.value);
    output.value = res.result;
    const parts: string[] = [];
    const partial = res.unknown.length > 0;
    if (res.decoded > 0) {
      const done = label.decoded.replace("{n}", String(res.decoded));
      // A result with names left undecoded is not a plain success: no check mark.
      parts.push(partial ? done.replace(/^✓\s*/, "") : done);
    } else if (!partial) parts.push(label.none);
    if (partial) {
      const shown = res.unknown.slice(0, UNKNOWN_SHOWN).join(" ");
      const more = res.unknown.length > UNKNOWN_SHOWN ? " …" : "";
      parts.push(label.unknown.replace("{list}", shown + more));
    }
    setStatus(res.decoded > 0 && !partial, parts.join(". "));
  });

  btnSwap.addEventListener("click", () => {
    const tmp = input.value;
    input.value = output.value;
    output.value = tmp;
    clearStatus();
  });

  bindCopy(btnCopy, () => output.value);
}
