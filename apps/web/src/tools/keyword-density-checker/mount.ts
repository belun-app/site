import type { KeywordEntry } from "@belun/tool-engines/seo/keyword-density-checker";
import { analyzeKeywordDensity } from "@belun/tool-engines/seo/keyword-density-checker";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt, formatPercent } from "../../lib/num";

interface Labels {
  missing: string;
  low: string;
  good: string;
  high: string;
  empty: string;
  /** Copy-button confirmation; from the page (data-labels). */
  copied?: string;
  copy: string;
}

const DEFAULT_LABELS: Labels = {
  missing: "Not found in the text",
  low: "Under 0.5% — you could mention it more",
  good: "0.5–2.5% — natural range",
  high: "Over 2.5% — reads like keyword stuffing",
  empty: "Paste some text above to see the keyword breakdown.",
  copy: "Copy CSV",
};

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  if (!textarea) return;

  const targetInput = container.querySelector<HTMLInputElement>("[data-target]");
  const stopWords = container.querySelector<HTMLInputElement>("[data-ignore-stop-words]");
  const minCount = container.querySelector<HTMLInputElement>("[data-min-count]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");

  const stats = {
    totalWords: container.querySelector<HTMLElement>("[data-total-words]"),
    uniqueWords: container.querySelector<HTMLElement>("[data-unique-words]"),
    characters: container.querySelector<HTMLElement>("[data-characters]"),
    sentences: container.querySelector<HTMLElement>("[data-sentences]"),
  };

  const targetCard = container.querySelector<HTMLElement>("[data-target-card]");
  const targetCount = container.querySelector<HTMLElement>("[data-target-count]");
  const targetDensity = container.querySelector<HTMLElement>("[data-target-density]");
  const targetVerdict = container.querySelector<HTMLElement>("[data-target-verdict]");

  const tabs = [...container.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const panels = [...container.querySelectorAll<HTMLElement>("[data-panel]")];
  const emptyEl = container.querySelector<HTMLElement>("[data-empty]");

  let labels = DEFAULT_LABELS;
  const raw = container.getAttribute("data-labels");
  if (raw) {
    try {
      labels = { ...DEFAULT_LABELS, ...(JSON.parse(raw) as Partial<Labels>) };
    } catch {
      labels = DEFAULT_LABELS;
    }
  }

  let active = "1";
  const current: Record<string, KeywordEntry[]> = { "1": [], "2": [], "3": [] };

  const ACTIVE_TAB = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
  const IDLE_TAB = "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300";

  function paintTabs() {
    for (const tab of tabs) {
      const on = tab.dataset.tab === active;
      tab.className = `px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
        on ? ACTIVE_TAB : IDLE_TAB
      }`;
    }
    for (const panel of panels) {
      panel.classList.toggle("hidden", panel.dataset.panel !== active);
    }
  }

  function renderTable(size: string, entries: KeywordEntry[]) {
    const tbody = container.querySelector<HTMLElement>(`[data-rows="${size}"]`);
    const note = container.querySelector<HTMLElement>(`[data-none="${size}"]`);
    if (!tbody) return;

    tbody.textContent = "";
    if (note) note.classList.toggle("hidden", entries.length > 0);

    const top = entries.length > 0 ? entries[0].count : 0;

    for (const entry of entries) {
      const row = document.createElement("tr");
      row.className = "border-b border-zinc-100 dark:border-zinc-800";

      const kw = document.createElement("td");
      kw.className = "py-1.5 pr-4 font-medium break-words";
      kw.textContent = entry.keyword;

      const count = document.createElement("td");
      count.className = "py-1.5 pr-4 text-right tabular-nums";
      count.textContent = formatInt(entry.count);

      const density = document.createElement("td");
      density.className = "py-1.5 pr-4 text-right tabular-nums text-zinc-500 dark:text-zinc-400";
      density.textContent = formatPercent(entry.density, { maxDecimals: 2 });

      const barCell = document.createElement("td");
      barCell.className = "py-1.5 w-24";
      const track = document.createElement("div");
      track.className = "h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden";
      const fill = document.createElement("div");
      fill.className = "h-full rounded-full bg-zinc-900 dark:bg-zinc-100";
      fill.style.width = `${top > 0 ? Math.round((entry.count / top) * 100) : 0}%`;
      track.appendChild(fill);
      barCell.appendChild(track);

      row.append(kw, count, density, barCell);
      tbody.appendChild(row);
    }
  }

  function update() {
    if (!textarea) return;
    const result = analyzeKeywordDensity(textarea.value, {
      ignoreStopWords: stopWords?.checked ?? true,
      minCount: Number.parseInt(minCount?.value ?? "", 10) || undefined,
      target: targetInput?.value ?? "",
    });

    if (stats.totalWords) stats.totalWords.textContent = formatInt(result.totalWords);
    if (stats.uniqueWords) stats.uniqueWords.textContent = formatInt(result.uniqueWords);
    if (stats.characters) stats.characters.textContent = formatInt(result.characters);
    if (stats.sentences) stats.sentences.textContent = formatInt(result.sentences);

    current["1"] = result.oneWord;
    current["2"] = result.twoWord;
    current["3"] = result.threeWord;
    renderTable("1", result.oneWord);
    renderTable("2", result.twoWord);
    renderTable("3", result.threeWord);

    if (emptyEl) emptyEl.classList.toggle("hidden", result.totalWords > 0);

    const target = result.target;
    if (targetCard) {
      const show = target !== null && target.status !== "empty" && result.totalWords > 0;
      targetCard.classList.toggle("hidden", !show);
    }
    if (target && target.status !== "empty") {
      if (targetCount) targetCount.textContent = formatInt(target.count);
      if (targetDensity)
        targetDensity.textContent = formatPercent(target.density, { maxDecimals: 2 });
      if (targetVerdict) {
        targetVerdict.textContent = labels[target.status];
        const tone =
          target.status === "good"
            ? "text-emerald-600 dark:text-emerald-400"
            : target.status === "low"
              ? "text-amber-600 dark:text-amber-400"
              : "text-red-600 dark:text-red-400";
        targetVerdict.className = `text-sm font-medium ${tone}`;
      }
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      active = tab.dataset.tab ?? "1";
      paintTabs();
    });
  }

  copyBtn?.addEventListener("click", async () => {
    const entries = current[active] ?? [];
    if (entries.length === 0) return;
    const csv = ["keyword,count,density"]
      .concat(entries.map((e) => `"${e.keyword.replace(/"/g, '""')}",${e.count},${e.density}`))
      .join("\n");
    await copyWithFeedback(copyBtn, csv, { copiedLabel: labels.copied });
  });

  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    textarea.focus();
    update();
  });

  textarea.addEventListener("input", update);
  targetInput?.addEventListener("input", update);
  stopWords?.addEventListener("change", update);
  minCount?.addEventListener("input", update);

  paintTabs();
  update();
}
