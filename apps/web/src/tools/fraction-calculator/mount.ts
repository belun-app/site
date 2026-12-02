import { calculateFractions } from "@belun/tool-engines/math/fraction-calculator";
import type { FractionOperation } from "@belun/tool-engines/math/fraction-calculator";
import { formatInt, formatNumber } from "../../lib/num";

const OP_SYMBOLS: Record<FractionOperation, string> = {
  add: "+",
  subtract: "−",
  multiply: "×",
  divide: "÷",
};

const ACTIVE_OP_CLASS =
  "w-11 h-11 flex items-center justify-center text-lg font-semibold rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors";
const INACTIVE_OP_CLASS =
  "w-11 h-11 flex items-center justify-center text-lg font-semibold rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";

function formatDecimal(value: number): string {
  if (Number.isInteger(value)) return formatInt(value);
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  const prefix = rounded === value ? "" : "≈ ";
  return prefix + formatNumber(rounded, { maxDecimals: 6 });
}

export function mount(container: HTMLElement): void {
  const inputA = container.querySelector<HTMLInputElement>("[data-a]");
  const inputB = container.querySelector<HTMLInputElement>("[data-b]");
  const opButtons = container.querySelectorAll<HTMLButtonElement>("[data-op]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const mixedRow = container.querySelector<HTMLElement>("[data-mixed-row]");
  const mixedEl = container.querySelector<HTMLElement>("[data-mixed]");
  const decimalEl = container.querySelector<HTMLElement>("[data-decimal]");
  const equationEl = container.querySelector<HTMLElement>("[data-equation]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!inputA || !inputB) return;

  let operation: FractionOperation = "add";

  function update() {
    if (!inputA || !inputB) return;
    const result = calculateFractions(inputA.value, operation, inputB.value);

    if (errorEl) {
      const message =
        result.error === "bad-input"
          ? (errorEl.dataset.msgBadInput ?? "")
          : result.error === "overflow"
            ? (errorEl.dataset.msgOverflow ?? errorEl.dataset.msgBadInput ?? "")
            : result.error === "divide-by-zero"
              ? (errorEl.dataset.msgDivideByZero ?? "")
              : "";
      errorEl.textContent = message;
      errorEl.classList.toggle("hidden", !message);
    }

    if (!result.valid) {
      if (resultEl) resultEl.textContent = "—";
      if (mixedEl) mixedEl.textContent = "—";
      if (decimalEl) decimalEl.textContent = "—";
      mixedRow?.classList.add("hidden");
      if (equationEl) equationEl.textContent = "";
      return;
    }

    if (resultEl) resultEl.textContent = result.text;
    if (decimalEl) decimalEl.textContent = formatDecimal(result.decimal);

    const hasMixedForm = result.mixedText !== result.text;
    mixedRow?.classList.toggle("hidden", !hasMixedForm);
    if (mixedEl) mixedEl.textContent = hasMixedForm ? result.mixedText : "—";

    if (equationEl) {
      equationEl.textContent = `${inputA.value.trim()} ${OP_SYMBOLS[operation]} ${inputB.value.trim()} = ${result.text}`;
    }
  }

  function setOperation(op: FractionOperation) {
    operation = op;
    for (const btn of opButtons) {
      btn.className = btn.dataset.op === op ? ACTIVE_OP_CLASS : INACTIVE_OP_CLASS;
    }
    update();
  }

  inputA.addEventListener("input", update);
  inputB.addEventListener("input", update);
  for (const btn of opButtons) {
    btn.addEventListener("click", () => setOperation(btn.dataset.op as FractionOperation));
  }

  setOperation("add");
}
