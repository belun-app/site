/**
 * The panels under the counter: the list of unique words and the list of sentences. Both are
 * optional and opt-in by markup; nothing is computed while a panel is closed.
 */
import {
  Hunspell,
  type SentenceRange,
  type StemLookup,
  type UniqueWord,
  type UniqueWordsResult,
  countWordsIn,
  dictionaryStems,
  findSentences,
  repeatedPhrases,
  uniqueWords,
  uniqueWordsCsv,
} from "@belun/tool-engines/text/word-counter";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt, formatNumber, formatPercent, pageLang, pageLocale } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { selectInText } from "./select";

/** Rows drawn at a time; the copied and downloaded lists are always whole. */
const PAGE = 100;
const DELAY_MS = 250;

let dictionary: Promise<StemLookup> | undefined;
function loadDictionary(): Promise<StemLookup> {
  if (!dictionary) {
    dictionary = Promise.all(
      ["aff", "dic"].map(async (part) => {
        const url = `/dict/${pageLang()}.${part}.txt`;
        const r = await fetch(url);
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.text();
      }),
    ).then(([aff, dic]) => dictionaryStems(new Hunspell(aff, dic)));
    dictionary.catch(() => {
      dictionary = undefined; // a failed load can be tried again
    });
  }
  return dictionary;
}

function cell(row: HTMLTableRowElement, text: string, className: string): HTMLTableCellElement {
  const td = row.insertCell();
  td.className = className;
  td.textContent = text;
  return td;
}

const NUM = "py-1.5 pr-3 tabular-nums whitespace-nowrap align-top";
const TEXT = "py-1.5 pr-3 align-top break-words min-w-0";

function sortWords(words: readonly UniqueWord[], order: string): UniqueWord[] {
  const list = [...words];
  const compare = new Intl.Collator(pageLocale()).compare;
  if (order === "alphabet") list.sort((a, b) => compare(a.word, b.word));
  else if (order === "length")
    list.sort((a, b) => b.word.length - a.word.length || compare(a.word, b.word));
  else if (order === "text") list.sort((a, b) => a.first - b.first);
  return list;
}

