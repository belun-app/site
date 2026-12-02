import { generatePassword } from "@belun/tool-engines/utility/random-password-generator";
import { copyWithFeedback } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const lengthSlider = container.querySelector<HTMLInputElement>("[data-length-slider]");
  const lengthInput = container.querySelector<HTMLInputElement>("[data-length-input]");
  const cbUpper = container.querySelector<HTMLInputElement>("[data-cb-upper]");
  const cbLower = container.querySelector<HTMLInputElement>("[data-cb-lower]");
  const cbNumbers = container.querySelector<HTMLInputElement>("[data-cb-numbers]");
  const cbSymbols = container.querySelector<HTMLInputElement>("[data-cb-symbols]");
  const passwordEl = container.querySelector<HTMLElement>("[data-password]");
  const strengthLabel = container.querySelector<HTMLElement>("[data-strength-label]");
  const strengthBar = container.querySelector<HTMLElement>("[data-strength-bar]");
  const entropyEl = container.querySelector<HTMLElement>("[data-entropy]");
  const btnGenerate = container.querySelector<HTMLButtonElement>("[data-btn-generate]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");

  if (!lengthSlider || !lengthInput || !btnGenerate) return;

  const STRENGTH_CONFIG = {
    weak: { label: "Weak", color: "bg-red-500", width: "25%" },
    fair: { label: "Fair", color: "bg-yellow-500", width: "50%" },
    strong: { label: "Strong", color: "bg-blue-500", width: "75%" },
    "very-strong": { label: "Very Strong", color: "bg-green-500", width: "100%" },
  };

  function getOptions() {
    return {
      length: Number(lengthSlider?.value),
      uppercase: cbUpper?.checked ?? true,
      lowercase: cbLower?.checked ?? true,
      numbers: cbNumbers?.checked ?? true,
      symbols: cbSymbols?.checked ?? false,
    };
  }

  function generate() {
    const result = generatePassword(getOptions());

    if (passwordEl) {
      passwordEl.textContent = result.password || "Select at least one character set";
    }

    const cfg = STRENGTH_CONFIG[result.strength];
    if (strengthLabel) strengthLabel.textContent = result.password ? cfg.label : "—";
    if (strengthBar) {
      strengthBar.className = `h-full rounded-full transition-all duration-300 ${result.password ? cfg.color : "bg-zinc-400"}`;
      strengthBar.style.width = result.password ? cfg.width : "0%";
    }
    if (entropyEl) entropyEl.textContent = String(result.entropy);
  }

  function syncSliderToInput() {
    const v = Math.min(128, Math.max(4, Number(lengthInput.value) || 16));
    lengthSlider.value = String(v);
    lengthInput.value = String(v);
  }

  function syncInputToSlider() {
    lengthInput.value = lengthSlider.value;
  }

  lengthSlider.addEventListener("input", () => {
    syncInputToSlider();
    generate();
  });

  lengthInput.addEventListener("input", () => {
    syncSliderToInput();
    generate();
  });

  for (const cb of [cbUpper, cbLower, cbNumbers, cbSymbols]) {
    cb?.addEventListener("change", generate);
  }

  btnGenerate.addEventListener("click", generate);

  btnCopy?.addEventListener("click", async () => {
    const text = passwordEl?.textContent ?? "";
    if (!text || text.startsWith("Select")) return;
    await copyWithFeedback(btnCopy, text);
  });

  generate();
}
