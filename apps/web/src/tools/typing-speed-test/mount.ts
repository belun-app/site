import {
  type KeystrokeTally,
  type LetterStat,
  type TestLanguage,
  type TimedKey,
  type TypingRun,
  type TypingSource,
  type TypingTestStats,
  type WordAttempt,
  addLetterStats,
  addRun,
  bestRun,
  compareWord,
  computeStats,
  countsForRecord,
  generateTextWords,
  generateWeakWords,
  generateWords,
  isCorrectPrefix,
  isWordCorrect,
  keystrokeEvents,
  missedLetters,
  parseHistory,
  prepareText,
  runKey,
  strokeCount,
} from "@belun/tool-engines/utility/typing-speed-test";
import { bindCopy } from "../../lib/copy";
import { toolPageUrl } from "../../lib/embed-runtime";
import { formatInt, formatPercent } from "../../lib/num";
import { countOf } from "../../lib/plural";
import {
  type RunDetails,
  type TypingLabels,
  bestText,
  drawCard,
  fill,
  historyLine,
  renderDetails,
  shareText,
} from "./result";

const WORD_BATCH = 120;
const WORD_CLASS = "inline-block max-w-full break-words rounded px-1 py-0.5 mr-1 mb-1";
const HISTORY_KEY = "belun_typing_history";

function readHistory(): TypingRun[] {
  try {
    return parseHistory(localStorage.getItem(HISTORY_KEY));
  } catch {
    return [];
  }
}

function writeHistory(history: TypingRun[]): void {
  try {
    if (history.length === 0) localStorage.removeItem(HISTORY_KEY);
    else localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Storage blocked (private mode, third-party frame): results live until the reload.
  }
}

