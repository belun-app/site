/**
 * «1500 символов — это сколько слов»: converts a volume with the averages the page measured
 * at build time and passes in `data-*`. The page is served with a worked example in place.
 */
import {
  type Volume,
  type VolumeUnit,
  convertVolume,
  parseVolume,
} from "@belun/tool-engines/text/word-counter";
import { formatNumber, pageLang } from "../../lib/num";

const UNITS: readonly string[] = ["characters", "noSpaces", "words", "pages", "sentences"];

/** An estimate is shown to two or three significant digits, never to a unit. */
function soft(n: number): string {
  if (n < 10) return formatNumber(n, { maxDecimals: n < 1 ? 2 : 1 });
  const step = n < 100 ? 1 : n < 1000 ? 5 : n < 10_000 ? 10 : 100;
  return formatNumber(Math.round(n / step) * step, { maxDecimals: 0 });
}

export function mountConverter(root: HTMLElement): void {
  const input = root.querySelector<HTMLInputElement>("[data-volume-input]");
  const unit = root.querySelector<HTMLSelectElement>("[data-volume-unit]");
  const results = root.querySelector<HTMLElement>("[data-volume-results]");
  const error = root.querySelector<HTMLElement>("[data-volume-error]");
  if (!input || !unit || !results || !error) return;

  const ratios = {
    perWord: Number(root.dataset.perWord),
    perWordNoSpaces: Number(root.dataset.perWordNoSpaces),
    perSentence: Number(root.dataset.perSentence),
    // English pages are measured in words; the Russian page has no such numbers.
    pageWords: Number(root.dataset.pageWords) || undefined,
    densePageWords: Number(root.dataset.densePageWords) || undefined,
  };

  function render() {
    if (!input || !unit || !results || !error) return;
    const typed = input.value.trim();
    const parsed = parseVolume(typed, pageLang());
    // "250 слов" typed into the box names the unit by itself.
    if (parsed?.unit) unit.value = parsed.unit;
    const name: VolumeUnit = UNITS.includes(unit.value) ? (unit.value as VolumeUnit) : "characters";
    const volume = parsed ? convertVolume(parsed.value, name, ratios) : null;
    error.hidden = !(typed && !volume);
    results.hidden = !volume;
    if (!volume) return;
    for (const key of Object.keys(volume) as (keyof Volume)[]) {
      const el = results.querySelector<HTMLElement>(`[data-volume-out="${key}"]`);
      if (!el) continue;
      // Sentences come whole: there is no 0.3 of one.
      const n = key === "sentences" && volume[key] < 10 ? Math.round(volume[key]) : volume[key];
      const part = key === "sentences" && volume[key] < 1;
      el.textContent = key === name ? formatNumber(volume[key]) : part ? "< 1" : `≈ ${soft(n)}`;
    }
  }
  input.addEventListener("input", render);
  unit.addEventListener("change", () => {
    // Choosing a unit by hand wins over a unit typed earlier.
    const parsed = parseVolume(input.value, pageLang());
    if (parsed?.unit) input.value = formatNumber(parsed.value, { grouping: false });
    render();
  });
  render();
}
