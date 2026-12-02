import { type CaseType, convertCase } from "@belun/tool-engines/text/text-case-converter";
import { bindCopy } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const caseButtons = container.querySelectorAll<HTMLButtonElement>("[data-case]");

  if (!input || !output) return;

  let activeCase: CaseType = "upper";

  function update() {
    const result = convertCase(input.value, activeCase);
    output.value = result.output;
  }

  for (const btn of caseButtons) {
    btn.addEventListener("click", () => {
      for (const b of caseButtons) {
        b.classList.remove("bg-zinc-900", "dark:bg-zinc-100", "text-white", "dark:text-zinc-900");
        b.classList.add("bg-white", "dark:bg-zinc-800", "text-zinc-700", "dark:text-zinc-300");
      }
      btn.classList.remove("bg-white", "dark:bg-zinc-800", "text-zinc-700", "dark:text-zinc-300");
      btn.classList.add("bg-zinc-900", "dark:bg-zinc-100", "text-white", "dark:text-zinc-900");
      activeCase = btn.dataset.case as CaseType;
      update();
    });
  }

  input.addEventListener("input", update);

  bindCopy(copyBtn, () => output.value);
}
