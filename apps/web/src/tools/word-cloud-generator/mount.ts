import {
  CLOUD_PALETTES,
  type CloudCounts,
  type CloudEntry,
  type CloudMode,
  type CloudPlacement,
  type CloudRotation,
  type CloudScale,
  type CloudShape,
  type ColorBy,
  Hunspell,
  type LetterCase,
  type PaletteName,
  type ShapeMask,
  type StemLookup,
  type StopChoice,
  buildCloud,
  dictionaryStems,
  formatWeightedList,
  layoutCloud,
  looksLikeWeightedList,
  luminance,
  parseExclude,
  shapeMask,
  shapeOutline,
} from "@belun/tool-engines/utility/word-cloud-generator";
import { copyWithFeedback, showCopyResult } from "../../lib/copy";
import { formatInt, formatNumber, formatPercent, pageLang, pageLocale } from "../../lib/num";
import { countOf, plural } from "../../lib/plural";
import type { WordCloudSamples, WordCloudScript } from "../../lib/word-cloud-strings";
import { mountFile } from "../word-counter/file";
import {
  FONTS,
  type Frame,
  type Look,
  buildSvg,
  drawCloud,
  frameFor,
  glyphMask,
  imageMask,
  inkOf,
  renderPng,
} from "./picture";

const DARK = "#18181b";
type ShapeChoice = CloudShape | "glyph" | "image";

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once makes Safari and Firefox save an empty file now and then.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fill = (template: string, vars: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

let dictionary: Promise<StemLookup> | undefined;
/** The Russian dictionary; words in other letters are left as they are. */
function loadDictionary(): Promise<StemLookup> {
  if (!dictionary) {
    dictionary = Promise.all(
      ["aff", "dic"].map(async (part) => {
        const url = `/dict/ru.${part}.txt`;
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

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const need = <T extends HTMLElement>(sel: string): T => {
    const el = $<T>(sel);
    if (!el) throw new Error(`word cloud: ${sel} is missing`);
    return el;
  };

  const textarea = need<HTMLTextAreaElement>("[data-textarea]");
  const canvas = need<HTMLCanvasElement>("[data-canvas]");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const s = JSON.parse(container.dataset.strings ?? "{}") as WordCloudScript;
  const samples = JSON.parse(container.dataset.samples ?? "{}") as WordCloudSamples;

  const maxWordsInput = need<HTMLInputElement>("[data-max-words]");
  const shapeSelect = need<HTMLSelectElement>("[data-shape]");
  const rotationSelect = need<HTMLSelectElement>("[data-rotation]");
  const fontSelect = need<HTMLSelectElement>("[data-font]");
  const paletteSelect = need<HTMLSelectElement>("[data-palette]");
  const backgroundSelect = need<HTMLSelectElement>("[data-background]");
  const glyphInput = need<HTMLInputElement>("[data-glyph]");
  const imageInput = need<HTMLInputElement>("[data-image-input]");
  const imageError = need("[data-image-error]");
  const ownBackground = need<HTMLInputElement>("[data-own-background]");
  const ownColors = [...container.querySelectorAll<HTMLInputElement>("[data-own-color]")];
  const stopInput = need<HTMLInputElement>("[data-exclude-stopwords]");
  const numbersInput = need<HTMLInputElement>("[data-numbers]");
  const splitInput = need<HTMLInputElement>("[data-split-commas]");
  // Russian page only: the English dictionary joins words that are not forms of each other.
  const formsInput = $<HTMLInputElement>("[data-forms]");
  const dictStatus = need("[data-dict-status]");
  const languageSelect = need<HTMLSelectElement>("[data-language]");
  const caseSelect = need<HTMLSelectElement>("[data-case]");
  const excludeInput = need<HTMLInputElement>("[data-exclude]");
  const scaleSelect = need<HTMLSelectElement>("[data-scale]");
  const colorBySelect = need<HTMLSelectElement>("[data-color-by]");
  const canvasSelect = need<HTMLSelectElement>("[data-canvas-size]");
  const outlineInput = need<HTMLInputElement>("[data-outline]");
  const repeatInput = need<HTMLInputElement>("[data-repeat]");
  const outlinesInput = need<HTMLInputElement>("[data-svg-outlines]");
  const pngSize = need<HTMLSelectElement>("[data-png-size]");
  const panel = need("[data-panel]");
  const emptyEl = need("[data-empty-note]");
  const hintEl = need("[data-hint]");
  const droppedEl = need("[data-dropped]");
  const pickedEl = need("[data-picked]");
  const tapHint = pickedEl.textContent ?? "";
  const tablePanel = need<HTMLDetailsElement>("[data-table-panel]");
  const rows = need("[data-rows]");
  const pngBtn = need<HTMLButtonElement>("[data-btn-download-png]");
  const svgBtn = need<HTMLButtonElement>("[data-btn-download-svg]");
  const copyBtn = need<HTMLButtonElement>("[data-btn-copy-image]");
  const shuffleBtn = need<HTMLButtonElement>("[data-btn-shuffle]");
  const modeButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-mode]")];

  let mode: CloudMode = "words";
  let frame: Frame = frameFor(0, "auto", "rectangle");
  let counts: CloudCounts | null = null;
  let entries: CloudEntry[] = [];
  let placements: CloudPlacement[] = [];
  let seed = 1;
  let renderedText = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let picked: string | null = null;
  let stems: StemLookup | null = null;
  let image: ImageBitmap | HTMLImageElement | null = null;
  let before: { text: string; mode: CloudMode } | null = null;
  const removed = new Set<string>();
  /** «вода 2,5» is 2.5 on the Russian page. */
  const decimalComma = pageLang() === "ru";

  const shapeChoice = (): ShapeChoice => shapeSelect.value as ShapeChoice;
  const isSample = () =>
    textarea.value.trim() === "" || Object.values(samples).includes(textarea.value);

  function panelWidth(): number {
    const style = getComputedStyle(panel);
    return (
      panel.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight)
    );
  }

  /** Backing store at the screen's density (at least 3× on a phone frame, at most 3×). */
  function sizeCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    const narrow = panelWidth() < 640;
    const scale = Math.min(3, narrow ? Math.max(3, dpr) : Math.max(1, dpr));
    canvas.width = Math.round(frame.width * scale);
    canvas.height = Math.round(frame.height * scale);
    canvas.style.width = `${frame.width}px`;
    canvas.style.setProperty("--wc-ratio", String(frame.width / frame.height));
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function fitFrame(): boolean {
    const next = frameFor(panelWidth(), canvasSelect.value, shapeChoice());
    const same = next.width === frame.width && next.height === frame.height;
    frame = next;
    sizeCanvas();
    return !same;
  }

  function look(): Look {
    const name = backgroundSelect.value;
    const fillColor =
      name === "white"
        ? "#ffffff"
        : name === "dark"
          ? DARK
          : name === "custom"
            ? ownBackground.value
            : null;
    const against = fillColor ?? (name === "clearDark" ? DARK : "#ffffff");
    const palette =
      paletteSelect.value === "custom"
        ? ownColors.map((c) => c.value)
        : CLOUD_PALETTES[paletteSelect.value as PaletteName];
    const shape = shapeChoice();
    return {
      font: FONTS[fontSelect.value] ?? FONTS.sans,
      palette,
      colorBy: colorBySelect.value as ColorBy,
      fill: fillColor,
      against,
      outline:
        outlineInput.checked && shape !== "glyph" && shape !== "image"
          ? shapeOutline(shape, frame.width, frame.height)
          : null,
    };
  }

  /** Colours and background only: the words stay where they are. */
  function paint(): void {
    if (!ctx) return;
    const l = look();
    panel.style.backgroundColor = l.against;
    emptyEl.style.color = luminance(l.against) > 0.3 ? "#3f3f46" : "#e4e4e7";
    if (placements.length === 0) return;
    drawCloud(ctx, placements, frame, l);
    const p =
      picked === null ? undefined : placements.find((x) => entries[x.index]?.key === picked);
    if (p) {
      ctx.strokeStyle = luminance(l.against) > 0.3 ? "#18181b" : "#fafafa";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(p.x - 2, p.y - 2, p.w + 4, p.h + 4);
      ctx.setLineDash([]);
    }
    const top = placements
      .slice(0, 10)
      .map((x) => x.word)
      .join(", ");
    canvas.setAttribute("aria-label", `${s.label}: ${top}`);
  }

  function currentMask(): ShapeMask | null {
    const shape = shapeChoice();
    imageError.textContent = "";
    if (shape === "glyph") return glyphMask(glyphInput.value, frame);
    if (shape === "image") {
      if (!image) return null;
      const mask = imageMask(image, frame);
      if (!mask) imageError.textContent = s.imageBad;
      return mask;
    }
    return shapeMask(shape, frame.width, frame.height);
  }

  function layout(): void {
    if (!ctx) return;
    const font = look().font;
    const result = layoutCloud(entries, {
      width: frame.width,
      height: frame.height,
      minFont: frame.minFont,
      maxFont: frame.maxFont,
      measure: (word, size) => inkOf(ctx, font, word, size),
      seed,
      scale: scaleSelect.value as CloudScale,
      rotation: rotationSelect.value as CloudRotation,
      mask: currentMask(),
      grow: true,
      repeat: repeatInput.checked,
    });
    placements = result.placements;
    const message =
      result.dropped > 0
        ? fill(s.dropped, {
            n: formatInt(entries.length - result.dropped),
            m: formatInt(entries.length),
            words: plural(entries.length, s.droppedWords),
          })
        : "";
    droppedEl.textContent = message;
    droppedEl.hidden = !message;
    paint();
  }

  const shareOf = (e: CloudEntry) =>
    formatPercent((e.count / (counts?.total || 1)) * 100, { maxDecimals: 1 });

  function showPicked(): void {
    const entry = entries.find((e) => e.key === picked);
    if (!entry) picked = null;
    pickedEl.textContent = entry
      ? fill(s.picked, {
          word: entry.word,
          count: mode === "list" ? formatNumber(entry.count) : countOf(entry.count, s.times),
          share: shareOf(entry),
        })
      : entries.length > 0
        ? tapHint
        : "";
    need("[data-remove-wrap]").hidden = !entry;
    need("[data-restore-wrap]").hidden = removed.size === 0;
    need("[data-btn-restore]").textContent = fill(s.restore, { n: formatInt(removed.size) });
  }

  function drawTable(): void {
    if (!tablePanel.open) return;
    rows.replaceChildren(
      ...entries.map((e) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        const cell = (text: string, cls: string) => {
          const td = document.createElement("td");
          td.className = cls;
          td.textContent = text;
          tr.append(td);
        };
        cell(
          e.forms ? `${e.word} (${e.forms.join(", ")})` : e.word,
          "py-1.5 pr-4 [overflow-wrap:anywhere]",
        );
        cell(formatNumber(e.count), "py-1.5 pr-4 tabular-nums");
        cell(shareOf(e), "py-1.5 pr-4 tabular-nums whitespace-nowrap");
        const td = document.createElement("td");
        td.className = "py-1 text-right";
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = "×";
        b.className =
          "min-h-9 min-w-9 rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800";
        b.setAttribute("aria-label", fill(s.removeOne, { word: e.word }));
        b.addEventListener("click", () => remove(e.key));
        td.append(b);
        tr.append(td);
        return tr;
      }),
    );
  }

  function remove(key: string): void {
    removed.add(key);
    picked = null;
    render();
  }

  function render(): void {
    if (timer) clearTimeout(timer);
    renderedText = textarea.value;
    const language = languageSelect.value as StopChoice;
    counts = buildCloud(textarea.value, {
      mode,
      maxWords: clampNumber(Number(maxWordsInput.value || Number.NaN), 10, 150, 60),
      stops: stopInput.checked ? language : "off",
      numbers: numbersInput.checked,
      letterCase: caseSelect.value as LetterCase,
      merge: formsInput?.checked && stems ? stems : "none",
      exclude: parseExclude(excludeInput.value, mode),
      removed,
      splitCommas: splitInput.checked,
      decimalComma,
      locale: pageLocale(),
    });
    entries = counts.entries;

    need("[data-word-count]").textContent = formatNumber(counts.total, { maxDecimals: 2 });
    need("[data-total-label]").textContent = plural(counts.total, s.total[mode]);
    need("[data-unique-count]").textContent = formatInt(counts.unique);
    const notes: string[] = [];
    if (counts.stopped > 0) {
      const names = counts.languages.map((l) => s.languages[l]);
      notes.push(
        fill(s.stopped, {
          n: formatInt(counts.stopped),
          words: plural(counts.stopped, s.stoppedWords),
          languages: names.join(", "),
        }),
      );
    }
    if (counts.list && counts.list.skipped > 0) {
      notes.push(
        fill(s.skipped, {
          n: formatInt(counts.list.skipped),
          lines: plural(counts.list.skipped, s.skippedLines),
        }),
      );
    }
    need("[data-notes]").textContent = notes.join("; ");
    hintEl.textContent = s.hint[mode];
    need("[data-suggest]").hidden =
      mode === "list" || !looksLikeWeightedList(textarea.value, { decimalComma });
    need("[data-back]").hidden = before === null;

    const none = entries.length === 0;
    emptyEl.textContent = s.empty[mode];
    emptyEl.classList.toggle("hidden", !none);
    canvas.classList.toggle("hidden", none);
    for (const b of [pngBtn, svgBtn, copyBtn, shuffleBtn]) b.disabled = none;
    showPicked();
    drawTable();
    if (none) {
      placements = [];
      droppedEl.hidden = true;
      paint();
      return;
    }
    layout();
  }

  function scheduleRender(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(render, 300);
  }

  /** A text edit still waiting for its debounce is applied at once. */
  const restyle = (action: () => void) => () => {
    if (textarea.value !== renderedText || placements.length === 0) render();
    else action();
  };

  function setMode(next: CloudMode): void {
    const sample = isSample();
    mode = next;
    for (const b of modeButtons) b.setAttribute("aria-pressed", String(b.dataset.mode === next));
    removed.clear();
    picked = null;
    if (sample) {
      textarea.value =
        next === "lines" ? samples.lines : next === "list" ? samples.list : samples.words;
    }
    render();
  }

  for (const b of modeButtons) {
    b.addEventListener("click", () => {
      before = null;
      setMode(b.dataset.mode as CloudMode);
    });
  }

  const file = mountFile(
    container,
    () => textarea.value,
    (text) => {
      textarea.value = text;
      removed.clear();
      render();
    },
  );
  textarea.addEventListener("input", () => {
    file.clear();
    scheduleRender();
  });
  maxWordsInput.addEventListener("input", scheduleRender);
  // Show the value actually used once the field is left: 5 → 10, 999 → 150.
  maxWordsInput.addEventListener("change", () => {
    maxWordsInput.value = String(
      clampNumber(Number(maxWordsInput.value || Number.NaN), 10, 150, 60),
    );
  });
  excludeInput.addEventListener("input", scheduleRender);
  for (const el of [stopInput, numbersInput, splitInput, languageSelect, caseSelect]) {
    el.addEventListener("change", render);
  }

  formsInput?.addEventListener("change", () => void useForms(formsInput));
  async function useForms(box: HTMLInputElement): Promise<void> {
    if (!box.checked) {
      dictStatus.textContent = "";
      render();
      return;
    }
    dictStatus.textContent = s.dictLoading;
    try {
      stems = await loadDictionary();
      dictStatus.textContent = "";
    } catch {
      stems = null;
      box.checked = false;
      dictStatus.textContent = s.dictFailed;
    }
    render();
  }

  function showRows(): void {
    need("[data-glyph-row]").hidden = shapeChoice() !== "glyph";
    need("[data-image-row]").hidden = shapeChoice() !== "image";
    need("[data-colors-row]").hidden = paletteSelect.value !== "custom";
    need("[data-bg-row]").hidden = backgroundSelect.value !== "custom";
  }
  const relayout = restyle(() => {
    fitFrame();
    layout();
  });
  for (const el of [shapeSelect, canvasSelect]) {
    el.addEventListener("change", () => {
      showRows();
      fitFrame();
      relayout();
    });
  }
  for (const el of [rotationSelect, fontSelect, scaleSelect])
    el.addEventListener("change", relayout);
  repeatInput.addEventListener("change", relayout);
  glyphInput.addEventListener("input", relayout);
  // A palette or background change keeps the layout the user is looking at.
  const repaint = restyle(paint);
  for (const el of [paletteSelect, backgroundSelect]) {
    el.addEventListener("change", () => {
      showRows();
      repaint();
    });
  }
  for (const el of [colorBySelect, outlineInput]) el.addEventListener("change", repaint);
  for (const el of [...ownColors, ownBackground]) el.addEventListener("input", repaint);

  need("[data-btn-image]").addEventListener("click", () => imageInput.click());
  imageInput.addEventListener("change", async () => {
    const chosen = imageInput.files?.[0];
    imageInput.value = "";
    if (!chosen) return;
    const url = URL.createObjectURL(chosen);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      // An SVG without a size has none here; the mask only needs proportions.
      if (!img.width) img.width = img.height = 512;
      image = img;
      relayout();
    } catch {
      // The picture chosen before stays the shape.
      imageError.textContent = fill(s.imageNot, { name: chosen.name });
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  shuffleBtn.addEventListener("click", () => {
    seed = (seed * 1103515245 + 12345) >>> 0 || 1;
    if (entries.length > 0) layout();
  });

  canvas.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * frame.width;
    const y = ((e.clientY - r.top) / r.height) * frame.height;
    const hit = placements.find(
      (p) => x >= p.x - 3 && x <= p.x + p.w + 3 && y >= p.y - 3 && y <= p.y + p.h + 3,
    );
    picked = hit ? (entries[hit.index]?.key ?? null) : null;
    showPicked();
    paint();
  });
  need("[data-btn-remove]").addEventListener("click", () => {
    if (picked !== null) remove(picked);
  });
  need("[data-btn-restore]").addEventListener("click", () => {
    removed.clear();
    render();
  });

  need("[data-use-list]").addEventListener("click", () => setMode("list"));
  tablePanel.addEventListener("toggle", drawTable);
  need("[data-btn-as-list]").addEventListener("click", () => {
    if (entries.length === 0) return;
    if (mode !== "list") before = { text: textarea.value, mode };
    textarea.value = formatWeightedList(entries);
    removed.clear();
    setMode("list");
    textarea.focus();
  });
  need("[data-btn-back]").addEventListener("click", () => {
    if (!before) return;
    const saved = before;
    before = null;
    textarea.value = saved.text;
    setMode(saved.mode);
  });

  const tableRows = () =>
    entries.map((e) => [
      e.word,
      String(e.count),
      ((e.count / (counts?.total || 1)) * 100).toFixed(2),
      (e.forms ?? []).join(", "),
    ]);
  need<HTMLButtonElement>("[data-btn-copy-table]").addEventListener("click", (e) => {
    const text = entries.map((x) => `${x.word}\t${x.count}`).join("\n");
    void copyWithFeedback(e.currentTarget as HTMLButtonElement, text);
  });
  need("[data-btn-csv]").addEventListener("click", () => {
    const isRu = pageLang() === "ru";
    const sep = isRu ? ";" : ",";
    const quote = (v: string) => {
      // A cell that begins like a formula is text in a spreadsheet too.
      const safe = /^[=+@-]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v;
      return safe.includes(sep) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const body = [s.csvHeader, ...tableRows()]
      .map((cells) =>
        cells
          .map((c, i) => quote(isRu && (i === 1 || i === 2) ? c.replace(".", ",") : c))
          .join(sep),
      )
      .join("\r\n");
    const bom = String.fromCharCode(0xfeff);
    triggerDownload(new Blob([bom, body, "\r\n"], { type: "text/csv" }), "word-cloud.csv");
  });

  const png = () => renderPng(placements, frame, look(), Number(pngSize.value) || 1800);
  pngBtn.addEventListener("click", async () => {
    const blob = await png();
    if (blob) triggerDownload(blob, "word-cloud.png");
  });
  svgBtn.addEventListener("click", () => {
    if (placements.length === 0) return;
    const svg = buildSvg(placements, frame, look(), outlinesInput.checked);
    triggerDownload(new Blob([svg], { type: "image/svg+xml" }), "word-cloud.svg");
  });
  copyBtn.addEventListener("click", async () => {
    let ok = false;
    try {
      // Safari wants the promise inside the item, while the click is still fresh.
      const blob = png().then((b) => b ?? Promise.reject(new Error("no image")));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      ok = true;
    } catch {
      ok = false;
    }
    showCopyResult(copyBtn, ok);
  });

  /** #phrases, #lines, #list choose a mode; a shape name chooses the shape. */
  function fromHash(): void {
    const id = location.hash.slice(1);
    if (["words", "phrases", "lines", "list"].includes(id)) {
      setMode(id as CloudMode);
    } else if ([...shapeSelect.options].some((o) => o.value === id)) {
      shapeSelect.value = id;
      showRows();
      fitFrame();
      render();
    } else return;
    container.scrollIntoView({ block: "start" });
  }
  window.addEventListener("hashchange", fromHash);

  if (typeof ResizeObserver === "function") {
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    new ResizeObserver(() => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (fitFrame() && entries.length > 0) layout();
        else paint();
      }, 150);
    }).observe(panel);
  }

  showRows();
  fitFrame();
  render();
  if (location.hash) fromHash();
}
