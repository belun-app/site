import {
  type AngleMode,
  type CalculatorErrorCode,
  evaluateExpression,
  formatNumber,
} from "@belun/tool-engines/math/scientific-calculator";
import { copyWithFeedback } from "../../lib/copy";

const ACTIVE_MODE = ["bg-zinc-900", "dark:bg-zinc-100", "text-white", "dark:text-zinc-900"];
const INACTIVE_MODE = ["bg-white", "dark:bg-zinc-900", "text-zinc-600", "dark:text-zinc-300"];

interface HistoryEntry {
  expression: string;
  result: string;
}

export function mount(container: HTMLElement): void {
  const expressionEl = container.querySelector<HTMLInputElement>("[data-expression]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const memoryEl = container.querySelector<HTMLElement>("[data-memory]");
  const historyEl = container.querySelector<HTMLElement>("[data-history]");
  const copyEl = container.querySelector<HTMLButtonElement>("[data-action='copy']");
  const modeButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-mode]"));

  if (!expressionEl || !resultEl) return;

  const messages: Record<CalculatorErrorCode, string> = {
    empty: "",
    syntax: container.dataset.errSyntax ?? "Invalid expression",
    "unknown-function": container.dataset.errUnknown ?? "Unknown function or constant",
    "division-by-zero": container.dataset.errDivzero ?? "Division by zero",
    domain: container.dataset.errDomain ?? "Result is not a real number",
    overflow: container.dataset.errOverflow ?? "Result is too large to display",
  };
  const copiedLabel = container.dataset.labelCopied;

  let angleMode: AngleMode = "deg";
  let memory = 0;
  let memorySet = false;
  const history: HistoryEntry[] = [];

  function currentValue(): number | null {
    return evaluateExpression(expressionEl?.value ?? "", angleMode).value;
  }

  function renderMemory(): void {
    if (!memoryEl) return;
    memoryEl.textContent = memorySet ? `M = ${formatNumber(memory)}` : "";
  }

  function renderHistory(): void {
    if (!historyEl) return;

    if (history.length === 0) {
      historyEl.innerHTML = `<li class="px-4 py-3 text-sm text-zinc-400 dark:text-zinc-500">${
        container.dataset.historyEmpty ?? "No calculations yet."
      }</li>`;
      return;
    }

    historyEl.innerHTML = history
      .map(
        (entry, index) => `<li>
          <button
            type="button"
            data-history-index="${index}"
            class="w-full text-left px-4 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <span class="block text-xs text-zinc-500 dark:text-zinc-400 truncate">${escapeHtml(
              entry.expression,
            )}</span>
            <span class="block text-sm font-medium tabular-nums text-zinc-900 dark:text-zinc-100">= ${escapeHtml(
              entry.result,
            )}</span>
          </button>
        </li>`,
      )
      .join("");
  }

  function update(): void {
    if (!expressionEl || !resultEl) return;
    const raw = expressionEl.value;
    const result = evaluateExpression(raw, angleMode);

    if (result.errorCode === "empty") {
      resultEl.textContent = "0";
      if (errorEl) errorEl.textContent = "";
      return;
    }

    if (result.errorCode) {
      // Mid-typing states like "2+" are expected, so keep the last valid number visible.
      resultEl.textContent = "—";
      if (errorEl) errorEl.textContent = messages[result.errorCode];
      return;
    }

    resultEl.textContent = result.formatted;
    if (errorEl) errorEl.textContent = "";
  }

  function insert(text: string): void {
    if (!expressionEl) return;
    const start = expressionEl.selectionStart ?? expressionEl.value.length;
    const end = expressionEl.selectionEnd ?? expressionEl.value.length;
    const value = expressionEl.value;

    expressionEl.value = value.slice(0, start) + text + value.slice(end);
    const caret = start + text.length;
    expressionEl.focus();
    expressionEl.setSelectionRange(caret, caret);
    update();
  }

  function backspace(): void {
    if (!expressionEl) return;
    const start = expressionEl.selectionStart ?? expressionEl.value.length;
    const end = expressionEl.selectionEnd ?? expressionEl.value.length;
    const value = expressionEl.value;

    if (start !== end) {
      expressionEl.value = value.slice(0, start) + value.slice(end);
      expressionEl.focus();
      expressionEl.setSelectionRange(start, start);
    } else if (start > 0) {
      expressionEl.value = value.slice(0, start - 1) + value.slice(start);
      expressionEl.focus();
      expressionEl.setSelectionRange(start - 1, start - 1);
    }
    update();
  }

  function equals(): void {
    if (!expressionEl) return;
    const expression = expressionEl.value.trim();
    if (!expression) return;

    const result = evaluateExpression(expression, angleMode);
    update();
    if (result.errorCode) return;

    history.unshift({ expression, result: result.formatted });
    if (history.length > 8) history.pop();
    renderHistory();
  }

  function setMode(mode: AngleMode): void {
    angleMode = mode;
    for (const button of modeButtons) {
      const isActive = button.dataset.mode === mode;
      button.classList.remove(...(isActive ? INACTIVE_MODE : ACTIVE_MODE));
      button.classList.add(...(isActive ? ACTIVE_MODE : INACTIVE_MODE));
      button.setAttribute("aria-pressed", String(isActive));
    }
    update();
  }

  container.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-insert],[data-action],[data-mode],[data-history-index]",
    );
    if (!target) return;

    if (target.dataset.insert !== undefined) {
      insert(target.dataset.insert);
      return;
    }

    if (target.dataset.mode) {
      setMode(target.dataset.mode === "rad" ? "rad" : "deg");
      return;
    }

    if (target.dataset.historyIndex !== undefined && expressionEl) {
      const entry = history[Number(target.dataset.historyIndex)];
      if (entry) {
        expressionEl.value = entry.expression;
        expressionEl.focus();
        update();
      }
      return;
    }

    switch (target.dataset.action) {
      case "equals":
        equals();
        break;
      case "clear":
        expressionEl.value = "";
        expressionEl.focus();
        update();
        break;
      case "backspace":
        backspace();
        break;
      case "memory-store": {
        const value = currentValue();
        if (value !== null) {
          memory = value;
          memorySet = true;
          renderMemory();
        }
        break;
      }
      case "memory-recall":
        if (memorySet) insert(formatNumber(memory));
        break;
      case "memory-add": {
        const value = currentValue();
        if (value !== null) {
          memory += value;
          memorySet = true;
          renderMemory();
        }
        break;
      }
      case "memory-subtract": {
        const value = currentValue();
        if (value !== null) {
          memory -= value;
          memorySet = true;
          renderMemory();
        }
        break;
      }
      case "memory-clear":
        memory = 0;
        memorySet = false;
        renderMemory();
        break;
      case "copy": {
        const text = resultEl.textContent ?? "";
        if (!text || text === "—" || !copyEl) break;
        void copyWithFeedback(copyEl, text, { copiedLabel });
        break;
      }
    }
  });

  expressionEl.addEventListener("input", update);
  expressionEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      equals();
    } else if (event.key === "Escape") {
      expressionEl.value = "";
      update();
    }
  });

  setMode("deg");
  renderMemory();
  renderHistory();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
