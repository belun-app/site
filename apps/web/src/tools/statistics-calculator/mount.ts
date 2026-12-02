import {
  type StatisticsResult,
  calculateStatisticsFromText,
} from "@belun/tool-engines/math/statistics-calculator";
import { copyWithFeedback } from "../../lib/copy";
import { formatNumber as formatPageNumber } from "../../lib/num";

const SAMPLE_DATA = "12, 15, 15, 18, 21, 24, 24, 24, 27, 30, 33, 48";

type Lang = "en" | "ru";

const TEXT = {
  en: {
    empty: "Paste or type numbers above — commas, spaces, or one per line.",
    noMode: "none",
    noModeNote: "No value repeats, so this set has no mode.",
    modeNote: (n: number, freq: number) =>
      n > 1 ? `${n} values each appear ${freq} times.` : `That value appears ${freq} times.`,
    labels: {
      count: "Count",
      sum: "Sum",
      mean: "Mean",
      median: "Median",
      mode: "Mode",
      range: "Range",
      min: "Minimum",
      max: "Maximum",
      sampleStdDev: "Sample standard deviation",
      populationStdDev: "Population standard deviation",
      sampleVariance: "Sample variance",
      populationVariance: "Population variance",
    },
  },
  ru: {
    empty: "Введите или вставьте числа выше — через запятую, пробел или по одному в строке.",
    noMode: "нет",
    noModeNote: "Ни одно значение не повторяется, поэтому моды у набора нет.",
    modeNote: (n: number, freq: number) =>
      n > 1 ? `${n} значения встречаются по ${freq} раз.` : `Это значение встречается ${freq} раз.`,
    labels: {
      count: "Количество",
      sum: "Сумма",
      mean: "Среднее",
      median: "Медиана",
      mode: "Мода",
      range: "Размах",
      min: "Минимум",
      max: "Максимум",
      sampleStdDev: "Выборочное стандартное отклонение",
      populationStdDev: "Стандартное отклонение генеральной совокупности",
      sampleVariance: "Выборочная дисперсия",
      populationVariance: "Дисперсия генеральной совокупности",
    },
  },
} as const;

/** Grouped for readability in the stat cards, in the page's format: 1,234.57 / 1 234,57 */
function formatNumber(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "—";
  return formatPageNumber(value, { maxDecimals: decimals });
}

