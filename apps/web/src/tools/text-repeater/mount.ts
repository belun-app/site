import { MAX_REPETITIONS, repeatText } from "@belun/tool-engines/text/text-repeater";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const countInput = container.querySelector<HTMLInputElement>("[data-count]");
  const separatorSelect = container.querySelector<HTMLSelectElement>("[data-separator]");
  const customWrap = container.querySelector<HTMLElement>("[data-custom-wrap]");
  const customInput = container.querySelector<HTMLInputElement>("[data-custom-separator]");
  const numberedInput = container.querySelector<HTMLInputElement>("[data-numbered]");
  const trailingInput = container.querySelector<HTMLInputElement>("[data-trailing]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");

  if (!input || !output) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const stats = {
    repetitions: get("data-stat-repetitions"),
    characters: get("data-stat-characters"),
    words: get("data-stat-words"),
    lines: get("data-stat-lines"),
  };

  function currentSeparator(): string {
    const value = separatorSelect?.value ?? "";
    if (value === "custom") return customInput?.value ?? "";
    return value;
  }

  function update() {
    if (customWrap) {
      customWrap.classList.toggle("hidden", separatorSelect?.value !== "custom");
    }

    const requested = Number.parseInt(countInput?.value ?? "10", 10);
    const count = Number.isFinite(requested) ? requested : 10;

    const result = repeatText(input.value, {
      count,
      separator: currentSeparator(),
      numbered: numberedInput?.checked ?? false,
      trailingSeparator: trailingInput?.checked ?? false,
    });

    output.value = result.text;

    if (stats.repetitions) stats.repetitions.textContent = formatInt(result.repetitions);
    if (stats.characters) stats.characters.textContent = formatInt(result.characters);
    if (stats.words) stats.words.textContent = formatInt(result.words);
    if (stats.lines) stats.lines.textContent = formatInt(result.lines);

    if (noticeEl) {
      const truncatedTemplate =
        noticeEl.dataset.truncatedMsg ??
        "Output stopped at {n} copies — the character limit was reached.";
      const maxTemplate = noticeEl.dataset.maxMsg ?? "The maximum is {n} repetitions.";

      if (result.truncated) {
        noticeEl.textContent = truncatedTemplate.replace("{n}", formatInt(result.repetitions));
        noticeEl.classList.remove("hidden");
      } else if (count > MAX_REPETITIONS) {
        noticeEl.textContent = maxTemplate.replace("{n}", formatInt(MAX_REPETITIONS));
        noticeEl.classList.remove("hidden");
      } else {
        noticeEl.textContent = "";
        noticeEl.classList.add("hidden");
      }
    }
  }

  input.addEventListener("input", update);
  countInput?.addEventListener("input", update);
  separatorSelect?.addEventListener("change", update);
  customInput?.addEventListener("input", update);
  numberedInput?.addEventListener("change", update);
  trailingInput?.addEventListener("change", update);

  bindCopy(copyBtn, () => output.value);

  downloadBtn?.addEventListener("click", () => {
    if (!output.value) return;
    const blob = new Blob([output.value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "repeated-text.txt";
    link.click();
    URL.revokeObjectURL(url);
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    update();
    input.focus();
  });

  update();
}
