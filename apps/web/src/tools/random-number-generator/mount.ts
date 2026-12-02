import {
  type RandomNumberErrorCode,
  type SortOrder,
  generateRandomNumbers,
} from "@belun/tool-engines/utility/random-number-generator";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const minInput = container.querySelector<HTMLInputElement>("[data-min]");
  const maxInput = container.querySelector<HTMLInputElement>("[data-max]");
  const countInput = container.querySelector<HTMLInputElement>("[data-count]");
  const uniqueCb = container.querySelector<HTMLInputElement>("[data-unique]");
  const sortSelect = container.querySelector<HTMLSelectElement>("[data-sort]");
  const btnGenerate = container.querySelector<HTMLButtonElement>("[data-btn-generate]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!minInput || !maxInput || !countInput || !btnGenerate || !output) return;

  // Messages come from the page (EN defaults); {count}, {range} and {max} are filled in.
  const d = container.dataset;
  const placeholder = output.textContent?.trim() || "Click Generate to create numbers";
  const messages: Record<Exclude<RandomNumberErrorCode, "">, string> = {
    // Not reachable from this form (Number("") is 0 and browsers have Web Crypto); kept so
    // every engine code has a message.
    "invalid-input": d.msgInvalid ?? "Minimum, maximum and count must be numbers.",
    "no-secure-random": d.msgNoCrypto ?? "This browser cannot generate secure random numbers.",
    "min-greater-than-max": d.msgMinMax ?? "Minimum must be less than or equal to maximum.",
    "too-many": d.msgTooMany ?? "You can generate at most {max} numbers at a time.",
    "unsafe-range":
      d.msgUnsafe ?? "Minimum and maximum must be between -9007199254740991 and 9007199254740991.",
    "range-too-wide": d.msgTooWide ?? "The range is too wide: at most 2^53 different values.",
    "not-enough-unique":
      d.msgNotEnough ?? "Cannot generate {count} unique numbers from a range of only {range}.",
  };
  let showingNumbers = false;

  function generate() {
    const result = generateRandomNumbers({
      min: Number(minInput.value),
      max: Number(maxInput.value),
      count: Number(countInput.value),
      unique: uniqueCb?.checked ?? false,
      sort: (sortSelect?.value as SortOrder) ?? "none",
    });

    const p = result.errorParams ?? {};
    const message = result.errorCode
      ? messages[result.errorCode]
          .replace("{count}", formatInt(p.count ?? 0))
          .replace("{range}", formatInt(p.rangeSize ?? 0))
          .replace("{max}", formatInt(p.max ?? 0))
      : "";
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.toggle("hidden", !message);
    }

    showingNumbers = result.numbers.length > 0;
    if (!showingNumbers) {
      output.textContent = message ? "" : placeholder;
      return;
    }

    output.textContent = result.numbers.join(", ");
  }

  btnGenerate.addEventListener("click", generate);

  for (const el of [uniqueCb, sortSelect]) {
    el?.addEventListener("change", generate);
  }

  btnCopy?.addEventListener("click", async () => {
    const text = output.textContent ?? "";
    if (!text || !showingNumbers) return;
    await copyWithFeedback(btnCopy, text);
  });

  generate();
}
