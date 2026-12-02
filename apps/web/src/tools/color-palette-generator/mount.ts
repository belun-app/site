import {
  type PaletteColor,
  type PaletteType,
  generatePalette,
} from "@belun/tool-engines/dev/color-palette-generator";
import { copyWithFeedback } from "../../lib/copy";

const COPY_FEEDBACK_MS = 1200;

export function mount(container: HTMLElement): void {
  const picker = container.querySelector<HTMLInputElement>("[data-color-picker]");
  const hexInput = container.querySelector<HTMLInputElement>("[data-hex]");
  const typeSelect = container.querySelector<HTMLSelectElement>("[data-type]");
  const paletteEl = container.querySelector<HTMLElement>("[data-palette]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  if (!picker || !hexInput || !typeSelect || !paletteEl) return;

  const copiedLabel = container.dataset.labelCopied;

  function copyButton(text: string): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = text;
    btn.title = text;
    btn.className =
      "block w-full truncate rounded-lg px-2 py-1 text-left font-mono text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";
    btn.addEventListener("click", () => {
      void copyWithFeedback(btn, text, { copiedLabel, duration: COPY_FEEDBACK_MS });
    });
    return btn;
  }

  function renderSwatch(color: PaletteColor): HTMLElement {
    const card = document.createElement("div");
    card.className =
      "overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900";

    const block = document.createElement("button");
    block.type = "button";
    block.style.backgroundColor = color.hex;
    block.className =
      "flex h-24 w-full items-end justify-start p-2 font-mono text-xs font-semibold transition-opacity hover:opacity-90";
    block.style.color = color.luminance > 0.4 ? "#18181b" : "#fafafa";
    block.textContent = color.hex;
    block.addEventListener("click", () => {
      void copyWithFeedback(block, color.hex, { copiedLabel, duration: COPY_FEEDBACK_MS });
    });

    const codes = document.createElement("div");
    codes.className = "space-y-0.5 p-2";
    codes.append(copyButton(color.rgb), copyButton(color.hsl));

    card.append(block, codes);
    return card;
  }

  function render(): void {
    const result = generatePalette(hexInput?.value ?? "", typeSelect?.value as PaletteType);
    if (errorEl) errorEl.classList.toggle("hidden", result.valid || !hexInput?.value.trim());
    if (!result.valid || !paletteEl) return;
    paletteEl.innerHTML = "";
    for (const color of result.colors) {
      paletteEl.appendChild(renderSwatch(color));
    }
  }

  picker.addEventListener("input", () => {
    hexInput.value = picker.value;
    render();
  });

  hexInput.addEventListener("input", () => {
    const result = generatePalette(hexInput.value, typeSelect.value as PaletteType);
    if (result.valid) picker.value = result.baseHex;
    render();
  });

  typeSelect.addEventListener("change", render);

  render();
}
