import { checkReadability } from "@belun/tool-engines/text/readability-checker";
import {
  type CountLang,
  type ExamCount,
  type ExamSkip,
  type TargetUnit,
  type WordCountResult,
  countExamWords,
  countWords,
  goalProgress,
  parseGoal,
} from "@belun/tool-engines/text/word-counter";
import { copyWithFeedback } from "../../lib/copy";
import { formatNumber, pageLocale } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { mountEssay } from "./essay";
import { mountFile } from "./file";
import { mountPages } from "./pages";
import { mountPanels } from "./panels";
import { lsGet, lsGetJson, lsRemove, lsSet, lsSetJson } from "./store";

/**
 * Every readout is addressed by a data attribute, so each language page decides which
 * rows it shows. The Russian publishing units are derived here rather than in the engine —
 * they are conventions, not properties of the text.
 */
const READOUTS: Record<string, (r: WordCountResult) => number> = {
  "data-words": (r) => r.words,
  "data-characters": (r) => r.characters,
  "data-chars-no-spaces": (r) => r.charactersNoSpaces,
  "data-sentences": (r) => r.sentences,
  "data-paragraphs": (r) => r.paragraphs,
  "data-reading-time": (r) => r.readingTimeMinutes,
  "data-speaking-time": (r) => r.speakingTimeMinutes,
  "data-unique-words": (r) => r.uniqueWords,
  "data-lines": (r) => r.lines,
  "data-letters": (r) => r.letters,
  "data-cyrillic": (r) => r.cyrillic,
  "data-latin": (r) => r.latin,
  "data-digits": (r) => r.digits,
  "data-spaces": (r) => r.spaces,
  "data-punctuation": (r) => r.punctuation,
  "data-syllables": (r) => r.syllables,
  "data-longest-sentence": (r) => r.longestSentenceWords,
};

/** Fractional readouts: shown to two decimals so a short text does not read as "0". */
const RATIOS: Record<string, (r: WordCountResult) => number> = {
  "data-avg-word-length": (r) => r.averageWordLength,
  "data-avg-sentence-words": (r) => r.averageSentenceWords,
  // Переводческая страница — 1800 знаков с пробелами.
  "data-pages-1800": (r) => r.characters / 1800,
  // Авторский лист — 40 000 знаков с пробелами.
  "data-author-sheets": (r) => r.characters / 40000,
  // Копирайтерская единица — 1000 знаков без пробелов.
  "data-k-chars": (r) => r.charactersNoSpaces / 1000,
};

const DRAFT_KEY = "belun:word-counter:draft";
const TARGET_KEY = "belun:word-counter:target";
const SAVE_DEBOUNCE_MS = 500;
const UNITS: readonly TargetUnit[] = ["words", "characters", "noSpaces", "exam", "essay"];
const EXAM_KINDS: readonly ExamSkip[] = ["number", "initials", "abbreviation", "sign", "service"];
/** Characters; above this the recount is throttled and the slower counts are deferred. */
const LONG_TEXT = 50_000;
const SLOW_DELAY_MS = 300;
/** Examples of what the exam count left out, per kind. */
const EXAM_SAMPLES = 3;

export { mountConverter } from "./converter";