export function mount(container: HTMLElement): void {
  const wordsEl = container.querySelector<HTMLElement>("[data-words]");
  const input = container.querySelector<HTMLInputElement>("[data-input]");
  const timeLeftEl = container.querySelector<HTMLElement>("[data-time-left]");
  const liveWpmEl = container.querySelector<HTMLElement>("[data-live-wpm]");
  const liveCpmEl = container.querySelector<HTMLElement>("[data-live-cpm]");
  const liveAccuracyEl = container.querySelector<HTMLElement>("[data-live-accuracy]");
  const durationSelect = container.querySelector<HTMLSelectElement>("[data-duration]");
  const languageSelect = container.querySelector<HTMLSelectElement>("[data-language]");
  const restartBtn = container.querySelector<HTMLButtonElement>("[data-btn-restart]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const wpmEl = container.querySelector<HTMLElement>("[data-wpm]");
  const rawWpmEl = container.querySelector<HTMLElement>("[data-raw-wpm]");
  const cpmEl = container.querySelector<HTMLElement>("[data-cpm]");
  const accuracyEl = container.querySelector<HTMLElement>("[data-accuracy]");
  const correctWordsEl = container.querySelector<HTMLElement>("[data-correct-words]");
  const wrongWordsEl = container.querySelector<HTMLElement>("[data-wrong-words]");
  const breakdownEl = container.querySelector<HTMLElement>("[data-breakdown]");
  const breakdownWrapEl = container.querySelector<HTMLElement>("[data-breakdown-wrap]");
  if (!wordsEl || !input || !container.dataset.labels) return;

  const labels: TypingLabels = JSON.parse(container.dataset.labels);
  const sourceSelect = container.querySelector<HTMLSelectElement>("[data-source]");
  const customPanel = container.querySelector<HTMLElement>("[data-custom]");
  const customText = container.querySelector<HTMLTextAreaElement>("[data-custom-text]");
  const customNote = container.querySelector<HTMLElement>("[data-custom-note]");
  const bestEl = container.querySelector<HTMLElement>("[data-best]");
  const historyWrap = container.querySelector<HTMLElement>("[data-history-wrap]");
  const historyEl = container.querySelector<HTMLElement>("[data-history]");

  const t = {
    noMistakes: container.dataset.noMistakesText ?? "No mistyped words, a clean run!",
    typedAs: container.dataset.typedAsText ?? "typed as",
    skipped: container.dataset.skippedText ?? "(skipped)",
  };

  let words: string[] = [];
  let attempts: WordAttempt[] = [];
  /** Every key typed, so accuracy also counts typos that were fixed with Backspace. */
  let keys: KeystrokeTally = { correct: 0, wrong: 0 };
  /** The input as it was before the latest input event (for counting what was added). */
  let prevValue = "";
  let current = 0;
  /** Key presses with their time, for the speed chart */
  let timedKeys: TimedKey[] = [];
  let letters = new Map<string, LetterStat>();
  let typedChars = 0;
  /** Letters of the last run worth a drill */
  let weak: string[] = [];
  /** Letters of the drill being typed */
  let drill: string[] = [];
  let history = readHistory();
  let details: RunDetails | null = null;
  let running = false;
  let finished = false;
  let startedAt = 0;
  let durationSec = Number.parseInt(durationSelect?.value ?? "60", 10) || 60;
  let timerId: number | null = null;

  function language(): TestLanguage {
    return languageSelect?.value === "ru" ? "ru" : "en";
  }

  function source(): TypingSource {
    const v = sourceSelect?.value;
    return v === "text" || v === "custom" || v === "weak" ? v : "words";
  }

  function nextWords(count: number): string[] {
    switch (source()) {
      case "text":
        return generateTextWords(count, language());
      case "weak":
        return generateWeakWords(count, language(), drill);
      case "custom":
        // The whole text at once; nothing follows it.
        return words.length === 0 ? prepareText(customText?.value ?? "").words : [];
      default:
        return generateWords(count, language());
    }
  }

  function renderWord(index: number): HTMLElement {
    const span = document.createElement("span");
    span.dataset.wordIdx = String(index);
    span.className = WORD_CLASS;
    for (const ch of words[index]) {
      const c = document.createElement("span");
      c.textContent = ch;
      span.appendChild(c);
    }
    return span;
  }

  function appendWords(count: number) {
    const from = words.length;
    words.push(...nextWords(count));
    if (!wordsEl) return;
    for (let i = from; i < words.length; i++) {
      wordsEl.appendChild(renderWord(i));
    }
  }

  function wordEl(index: number): HTMLElement | null {
    return wordsEl?.querySelector<HTMLElement>(`[data-word-idx="${index}"]`) ?? null;
  }

  function highlightCurrent() {
    const el = wordEl(current);
    if (!el || !wordsEl) return;
    el.classList.add("bg-zinc-200", "dark:bg-zinc-700");
    // Scroll the words box only, never the page (scrollIntoView would jump the page
    // on load and on every new line on a phone).
    const box = wordsEl.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < box.top || r.bottom > box.bottom) wordsEl.scrollTop += r.top - box.top - 8;
  }

  function paintCurrentChars() {
    const el = wordEl(current);
    if (!el) return;
    const typed = input?.value ?? "";
    const { statuses, extraChars } = compareWord(words[current], typed);
    // Letters typed past the end of the word are shown after it.
    for (const x of el.querySelectorAll("[data-extra]")) x.remove();
    const chars = [...el.children];
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i] as HTMLElement;
      c.className =
        statuses[i] === "correct"
          ? "text-emerald-600 dark:text-emerald-400"
          : statuses[i] === "wrong"
            ? "text-red-600 dark:text-red-400 underline"
            : "";
    }
    if (extraChars > 0) {
      const extra = document.createElement("span");
      extra.dataset.extra = "";
      extra.className = "text-red-600 dark:text-red-400 underline opacity-70";
      extra.textContent = typed.slice(words[current].length, words[current].length + 12);
      el.appendChild(extra);
    }
  }

  /** True when the word was the last one of the visitor's own text. */
  function atTextEnd(): boolean {
    return source() === "custom" && current >= words.length - 1;
  }

  function commitWord(space = true) {
    const typed = (input?.value ?? "").trim();
    const target = words[current];
    const last = atTextEnd();
    attempts.push(last ? { target, typed, noSpace: true } : { target, typed });
    // Letters left out of the word count against accuracy.
    const missed = missedLetters(target, typed);
    keys.wrong += missed;
    if (missed > 0) addLetterStats(letters, [], target.slice(typed.length));
    if (space && !last) {
      typedChars++;
      timedKeys.push({ t: performance.now() - startedAt, ok: true });
    }
    prevValue = "";
    const el = wordEl(current);
    if (el) {
      el.classList.remove("bg-zinc-200", "dark:bg-zinc-700");
      const ok = isWordCorrect(words[current], typed);
      el.className = `${WORD_CLASS} ${
        ok
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-red-600 dark:text-red-400 line-through"
      }`;
      el.textContent = words[current];
    }
    current++;
    if (input) input.value = "";
    if (current >= words.length && last) {
      finish(Math.max(1, Math.min(performance.now() - startedAt, durationSec * 1000)));
      return;
    }
    if (words.length - current < 30) appendWords(WORD_BATCH);
    highlightCurrent();
  }

  function accuracyText(stats: TypingTestStats): string {
    return keys.correct + keys.wrong > 0 && attempts.length > 0
      ? formatPercent(stats.accuracy, { maxDecimals: 1 })
      : "—";
  }

  function showLive(stats: TypingTestStats) {
    if (liveWpmEl) liveWpmEl.textContent = formatInt(stats.wpm);
    if (liveCpmEl) liveCpmEl.textContent = formatInt(stats.cpm);
    if (liveAccuracyEl) liveAccuracyEl.textContent = accuracyText(stats);
  }

  function updateLive() {
    // performance.now() is monotonic: a system clock change (NTP, manual, sleep) cannot
    // stretch or cut the run.
    const elapsed = running ? performance.now() - startedAt : 0;
    const left = Math.max(0, durationSec - Math.floor(elapsed / 1000));
    if (timeLeftEl) timeLeftEl.textContent = String(running ? left : durationSec);
    showLive(computeStats(attempts, elapsed, keys));
    if (running && elapsed >= durationSec * 1000) finish();
  }

  function finish(elapsedMs = durationSec * 1000) {
    running = false;
    finished = true;
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    // The word cut off by the timer: a correct beginning earns its letters and is not a
    // mistake; a wrong one is still listed.
    const partial = (input?.value ?? "").trim();
    if (partial.length > 0 && current < words.length) {
      attempts.push({ target: words[current], typed: partial, partial: true });
    }
    if (input) input.disabled = true;

    const stats = computeStats(attempts, elapsedMs, keys);
    // The tiles above the text must not keep the numbers of the last tick.
    showLive(stats);
    if (timeLeftEl) {
      timeLeftEl.textContent = String(Math.max(0, durationSec - Math.floor(elapsedMs / 1000)));
    }
    if (wpmEl) wpmEl.textContent = formatInt(stats.wpm);
    if (rawWpmEl) rawWpmEl.textContent = formatInt(stats.rawWpm);
    if (cpmEl) cpmEl.textContent = formatInt(stats.cpm);
    if (accuracyEl) accuracyEl.textContent = accuracyText(stats);
    if (correctWordsEl) correctWordsEl.textContent = formatInt(stats.correctWords);
    if (wrongWordsEl) wrongWordsEl.textContent = formatInt(stats.wrongWords);

    if (breakdownEl) {
      breakdownEl.textContent = "";
      const wrong = attempts.filter(
        (a) =>
          a.typed !== "" &&
          !isWordCorrect(a.target, a.typed) &&
          !(a.partial && isCorrectPrefix(a.target, a.typed)),
      );
      if (wrong.length === 0) {
        const li = document.createElement("li");
        li.textContent = t.noMistakes;
        breakdownEl.appendChild(li);
      } else {
        for (const a of wrong) {
          const li = document.createElement("li");
          const target = document.createElement("span");
          target.className = "font-semibold";
          target.textContent = a.target;
          li.appendChild(target);
          li.appendChild(
            document.createTextNode(` — ${t.typedAs} ${a.typed.length > 0 ? a.typed : t.skipped}`),
          );
          breakdownEl.appendChild(li);
        }
      }
      breakdownWrapEl?.classList.remove("hidden");
    }
    if (resultEl) {
      const run: TypingRun = {
        at: Date.now(),
        language: language(),
        source: source(),
        duration: durationSec,
        cpm: stats.cpm,
        wpm: stats.wpm,
        accuracy: stats.accuracy,
        // An own text can end before the timer.
        ...(source() === "custom" ? { seconds: Math.round(elapsedMs / 100) / 10 } : {}),
      };
      const lastAttempt = attempts[attempts.length - 1];
      const typedText =
        attempts.map((a) => a.typed).join(" ") +
        (!lastAttempt || lastAttempt.partial || lastAttempt.noSpace ? "" : " ");
      details = {
        stats,
        run,
        elapsedMs,
        keys: timedKeys,
        letters,
        typedChars,
        strokes: strokeCount(typedText, language()),
        previousBest: countsForRecord(run) ? bestRun(history, runKey(run)) : undefined,
      };
      weak = renderDetails(resultEl, labels, details);
      if (stats.cpm > 0) {
        history = addRun(history, run);
        writeHistory(history);
        renderHistory();
      }
    }
    resultEl?.classList.remove("hidden");
    // The input is disabled now: keep keyboard users one Enter away from the next run.
    restartBtn?.focus({ preventScroll: true });
  }

  function reset(focus = true) {
    running = false;
    finished = false;
    attempts = [];
    keys = { correct: 0, wrong: 0 };
    timedKeys = [];
    letters = new Map();
    typedChars = 0;
    details = null;
    prevValue = "";
    current = 0;
    words = [];
    startedAt = 0;
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    durationSec = Number.parseInt(durationSelect?.value ?? "60", 10) || 60;
    if (wordsEl) wordsEl.textContent = "";
    customPanel?.classList.toggle("hidden", source() !== "custom");
    if (source() === "custom") describeCustom();
    appendWords(WORD_BATCH);
    if (wordsEl) wordsEl.scrollTop = 0;
    highlightCurrent();
    if (input) {
      input.disabled = words.length === 0;
      input.value = "";
    }
    renderHistory();
    resultEl?.classList.add("hidden");
    breakdownWrapEl?.classList.add("hidden");
    updateLive();
    // Not on page load: focusing there scrolls the page past the heading on a phone.
    if (focus) input?.focus({ preventScroll: true });
  }

  function describeCustom() {
    if (!customNote) return;
    const { words: own, cut } = prepareText(customText?.value ?? "");
    customNote.textContent =
      own.length === 0
        ? labels.customEmpty
        : fill(cut ? labels.customCut : labels.customReady, {
            chars: countOf(own.join(" ").length, labels.chars),
          });
  }

  function renderHistory() {
    const key = { language: language(), source: source(), duration: durationSec };
    const best = countsForRecord(key) ? bestRun(history, runKey(key)) : null;
    if (bestEl) {
      // After a run the result itself names the record.
      bestEl.textContent = best && !finished ? bestText(labels, best) : "";
    }
    historyWrap?.classList.toggle("hidden", history.length === 0);
    const summary = historyWrap?.querySelector<HTMLElement>("summary");
    if (summary) summary.textContent = fill(labels.historyCount, { n: formatInt(history.length) });
    if (!historyEl) return;
    historyEl.textContent = "";
    for (const r of history) {
      const li = document.createElement("li");
      li.textContent = historyLine(labels, r);
      historyEl.appendChild(li);
    }
  }

  input.addEventListener("input", () => {
    if (finished) return;
    if (!running) {
      running = true;
      startedAt = performance.now();
      timerId = window.setInterval(updateLive, 200);
    }
    const value = input.value;
    const typedPart = value.endsWith(" ") ? value.replace(/ +$/, "") : value;
    const added = keystrokeEvents(words[current] ?? "", prevValue, typedPart);
    const now = performance.now() - startedAt;
    for (const e of added) {
      if (e.ok) keys.correct++;
      else keys.wrong++;
      timedKeys.push({ t: now, ok: e.ok });
    }
    typedChars += added.length;
    addLetterStats(letters, added);
    prevValue = typedPart;
    if (value.endsWith(" ")) {
      if (value.trim().length > 0) commitWord();
      else {
        input.value = "";
        prevValue = "";
      }
      return;
    }
    paintCurrentChars();
    // The last word of an own text needs no space after it.
    if (atTextEnd() && isWordCorrect(words[current] ?? "", value)) commitWord(false);
  });
  // A pasted word is not a typed one.
  for (const kind of ["paste", "drop"]) input.addEventListener(kind, (e) => e.preventDefault());

  restartBtn?.addEventListener("click", () => reset());
  durationSelect?.addEventListener("change", () => reset());
  languageSelect?.addEventListener("change", () => {
    // The drill letters belong to the other alphabet.
    if (sourceSelect && source() === "weak") sourceSelect.value = "words";
    weak = [];
    hideDrill();
    reset();
  });

  function hideDrill() {
    const option = sourceSelect?.querySelector<HTMLOptionElement>('option[value="weak"]');
    if (option) option.hidden = option.disabled = drill.length === 0 || source() !== "weak";
  }

  sourceSelect?.addEventListener("change", () => {
    hideDrill();
    const custom = source() === "custom";
    reset(!custom);
    if (custom) customText?.focus({ preventScroll: true });
  });
  customText?.addEventListener("input", () => reset(false));
  container.querySelector("[data-btn-custom]")?.addEventListener("click", () => reset());
  container.querySelector("[data-btn-weak]")?.addEventListener("click", () => {
    if (!sourceSelect || weak.length === 0) return;
    drill = weak;
    const option = sourceSelect.querySelector<HTMLOptionElement>('option[value="weak"]');
    if (option) option.hidden = option.disabled = false;
    sourceSelect.value = "weak";
    reset();
  });
  container.querySelector("[data-btn-clear]")?.addEventListener("click", () => {
    history = [];
    writeHistory(history);
    renderHistory();
  });
  bindCopy(container.querySelector<HTMLElement>("[data-btn-share]"), () =>
    details ? shareText(labels, details, toolPageUrl()) : "",
  );
  container.querySelector("[data-btn-card]")?.addEventListener("click", () => {
    if (!details) return;
    const name = container.querySelector<HTMLInputElement>("[data-card-name]")?.value ?? "";
    drawCard(labels, details, name.trim().slice(0, 60)).toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = labels.card.file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }, "image/png");
  });
  // Esc starts a new run from anywhere in the tool, as in monkeytype.
  container.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    // Not while the own text or the name for the picture is being written.
    if (e.target !== input && (e.target as Element).matches("textarea, input")) return;
    e.preventDefault();
    reset();
  });

  reset(false);
}
