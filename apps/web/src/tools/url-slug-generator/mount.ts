import { type SlugSeparator, slugify } from "@belun/tool-engines/convert/url-slug-generator";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLInputElement>("[data-output]");
  if (!input || !output) return;

  const separatorSelect = container.querySelector<HTMLSelectElement>("[data-separator]");
  const lowercaseToggle = container.querySelector<HTMLInputElement>("[data-lowercase]");
  const lengthEl = container.querySelector<HTMLElement>("[data-length]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");

  function update() {
    if (!input || !output) return;
    const separator = (separatorSelect?.value as SlugSeparator) ?? "-";
    const lowercase = lowercaseToggle ? lowercaseToggle.checked : true;
    const result = slugify(input.value, { separator, lowercase });
    output.value = result.slug;
    if (lengthEl) lengthEl.textContent = formatInt(result.length);
  }

  input.addEventListener("input", update);
  separatorSelect?.addEventListener("change", update);
  lowercaseToggle?.addEventListener("change", update);

  bindCopy(copyBtn, () => output.value);

  update();
}
