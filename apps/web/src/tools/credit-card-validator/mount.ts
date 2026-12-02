import {
  type CardValidationResult,
  validateCardNumber,
} from "@belun/tool-engines/dev/credit-card-validator";

const OK_CLASSES = [
  "border-emerald-300",
  "dark:border-emerald-800",
  "bg-emerald-50",
  "dark:bg-emerald-950",
  "text-emerald-800",
  "dark:text-emerald-200",
];
const BAD_CLASSES = [
  "border-red-300",
  "dark:border-red-800",
  "bg-red-50",
  "dark:bg-red-950",
  "text-red-800",
  "dark:text-red-200",
];
const NEUTRAL_CLASSES = [
  "border-zinc-200",
  "dark:border-zinc-700",
  "bg-zinc-50",
  "dark:bg-zinc-900",
  "text-zinc-600",
  "dark:text-zinc-400",
];

/** Re-place the caret after the same number of digits it sat behind before reformatting. */
function caretAfterDigits(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (formatted[i] >= "0" && formatted[i] <= "9") {
      seen += 1;
      if (seen === digitsBefore) return i + 1;
    }
  }
  return formatted.length;
}

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>("[data-input]");
  const verdict = container.querySelector<HTMLElement>("[data-verdict]");
  if (!input || !verdict) return;

  const verdictText = container.querySelector<HTMLElement>("[data-verdict-text]");
  const issueEl = container.querySelector<HTMLElement>("[data-issue]");
  const details = container.querySelector<HTMLElement>("[data-details]");
  const brandEl = container.querySelector<HTMLElement>("[data-brand]");
  const luhnEl = container.querySelector<HTMLElement>("[data-luhn]");
  const lengthEl = container.querySelector<HTMLElement>("[data-length]");
  const iinEl = container.querySelector<HTMLElement>("[data-iin]");
  const cvvEl = container.querySelector<HTMLElement>("[data-cvv]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const samples = container.querySelectorAll<HTMLButtonElement>("[data-sample]");

  const t = {
    valid: container.dataset.validText ?? "Valid card number",
    invalid: container.dataset.invalidText ?? "Not a valid card number",
    waiting: container.dataset.waitingText ?? "Enter a card number to check it",
    pass: container.dataset.passText ?? "Passes",
    fail: container.dataset.failText ?? "Fails",
    unknown: container.dataset.unknownText ?? "Unrecognised",
    dash: "—",
    digits: container.dataset.digitsWord ?? "digits",
    expected: container.dataset.expectedWord ?? "expected",
    cvvTemplate: container.dataset.cvvTemplate ?? "{n} digits",
    issues: {
      "": "",
      empty: "",
      "non-digits": container.dataset.issueNonDigits ?? "Only digits, spaces, and dashes count.",
      "unknown-brand":
        container.dataset.issueUnknownBrand ??
        "No major card network uses this prefix, so the number cannot be issued.",
      "bad-length":
        container.dataset.issueBadLength ?? "Wrong number of digits for this card network.",
      luhn:
        container.dataset.issueLuhn ??
        "The Luhn checksum does not match — usually a mistyped or swapped digit.",
    } as Record<CardValidationResult["issue"], string>,
  };

  function setVerdict(state: "ok" | "bad" | "neutral", text: string): void {
    if (!verdict) return;
    verdict.classList.remove(...OK_CLASSES, ...BAD_CLASSES, ...NEUTRAL_CLASSES);
    const classes = state === "ok" ? OK_CLASSES : state === "bad" ? BAD_CLASSES : NEUTRAL_CLASSES;
    verdict.classList.add(...classes);
    if (verdictText) verdictText.textContent = text;
  }

  function update(): void {
    if (!input) return;
    const result = validateCardNumber(input.value);

    if (result.digits.length === 0) {
      setVerdict("neutral", t.waiting);
      if (issueEl) issueEl.textContent = "";
      details?.classList.add("hidden");
      return;
    }

    details?.classList.remove("hidden");
    setVerdict(result.valid ? "ok" : "bad", result.valid ? t.valid : t.invalid);
    if (issueEl) issueEl.textContent = t.issues[result.issue] ?? "";

    if (brandEl) brandEl.textContent = result.brand === "unknown" ? t.unknown : result.brandLabel;
    if (luhnEl) luhnEl.textContent = result.luhnValid ? t.pass : t.fail;
    if (lengthEl) {
      const expected = result.expectedLengths.join(", ");
      lengthEl.textContent = expected
        ? `${result.length} ${t.digits} (${t.expected}: ${expected})`
        : `${result.length} ${t.digits}`;
    }
    if (iinEl) iinEl.textContent = result.iin || t.dash;
    if (cvvEl) {
      cvvEl.textContent =
        result.brand === "unknown"
          ? t.dash
          : t.cvvTemplate.replace("{n}", String(result.cvvLength));
    }
  }

  input.addEventListener("input", () => {
    const caret = input.selectionStart ?? input.value.length;
    const digitsBefore = input.value.slice(0, caret).replace(/\D/g, "").length;
    const result = validateCardNumber(input.value);
    if (result.formatted !== input.value) {
      input.value = result.formatted;
      const next = caretAfterDigits(result.formatted, digitsBefore);
      input.setSelectionRange(next, next);
    }
    update();
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    input.focus();
    update();
  });

  for (const button of samples) {
    button.addEventListener("click", () => {
      const value = button.dataset.sample ?? "";
      input.value = validateCardNumber(value).formatted;
      update();
    });
  }

  update();
}
