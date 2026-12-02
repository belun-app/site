import {
  type WordFrequencyResult,
  classicNausea,
  countWordFrequency,
  toCsv,
} from "@belun/tool-engines/text/word-frequency-counter";
import { formatInt, formatNumber, formatPercent } from "../../lib/num";

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  const caseSensitive = container.querySelector<HTMLInputElement>("[data-case-sensitive]");
  const minLength = container.querySelector<HTMLInputElement>("[data-min-length]");
  const hideCommon = container.querySelector<HTMLInputElement>("[data-hide-common]");
  const totalEl = container.querySelector<HTMLElement>("[data-total-words]");
  const uniqueEl = container.querySelector<HTMLElement>("[data-unique-words]");
  const waterEl = container.querySelector<HTMLElement>("[data-water]");
  const nauseaEl = container.querySelector<HTMLElement>("[data-nausea]");
  const tbody = container.querySelector<HTMLElement>("[data-results]");
  const empty = container.querySelector<HTMLElement>("[data-empty]");
  const csvBtn = container.querySelector<HTMLButtonElement>("[data-csv]");
  if (!textarea || !tbody) return;

  const csvHeader = (container.dataset.csvHeader ?? "Word,Count,Percent").split(",") as [
    string,
    string,
    string,
  ];
  let last: WordFrequencyResult | null = null;

  function update() {
    if (!textarea || !tbody) return;
    const result = countWordFrequency(textarea.value, {
      caseSensitive: caseSensitive?.checked ?? false,
      minLength: Number.parseInt(minLength?.value ?? "1", 10) || 1,
      excludeStopWords: hideCommon?.checked ?? false,
    });
    last = result;

    if (totalEl) totalEl.textContent = formatInt(result.totalWords);
    if (uniqueEl) uniqueEl.textContent = formatInt(result.uniqueWords);
    if (waterEl) waterEl.textContent = formatPercent(result.stopWordShare, { maxDecimals: 2 });
    if (nauseaEl)
      nauseaEl.textContent = formatNumber(classicNausea(result.maxCount), { decimals: 2 });
    if (csvBtn) csvBtn.disabled = result.entries.length === 0;

    tbody.textContent = "";
    if (empty) empty.classList.toggle("hidden", result.entries.length > 0);

    for (const entry of result.entries.slice(0, 200)) {
      const row = document.createElement("tr");
      row.className = "border-b border-zinc-100 dark:border-zinc-800";

      const wordCell = document.createElement("td");
      wordCell.className = "py-1.5 pr-4 font-medium break-all";
      wordCell.textContent = entry.word;

      const countCell = document.createElement("td");
      countCell.className = "py-1.5 pr-4 text-right tabular-nums";
      countCell.textContent = formatInt(entry.count);

      const pctCell = document.createElement("td");
      pctCell.className = "py-1.5 text-right tabular-nums text-zinc-500 dark:text-zinc-400";
      pctCell.textContent = formatPercent(entry.percentage, { maxDecimals: 2 });

      row.append(wordCell, countCell, pctCell);
      tbody.appendChild(row);
    }
  }

  textarea.addEventListener("input", update);
  caseSensitive?.addEventListener("change", update);
  hideCommon?.addEventListener("change", update);
  minLength?.addEventListener("input", update);

  csvBtn?.addEventListener("click", () => {
    if (!last || last.entries.length === 0) return;
    // BOM so Excel opens Cyrillic and accented words in UTF-8 instead of the ANSI codepage.
    const blob = new Blob(["\ufeff", toCsv(last.entries, csvHeader)], {
      type: "text/csv;charset=utf-8",
    });
    triggerDownload(URL.createObjectURL(blob), "word-frequency.csv");
  });

  update();
}