export function mount(container: HTMLElement): void {
  const found = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  if (!found) return;
  const textarea: HTMLTextAreaElement = found;

  const locale = container.dataset.locale ?? pageLocale();
  const lang: CountLang = locale.startsWith("ru") ? "ru" : "en";
  const whole = new Intl.NumberFormat(locale);
  const fraction = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const ds = container.dataset;

  const bind = (map: Record<string, (r: WordCountResult) => number>) =>
    Object.entries(map)
      .map(([attr, read]) => ({
        els: [...container.querySelectorAll<HTMLElement>(`[${attr}]`)],
        read,
      }))
      .filter((b) => b.els.length > 0);

  const wholeBindings = bind(READOUTS);
  const ratioBindings = bind(RATIOS);

  const summary = container.querySelector<HTMLElement>("[data-summary]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy-stats]");
  const selection = container.querySelector<HTMLElement>("[data-selection]");
  const examBox = container.querySelector<HTMLElement>("[data-exam-words]");
  const examNote = container.querySelector<HTMLElement>("[data-exam-note]");
  const restored = container.querySelector<HTMLElement>("[data-restored]");
  const unspaced = container.querySelector<HTMLElement>("[data-unspaced]");

  const targetInput = container.querySelector<HTMLInputElement>("[data-target-input]");
  const targetUnit = container.querySelector<HTMLSelectElement>("[data-target-unit]");
  const targetBox = container.querySelector<HTMLElement>("[data-target-progress]");
  const targetBar = container.querySelector<HTMLElement>("[data-target-bar]");
  const targetStatus = container.querySelector<HTMLElement>("[data-target-status]");
  const targetError = container.querySelector<HTMLElement>("[data-target-error]");
  const grade = container.querySelector<HTMLElement>("[data-grade]");
  const presets = [...container.querySelectorAll<HTMLButtonElement>("[data-target-preset]")];

  const formsFor = (unit: TargetUnit) =>
    unit === "characters" || unit === "noSpaces" ? ds.formsChars : ds.formsWords;
  const fill = (template: string | undefined, count: string) =>
    (template ?? "{count}").replace("{count}", count);

  let last: WordCountResult = countWords("", lang);
  let exam: ExamCount = { words: 0, skipped: [] };

  const essay = mountEssay(container, textarea, () => renderTarget(last));
  const pages = mountPages(
    container,
    () => textarea.value,
    () => last.words,
  );

  /** The counts that are not needed on every keystroke of a book. */
  let slowTimer: number | undefined;
  const hasSlow = Boolean(examBox || essay || pages || grade);
  function updateSlow() {
    const value = textarea.value;
    if (examBox) {
      exam = countExamWords(value);
      renderExam();
    }
    essay?.update(value);
    pages?.update(value, last.words);
    if (grade) {
      grade.textContent = last.sentences
        ? formatNumber(checkReadability(value).gradeLevel, { minDecimals: 1, maxDecimals: 1 })
        : "—";
    }
  }

  /** «Не вошли: числа — 2 (1799, 22), инициалы — 1 (А. С.)», or the page's hint. */
  function renderExam() {
    if (!examBox) return;
    examBox.textContent = whole.format(exam.words);
    if (!examNote) return;
    const parts: string[] = [];
    for (const kind of EXAM_KINDS) {
      const texts = exam.skipped.filter((s) => s.kind === kind).map((s) => s.text);
      if (!texts.length) continue;
      const different = [...new Set(texts)];
      const samples = different.slice(0, EXAM_SAMPLES).join(", ");
      const more = different.length > EXAM_SAMPLES ? "…" : "";
      const label = examNote.dataset[kind] ?? kind;
      parts.push(
        kind === "sign"
          ? `${label} — ${whole.format(texts.length)}`
          : `${label} — ${whole.format(texts.length)} (${samples}${more})`,
      );
    }
    examNote.textContent = parts.length
      ? (examNote.dataset.skipped ?? "{list}").replace("{list}", () => parts.join("; "))
      : ((exam.words ? examNote.dataset.none : examNote.dataset.empty) ?? "");
  }

  function renderTarget(r: WordCountResult) {
    if (!targetInput || !targetUnit || !targetBox) return;
    const unit = (UNITS as readonly string[]).includes(targetUnit.value)
      ? (targetUnit.value as TargetUnit)
      : "words";
    const typed = targetInput.value.trim();
    const goal = parseGoal(typed);
    const same = JSON.stringify(goal);
    for (const b of presets) {
      const on =
        goal !== null &&
        b.dataset.unit === unit &&
        JSON.stringify(parseGoal(b.dataset.value ?? "")) === same;
      b.setAttribute("aria-pressed", String(on));
    }
    if (targetError) targetError.hidden = !typed || goal !== null;
    targetBox.hidden = !goal;
    if (!goal) {
      // Nothing of the previous goal is left for a screen reader or a script to read.
      if (targetStatus) targetStatus.textContent = "";
      if (targetBar) targetBar.style.width = "0";
      return;
    }
    const used =
      unit === "words"
        ? r.words
        : unit === "noSpaces"
          ? r.charactersNoSpaces
          : unit === "exam"
            ? exam.words
            : unit === "essay"
              ? (essay?.words() ?? r.words)
              : r.characters;
    const progress = goalProgress(used, goal);
    const { state } = progress;
    if (targetBar) {
      targetBar.style.width = `${progress.percent}%`;
      targetBar.classList.toggle("bg-red-500", state === "over");
      targetBar.classList.toggle("bg-emerald-500", state === "within" || state === "reached");
      targetBar.classList.toggle("bg-zinc-900", state === "below");
      targetBar.classList.toggle("dark:bg-zinc-100", state === "below");
    }
    if (targetStatus) {
      const count = countOf(progress.count, formsFor(unit));
      targetStatus.textContent =
        state === "over"
          ? fill(ds.targetOver, count)
          : state === "within"
            ? fill(ds.targetWithin, count)
            : state === "below"
              ? fill(goal.min === null ? ds.targetLeft : ds.targetMin, count)
              : progress.count > 0
                ? fill(ds.targetPast, count)
                : (ds.targetDone ?? "");
      targetStatus.classList.toggle("text-red-600", state === "over");
      targetStatus.classList.toggle("dark:text-red-400", state === "over");
    }
  }

  function render() {
    // Read once: the value of a 1 MB field is not free.
    const value = textarea.value;
    const result = countWords(value, lang);
    last = result;
    for (const { els, read } of wholeBindings) {
      const text = whole.format(read(result));
      for (const el of els) el.textContent = text;
    }
    for (const { els, read } of ratioBindings) {
      const text = fraction.format(read(result));
      for (const el of els) el.textContent = text;
    }
    if (summary) {
      summary.textContent = `${countOf(result.words, ds.formsWords)} · ${countOf(
        result.characters,
        ds.formsChars,
      )}`;
    }
    if (unspaced) unspaced.hidden = !result.unspaced;
    window.clearTimeout(slowTimer);
    if (hasSlow && value.length > LONG_TEXT) {
      // A book: these counts are not worth a slower keystroke, so they follow the typing.
      slowTimer = window.setTimeout(() => {
        updateSlow();
        renderTarget(last);
      }, SLOW_DELAY_MS);
    } else if (hasSlow) {
      updateSlow();
    }
    renderTarget(result);
    onText();
  }

  // The panels below the counter (word list, sentences) are optional: a page that has no
  // markup for them gets a no-op.
  const onText = mountPanels(container, textarea);

  /** Replaces the text from code (a file, "put back"), keeping the draft in step. */
  function setText(text: string) {
    textarea.value = text;
    if (restored) restored.hidden = true;
    render();
    scheduleSave();
  }
  const file = mountFile(container, () => textarea.value, setText);

  // A recount takes a few milliseconds on an essay and up to ~0.2 s on a whole book.
  // The first keystroke after a pause is counted at once; while the user keeps typing
  // in a long text, further keystrokes are merged into one trailing recount.
  let lastCost = 0;
  let lastRun = 0;
  let pending: number | undefined;
  function update() {
    const now = performance.now();
    if (pending !== undefined) return;
    const long = textarea.textLength > LONG_TEXT;
    if (long && lastCost > 30 && now - lastRun < lastCost * 3) {
      pending = window.setTimeout(() => {
        pending = undefined;
        update();
      }, lastCost * 2);
      return;
    }
    const t0 = performance.now();
    render();
    lastRun = performance.now();
    lastCost = lastRun - t0;
  }

  let saveTimer: number | undefined;
  function scheduleSave() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      if (textarea.value) lsSet(DRAFT_KEY, textarea.value);
      else lsRemove(DRAFT_KEY);
    }, SAVE_DEBOUNCE_MS);
  }

  textarea.addEventListener("input", () => {
    update();
    scheduleSave();
    file.clear();
    if (restored && !textarea.value) restored.hidden = true;
  });
  // Saving on the way out keeps the last half-second of typing too.
  window.addEventListener("pagehide", () => {
    if (saveTimer !== undefined && textarea.value) lsSet(DRAFT_KEY, textarea.value);
  });

  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    lsRemove(DRAFT_KEY);
    window.clearTimeout(saveTimer);
    if (restored) restored.hidden = true;
    file.clear();
    render();
    textarea.focus();
  });

  // «Выделено: 12 слов · 70 знаков» while a part of the text is selected.
  if (selection) {
    let queued = false;
    const showSelection = () => {
      queued = false;
      const { selectionStart: from, selectionEnd: to } = textarea;
      const on = document.activeElement === textarea && to > from;
      selection.hidden = !on;
      if (!on) return;
      const part = countWords(textarea.value.slice(from, to), lang);
      selection.textContent = (selection.dataset.template ?? "{words} · {chars}")
        .replace("{words}", countOf(part.words, ds.formsWords))
        .replace("{chars}", countOf(part.characters, ds.formsChars))
        .replace("{noSpaces}", whole.format(part.charactersNoSpaces));
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(showSelection);
    };
    document.addEventListener("selectionchange", queue);
    for (const type of ["select", "keyup", "mouseup", "blur"]) {
      textarea.addEventListener(type, queue);
    }
  }

  copyBtn?.addEventListener("click", () => {
    if (pending !== undefined) render();
    if (hasSlow && textarea.value.length > LONG_TEXT) updateSlow();
    const lines: string[] = [];
    for (const row of container.querySelectorAll<HTMLElement>("[data-stat]")) {
      const label = row.querySelector("[data-stat-label]")?.textContent?.trim();
      const value = row.querySelector("[data-stat-value]")?.textContent?.trim();
      if (label && value) lines.push(`${label}: ${value}`);
    }
    void copyWithFeedback(copyBtn, lines.join("\n"));
  });

  // Target: typed or picked from a preset, remembered between visits.
  function saveTarget() {
    if (!targetInput || !targetUnit) return;
    const value = targetInput.value.trim();
    if (parseGoal(value)) lsSetJson(TARGET_KEY, { value, unit: targetUnit.value });
    else lsRemove(TARGET_KEY);
  }
  targetInput?.addEventListener("input", () => {
    renderTarget(last);
    saveTarget();
  });
  targetUnit?.addEventListener("change", () => {
    renderTarget(last);
    saveTarget();
  });
  for (const b of presets) {
    b.addEventListener("click", () => {
      if (!targetInput || !targetUnit) return;
      targetInput.value = b.dataset.value ?? "";
      targetUnit.value = b.dataset.unit ?? "words";
      renderTarget(last);
      saveTarget();
    });
  }
  const savedTarget = lsGetJson(TARGET_KEY) as { value?: unknown; unit?: unknown } | null;
  if (savedTarget && targetInput && targetUnit) {
    // Earlier versions stored a number.
    const value = String(savedTarget.value ?? "");
    const unit = savedTarget.unit;
    // The other language's page may lack the saved unit.
    if (
      parseGoal(value) &&
      typeof unit === "string" &&
      [...targetUnit.options].some((o) => o.value === unit)
    ) {
      targetInput.value = value;
      targetUnit.value = unit;
    }
  }

  // Draft: restored only into an empty box, so a browser-restored value is never replaced.
  if (!textarea.value) {
    const draft = lsGet(DRAFT_KEY);
    if (draft) {
      textarea.value = draft;
      if (restored) restored.hidden = false;
    }
  }

  render();
}