/** Ungrouped so the sorted list can be copied straight back into the input */
function formatPlain(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "—";
  return String(Number(value.toFixed(decimals)));
}

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-input]");
  if (!textarea) return;

  const lang: Lang = container.dataset.lang === "ru" ? "ru" : "en";
  const t = TEXT[lang];

  const decimalsEl = container.querySelector<HTMLSelectElement>("[data-decimals]");
  const sampleBtn = container.querySelector<HTMLButtonElement>("[data-sample]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const sortedEl = container.querySelector<HTMLElement>("[data-sorted]");
  const modeNoteEl = container.querySelector<HTMLElement>("[data-mode-note]");
  const outliersEl = container.querySelector<HTMLElement>("[data-outliers]");
  const outliersRowEl = container.querySelector<HTMLElement>("[data-outliers-row]");

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const stats = {
    count: get("data-count"),
    sum: get("data-sum"),
    mean: get("data-mean"),
    median: get("data-median"),
    mode: get("data-mode"),
    range: get("data-range"),
    min: get("data-min"),
    max: get("data-max"),
    sampleStdDev: get("data-sample-std-dev"),
    populationStdDev: get("data-population-std-dev"),
    sampleVariance: get("data-sample-variance"),
    populationVariance: get("data-population-variance"),
    mad: get("data-mad"),
    q1: get("data-q1"),
    q3: get("data-q3"),
    iqr: get("data-iqr"),
  };

  let latest: StatisticsResult | null = null;

  function decimals(): number {
    const parsed = Number.parseInt(decimalsEl?.value ?? "2", 10);
    return Number.isFinite(parsed) ? parsed : 2;
  }

  function set(el: HTMLElement | null, text: string) {
    if (el) el.textContent = text;
  }

  function render() {
    const result = calculateStatisticsFromText(textarea.value);
    latest = result;
    const d = decimals();

    if (!result.valid) {
      for (const el of Object.values(stats)) set(el, "—");
      set(sortedEl, t.empty);
      set(modeNoteEl, "");
      outliersRowEl?.classList.add("hidden");
      return;
    }

    set(stats.count, formatNumber(result.count, 0));
    set(stats.sum, formatNumber(result.sum, d));
    set(stats.mean, formatNumber(result.mean, d));
    set(stats.median, formatNumber(result.median, d));
    set(stats.range, formatNumber(result.range, d));
    set(stats.min, formatNumber(result.min, d));
    set(stats.max, formatNumber(result.max, d));
    set(stats.mad, formatNumber(result.meanAbsoluteDeviation, d));
    set(stats.q1, formatNumber(result.q1, d));
    set(stats.q3, formatNumber(result.q3, d));
    set(stats.iqr, formatNumber(result.iqr, d));

    if (result.count > 1) {
      set(stats.sampleStdDev, formatNumber(result.sampleStdDev, d));
      set(stats.sampleVariance, formatNumber(result.sampleVariance, d));
    } else {
      set(stats.sampleStdDev, "—");
      set(stats.sampleVariance, "—");
    }
    set(stats.populationStdDev, formatNumber(result.populationStdDev, d));
    set(stats.populationVariance, formatNumber(result.populationVariance, d));

    if (result.mode.length === 0) {
      set(stats.mode, t.noMode);
      set(modeNoteEl, t.noModeNote);
    } else {
      set(stats.mode, result.mode.map((n) => formatPlain(n, d)).join(", "));
      set(modeNoteEl, t.modeNote(result.mode.length, result.modeFrequency));
    }

    set(sortedEl, result.sorted.map((n) => formatPlain(n, d)).join(", "));

    if (result.outliers.length > 0) {
      outliersRowEl?.classList.remove("hidden");
      set(outliersEl, result.outliers.map((n) => formatPlain(n, d)).join(", "));
    } else {
      outliersRowEl?.classList.add("hidden");
    }
  }

  function summaryText(): string {
    if (!latest?.valid) return "";
    const d = decimals();
    const l = t.labels;
    const modeText = latest.mode.length
      ? latest.mode.map((n) => formatPlain(n, d)).join(", ")
      : t.noMode;

    return [
      `${l.count}: ${latest.count}`,
      `${l.sum}: ${formatNumber(latest.sum, d)}`,
      `${l.mean}: ${formatNumber(latest.mean, d)}`,
      `${l.median}: ${formatNumber(latest.median, d)}`,
      `${l.mode}: ${modeText}`,
      `${l.range}: ${formatNumber(latest.range, d)}`,
      `${l.min}: ${formatNumber(latest.min, d)}`,
      `${l.max}: ${formatNumber(latest.max, d)}`,
      `${l.sampleStdDev}: ${latest.count > 1 ? formatNumber(latest.sampleStdDev, d) : "—"}`,
      `${l.populationStdDev}: ${formatNumber(latest.populationStdDev, d)}`,
      `${l.sampleVariance}: ${latest.count > 1 ? formatNumber(latest.sampleVariance, d) : "—"}`,
      `${l.populationVariance}: ${formatNumber(latest.populationVariance, d)}`,
      `Q1: ${formatNumber(latest.q1, d)}`,
      `Q3: ${formatNumber(latest.q3, d)}`,
      `IQR: ${formatNumber(latest.iqr, d)}`,
    ].join("\n");
  }

  textarea.addEventListener("input", render);
  decimalsEl?.addEventListener("change", render);

  sampleBtn?.addEventListener("click", () => {
    textarea.value = SAMPLE_DATA;
    render();
  });

  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    render();
    textarea.focus();
  });

  copyBtn?.addEventListener("click", async () => {
    const text = summaryText();
    if (!text) return;
    await copyWithFeedback(copyBtn, text);
  });

  render();
}
