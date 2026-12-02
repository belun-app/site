import { generateUuids } from "@belun/tool-engines/dev/uuid-generator";
import { copyWithFeedback } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const countInput = container.querySelector<HTMLInputElement>("[data-count]");
  const uppercaseToggle = container.querySelector<HTMLInputElement>("[data-uppercase]");
  const generateBtn = container.querySelector<HTMLButtonElement>("[data-btn-generate]");
  const copyAllBtn = container.querySelector<HTMLButtonElement>("[data-btn-copy-all]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const outputWrap = container.querySelector<HTMLElement>("[data-output-wrap]");

  if (!generateBtn || !output || !outputWrap) return;

  const outputEl = output;
  const outputWrapEl = outputWrap;

  function generate() {
    const count = countInput ? Number.parseInt(countInput.value, 10) || 1 : 1;
    const uppercase = uppercaseToggle ? uppercaseToggle.checked : false;
    const result = generateUuids(count, uppercase);

    outputEl.innerHTML = "";
    for (const uuid of result.uuids) {
      const row = document.createElement("div");
      row.className = "flex items-center gap-2 rounded-lg bg-zinc-50 px-4 py-2 dark:bg-zinc-800/50";

      const span = document.createElement("span");
      span.className = "flex-1 font-mono text-sm break-all";
      span.textContent = uuid;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Copy";
      btn.className =
        "shrink-0 rounded-lg bg-zinc-200 px-3 py-1 text-xs transition-colors hover:bg-zinc-300 dark:bg-zinc-700 dark:hover:bg-zinc-600";
      btn.addEventListener("click", () => {
        void copyWithFeedback(btn, uuid);
      });

      row.appendChild(span);
      row.appendChild(btn);
      outputEl.appendChild(row);
    }

    outputWrapEl.classList.remove("hidden");
  }

  generateBtn.addEventListener("click", generate);

  if (copyAllBtn) {
    const copyAllBtnEl = copyAllBtn;
    copyAllBtnEl.addEventListener("click", () => {
      const spans = outputEl.querySelectorAll<HTMLSpanElement>("span");
      const text = Array.from(spans)
        .map((s) => s.textContent ?? "")
        .join("\n");
      void copyWithFeedback(copyAllBtnEl, text);
    });
  }

  generate();
}