function mountUnique(panel: HTMLDetailsElement, textarea: HTMLTextAreaElement): () => void {
  const q = <T extends HTMLElement>(name: string) =>
    panel.querySelector<T>(`[data-unique-${name}]`);
  const merge = q<HTMLInputElement>("merge");
  const stop = q<HTMLInputElement>("stop");
  const numbers = q<HTMLInputElement>("numbers");
  const once = q<HTMLInputElement>("once");
  const order = q<HTMLSelectElement>("order");
  /** Words or phrases; a page without the choice lists words. */
  const size = q<HTMLSelectElement>("size");
  const summary = q("summary");
  const status = q("status");
  const body = q<HTMLTableSectionElement>("rows");
  const table = q("table");
  const more = q<HTMLButtonElement>("more");
  const copy = q<HTMLButtonElement>("copy");
  const csv = q<HTMLButtonElement>("csv");
  if (!merge || !stop || !numbers || !once || !order || !summary || !status) return () => {};
  if (!body || !table || !more || !copy || !csv) return () => {};
  const ds = panel.dataset;

  let shown = PAGE;
  let list: UniqueWord[] = [];
  let stems: StemLookup | undefined;

  function draw() {
    if (!body || !more || !table) return;
    body.replaceChildren();
    for (const w of list.slice(0, shown)) {
      const row = body.insertRow();
      row.className = "border-t border-zinc-200 dark:border-zinc-800";
      const name = cell(row, w.word, `${TEXT} font-medium`);
      const others = w.forms.filter((f) => f !== w.word);
      if (others.length) {
        const forms = document.createElement("span");
        forms.className = "block text-xs font-normal text-zinc-500 dark:text-zinc-400";
        forms.textContent = w.forms.join(", ");
        name.append(forms);
      }
      cell(row, formatInt(w.count), NUM);
      cell(row, formatPercent(w.share * 100, { maxDecimals: 2 }), NUM);
    }
    table.hidden = list.length === 0;
    const left = list.length - Math.min(shown, list.length);
    more.hidden = left === 0;
    more.textContent = (ds.more ?? "{n}").replace("{n}", formatInt(Math.min(PAGE, left)));
  }

  const phraseSize = () => Number(size?.value ?? 1) || 1;

  function summaryText(r: UniqueWordsResult): string {
    if (!r.total) return ds.empty ?? "";
    if (phraseSize() > 1) {
      return (r.words.length ? (ds.phrases ?? "{n}") : (ds.noPhrases ?? "")).replace(
        "{n}",
        countOf(r.words.length, ds.formsPhrases),
      );
    }
    const share = formatNumber((r.words.length / r.total) * 100, { maxDecimals: 1 });
    const head = (ds.summary ?? "")
      .replace("{unique}", countOf(r.words.length, ds.formsUnique))
      .replace("{total}", countOf(r.total, ds.formsOf))
      .replace("{share}", share)
      .replace("{once}", formatInt(r.once));
    const tail =
      r.per100 === null
        ? (ds.short ?? "")
        : (ds.per100 ?? "").replace("{n}", formatNumber(r.per100, { maxDecimals: 0 }));
    return `${head} ${tail}`;
  }

  function render() {
    if (!merge || !stop || !numbers || !once || !order || !summary || !copy || !csv) return;
    const n = phraseSize();
    // Forms are merged and "once" is asked about words only.
    for (const el of [merge, once]) el.disabled = n > 1;
    const filters = { skipStopWords: stop.checked, skipNumbers: numbers.checked };
    const result =
      n > 1
        ? repeatedPhrases(textarea.value, n, filters)
        : uniqueWords(textarea.value, { ...filters, stems: merge.checked ? stems : undefined });
    summary.textContent = summaryText(result);
    list = sortWords(
      once.checked && n === 1 ? result.words.filter((w) => w.count === 1) : result.words,
      order.value,
    );
    copy.disabled = csv.disabled = list.length === 0;
    draw();
  }

  async function toggleMerge() {
    if (!merge || !status) return;
    if (merge.checked && !stems) {
      status.textContent = ds.loading ?? "";
      try {
        stems = await loadDictionary();
        status.textContent = "";
      } catch {
        status.textContent = ds.failed ?? "";
        merge.checked = false;
      }
    }
    shown = PAGE;
    render();
  }

  merge.addEventListener("change", () => void toggleMerge());
  for (const el of [stop, numbers, once, order, size]) {
    el?.addEventListener("change", () => {
      shown = PAGE;
      render();
    });
  }
  more.addEventListener("click", () => {
    shown += PAGE;
    draw();
  });
  copy.addEventListener("click", () => {
    void copyWithFeedback(copy, list.map((w) => w.word).join("\n"));
  });
  csv.addEventListener("click", () => {
    const header = (ds.csvHeader ?? "").split("|");
    const data = uniqueWordsCsv(list, [header[0], header[1], header[2], header[3]], pageLang());
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
    link.download = ds.csvName ?? "words.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  });
  return render;
}

function mountSentences(panel: HTMLDetailsElement, textarea: HTMLTextAreaElement): () => void {
  const q = <T extends HTMLElement>(name: string) =>
    panel.querySelector<T>(`[data-sentences-${name}]`);
  const order = q<HTMLSelectElement>("order");
  const summary = q("summary");
  const body = q<HTMLTableSectionElement>("rows");
  const table = q("table");
  const more = q<HTMLButtonElement>("more");
  if (!order || !summary || !body || !table || !more) return () => {};
  const ds = panel.dataset;

  interface Row extends SentenceRange {
    n: number;
    words: number;
  }
  let rows: Row[] = [];
  let shown = PAGE;

  function draw() {
    if (!body || !more || !table) return;
    body.replaceChildren();
    for (const r of rows.slice(0, shown)) {
      const row = body.insertRow();
      row.className = "border-t border-zinc-200 dark:border-zinc-800";
      cell(row, formatInt(r.n), NUM);
      cell(row, formatInt(r.words), NUM);
      const text = textarea.value.slice(r.start, r.end).replace(/\s+/g, " ");
      const td = cell(row, "", TEXT);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "text-left underline decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:decoration-current py-1";
      btn.textContent = text.length > 120 ? `${text.slice(0, 117).trimEnd()}…` : text;
      btn.addEventListener("click", () => selectInText(textarea, r.start, r.end));
      td.append(btn);
    }
    table.hidden = rows.length === 0;
    const left = rows.length - Math.min(shown, rows.length);
    more.hidden = left === 0;
    more.textContent = (ds.more ?? "{n}").replace("{n}", formatInt(Math.min(PAGE, left)));
  }

  function render() {
    if (!order || !summary) return;
    const text = textarea.value;
    rows = findSentences(text).map((r, i) => ({
      ...r,
      n: i + 1,
      words: countWordsIn(text, r.start, r.end),
    }));
    if (rows.length) {
      const lengths = rows.map((r) => r.words);
      const sum = lengths.reduce((a, b) => a + b, 0);
      summary.textContent = (ds.summary ?? "")
        .replace("{n}", countOf(rows.length, ds.forms))
        .replace("{avg}", countOf(sum / rows.length, ds.formsWords, 1))
        .replace("{min}", formatInt(lengths.reduce((a, b) => Math.min(a, b))))
        .replace("{max}", formatInt(lengths.reduce((a, b) => Math.max(a, b), 0)));
    } else {
      summary.textContent = ds.empty ?? "";
    }
    if (order.value === "long") rows.sort((a, b) => b.words - a.words || a.n - b.n);
    else if (order.value === "short") rows.sort((a, b) => a.words - b.words || a.n - b.n);
    draw();
  }
  order.addEventListener("change", () => {
    shown = PAGE;
    render();
  });
  more.addEventListener("click", () => {
    shown += PAGE;
    draw();
  });
  return render;
}

/** Returns the function to call after every recount; it redraws the open panels. */
export function mountPanels(container: HTMLElement, textarea: HTMLTextAreaElement): () => void {
  const jobs: { panel: HTMLDetailsElement; render: () => void }[] = [];
  const add = (
    selector: string,
    mount: (panel: HTMLDetailsElement, t: HTMLTextAreaElement) => () => void,
  ) => {
    const panel = container.querySelector<HTMLDetailsElement>(selector);
    if (!panel) return;
    const render = mount(panel, textarea);
    panel.addEventListener("toggle", () => {
      if (panel.open) render();
    });
    jobs.push({ panel, render });
  };
  add("details[data-unique]", mountUnique);
  add("details[data-sentence-list]", mountSentences);
  if (!jobs.length) return () => {};

  let timer: number | undefined;
  return () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      for (const { panel, render } of jobs) if (panel.open) render();
    }, DELAY_MS);
  };
}
