import { checkReadability } from "@belun/tool-engines/text/readability-checker";
import { formatInt, formatNumber } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  if (!textarea) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    fleschScore: get("data-flesch-score"),
    label: get("data-label"),
    gradeLevel: get("data-grade-level"),
    words: get("data-words"),
    sentences: get("data-sentences"),
    syllables: get("data-syllables"),
    avgWords: get("data-avg-words"),
    avgSyllables: get("data-avg-syllables"),
  };

  function update() {
    const result = checkReadability(textarea.value);
    const empty = !textarea.value.trim();

    if (els.fleschScore)
      els.fleschScore.textContent = empty ? "—" : formatNumber(result.fleschScore);
    if (els.label) els.label.textContent = empty ? "—" : result.readabilityLabel;
    if (els.gradeLevel) els.gradeLevel.textContent = empty ? "—" : formatNumber(result.gradeLevel);
    if (els.words) els.words.textContent = formatInt(result.words);
    if (els.sentences) els.sentences.textContent = formatInt(result.sentences);
    if (els.syllables) els.syllables.textContent = formatInt(result.syllables);
    if (els.avgWords)
      els.avgWords.textContent = empty ? "0" : formatNumber(result.avgWordsPerSentence);
    if (els.avgSyllables)
      els.avgSyllables.textContent = empty ? "0" : formatNumber(result.avgSyllablesPerWord);
  }

  textarea.addEventListener("input", update);
  update();
}
