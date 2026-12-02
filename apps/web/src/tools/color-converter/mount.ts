import { convertColor } from "@belun/tool-engines/dev/color-converter";
import { copyWithFeedback } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>("[data-input]");
  const picker = container.querySelector<HTMLInputElement>("[data-picker]");
  const swatch = container.querySelector<HTMLElement>("[data-swatch]");
  if (!input) return;

  const get = (sel: string) => container.querySelector<HTMLElement>(`[${sel}]`);

  const els = {
    hex: get("data-hex"),
    rgb: get("data-rgb"),
    hsl: get("data-hsl"),
    hsv: get("data-hsv"),
  };

  function update(value: string) {
    const result = convertColor(value);
    if (result.valid) {
      if (els.hex) els.hex.textContent = result.hex;
      if (els.rgb) els.rgb.textContent = result.rgb;
      if (els.hsl) els.hsl.textContent = result.hsl;
      if (els.hsv) els.hsv.textContent = result.hsv;
      if (swatch) swatch.style.backgroundColor = result.hex;
      if (picker) picker.value = result.hex;
    } else {
      if (els.hex) els.hex.textContent = "—";
      if (els.rgb) els.rgb.textContent = "—";
      if (els.hsl) els.hsl.textContent = "—";
      if (els.hsv) els.hsv.textContent = "—";
    }
  }

  input.addEventListener("input", () => update(input.value));

  if (picker) {
    picker.addEventListener("input", () => {
      input.value = picker.value;
      update(picker.value);
    });
  }

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-copy");
      const sourceEl = key ? get(`data-${key}`) : null;
      const text = sourceEl?.textContent ?? "";
      if (text && text !== "—") {
        void copyWithFeedback(btn, text);
      }
    });
  }

  update(input.value);
}
