import { diffTexts } from "@belun/tool-engines/text/text-diff";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textA = container.querySelector<HTMLTextAreaElement>("[data-text-a]");
  const textB = container.querySelector<HTMLTextAreaElement>("[data-text-b]");
  const btnCompare = container.querySelector<HTMLButtonElement>("[data-btn-compare]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elAdditions = container.querySelector<HTMLElement>("[data-additions]");
  const elDeletions = container.querySelector<HTMLElement>("[data-deletions]");
  const elEqual = container.querySelector<HTMLElement>("[data-equal]");
  const diffOutput = container.querySelector<HTMLElement>("[data-diff-output]");

  if (!textA || !textB || !btnCompare || !diffOutput) return;

  function compare() {
    const result = diffTexts(textA?.value ?? "", textB?.value ?? "");

    if (elAdditions) elAdditions.textContent = formatInt(result.additions);
    if (elDeletions) elDeletions.textContent = formatInt(result.deletions);
    if (elEqual) elEqual.textContent = formatInt(result.equal);

    diffOutput.textContent = "";

    if (result.lines.length === 0) {
      diffOutput.classList.add("hidden");
      return;
    }

    diffOutput.classList.remove("hidden");

    for (const line of result.lines) {
      const row = document.createElement("div");
      row.className = `flex gap-2 px-3 py-0.5 ${
        line.type === "added"
          ? "bg-green-50 dark:bg-green-950/40"
          : line.type === "removed"
            ? "bg-red-50 dark:bg-red-950/40"
            : ""
      }`;

      const prefix = document.createElement("span");
      prefix.className = `select-none w-4 shrink-0 ${
        line.type === "added"
          ? "text-green-600 dark:text-green-400"
          : line.type === "removed"
            ? "text-red-500 dark:text-red-400"
            : "text-zinc-500 dark:text-zinc-400"
      }`;
      prefix.textContent = line.type === "added" ? "+" : line.type === "removed" ? "−" : " ";

      const content = document.createElement("span");
      content.className =
        line.type === "added"
          ? "text-green-900 dark:text-green-200 whitespace-pre-wrap break-all"
          : line.type === "removed"
            ? "text-red-900 dark:text-red-200 whitespace-pre-wrap break-all"
            : "text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-all";
      content.textContent = line.text;

      row.appendChild(prefix);
      row.appendChild(content);
      diffOutput.appendChild(row);
    }
  }

  btnCompare.addEventListener("click", compare);

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      textA.value = "";
      textB.value = "";
      diffOutput.textContent = "";
      diffOutput.classList.add("hidden");
      if (elAdditions) elAdditions.textContent = "0";
      if (elDeletions) elDeletions.textContent = "0";
      if (elEqual) elEqual.textContent = "0";
    });
  }
}
