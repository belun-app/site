import { checkPlagiarism } from "@belun/tool-engines/text/plagiarism-checker";
import { formatInt, formatPercent } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textareaA = container.querySelector<HTMLTextAreaElement>("[data-source]");
  const textareaB = container.querySelector<HTMLTextAreaElement>("[data-compare]");
  const btn = container.querySelector<HTMLButtonElement>("[data-btn-check]");

  if (!textareaA || !textareaB || !btn) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    similarity: get("data-similarity"),
    bar: get("data-bar"),
    matchingSentences: get("data-matching-sentences"),
    totalSentences: get("data-total-sentences"),
    commonWords: get("data-common-words"),
    wordsA: get("data-words-a"),
    wordsB: get("data-words-b"),
    results: get("data-results"),
    label: get("data-label"),
  };

  function update() {
    const result = checkPlagiarism(textareaA.value, textareaB.value);

    if (els.similarity) els.similarity.textContent = formatPercent(result.similarityPercent);
    if (els.bar) {
      els.bar.style.width = `${result.similarityPercent}%`;
      els.bar.className = barColor(result.similarityPercent);
    }
    if (els.matchingSentences)
      els.matchingSentences.textContent = formatInt(result.matchingSentences);
    if (els.totalSentences) els.totalSentences.textContent = formatInt(result.totalSentencesA);
    if (els.commonWords) els.commonWords.textContent = formatInt(result.commonWords);
    if (els.wordsA) els.wordsA.textContent = formatInt(result.uniqueWordsA);
    if (els.wordsB) els.wordsB.textContent = formatInt(result.uniqueWordsB);

    if (els.label)
      els.label.textContent = similarityLabel(result.similarityPercent, container.dataset);
    if (els.results) els.results.classList.remove("hidden");
  }

  btn.addEventListener("click", update);
}

function barColor(pct: number): string {
  return `h-3 rounded-full transition-all duration-500 ${pct < 20 ? "bg-green-500" : pct < 50 ? "bg-yellow-500" : "bg-red-500"}`;
}

function similarityLabel(pct: number, d: DOMStringMap): string {
  if (pct < 20) return d.labelLow ?? "Low similarity";
  if (pct < 50) return d.labelModerate ?? "Moderate similarity";
  return d.labelHigh ?? "High similarity";
}
