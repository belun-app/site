import {
  MAX_WPM,
  MIN_WPM,
  SILENT_READING_WPM,
  SPEECH_PACE_WPM,
  SPEECH_PACE_WPM_RU,
  type SpeechDirection,
  type SpeechPaceKey,
  type SpeechPaceTime,
  WORDS_PER_PAGE_RU,
  WORDS_PER_SCRIPT_PAGE,
  countSpeechWords,
  parseCount,
  parseLocaleNumber,
  speechTime,
  targetSecondsFrom,
  wordsFromCharacters,
  wordsToMinutes,
} from "@belun/tool-engines/text/words-to-minutes-calculator";
import { bindArrowStep } from "../../lib/num";

/** Slow, average and fast in the language of the page. */
export const pacesOf = (lang: "en" | "ru"): Record<SpeechPaceKey, number> =>
  lang === "ru" ? SPEECH_PACE_WPM_RU : SPEECH_PACE_WPM;

export interface SpeechState {
  direction: SpeechDirection;
  words: number;
  wpm: number;
  targetSeconds: number;
  /** The word count comes from the pasted script, not from the field. */
  fromText: boolean;
}

/**
 * What a page can add to the plain sum: its own way to count a script (directions left out,
 * figures as they are said) and time on top of the words (pauses, slides, spare time).
 */
export interface SpeechPlug {
  countWords(text: string): number;
  /** Seconds for that many words at that pace, everything included. */
  totalSeconds(words: number, wpm: number, fromText: boolean): number;
  /** Words that fit a slot at that pace. */
  wordsFor(targetSeconds: number, wpm: number): number;
  changed(state: SpeechState): void;
}

export interface SpeechControls {
  getText(): string;
  setText(text: string): void;
  setWords(words: number): void;
  setTarget(seconds: number): void;
  setWpm(wpm: number): void;
  setDirection(direction: SpeechDirection): void;
  /** Counts the pasted script again, after a counting option has changed. */
  recount(): void;
  update(): void;
}

/**
 * The word-count field is the single source of truth for the timings. The textarea is a
 * helper that fills it, so pasting a script and typing a count can never disagree.
 */
export function mount(container: HTMLElement, plug?: SpeechPlug): SpeechControls | undefined {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-text]");
  const wordsInput = container.querySelector<HTMLInputElement>("[data-words]");
  const charsInput = container.querySelector<HTMLInputElement>("[data-chars]");
  const minutesInput = container.querySelector<HTMLInputElement>("[data-target-minutes]");
  const secondsInput = container.querySelector<HTMLInputElement>("[data-target-seconds]");
  const wpmInput = container.querySelector<HTMLInputElement>("[data-wpm]");
  const wpmRange = container.querySelector<HTMLInputElement>("[data-wpm-range]");
  if (!textarea || !wordsInput || !minutesInput || !secondsInput || !wpmInput || !wpmRange) {
    return undefined;
  }

  const locale = container.dataset.locale ?? "en";
  const lang: "en" | "ru" = locale.startsWith("ru") ? "ru" : "en";
  const number = new Intl.NumberFormat(locale);
  const oneDecimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const paces = pacesOf(lang);
  const wordsPerPage = lang === "ru" ? WORDS_PER_PAGE_RU : WORDS_PER_SCRIPT_PAGE;
  const readingWpm = Number(container.dataset.readingWpm) || SILENT_READING_WPM;
  const labels = {
    hour: container.dataset.labelHour ?? "h",
    minute: container.dataset.labelMinute ?? "min",
    second: container.dataset.labelSecond ?? "sec",
  };
  /** Word forms for "1 word / 2 words / 5 words" (Russian has three). */
  const wordForms = {
    one: container.dataset.wordOne ?? "word",
    few: container.dataset.wordFew ?? container.dataset.wordOther ?? "words",
    many: container.dataset.wordMany ?? container.dataset.wordOther ?? "words",
    other: container.dataset.wordOther ?? "words",
  };
  const plural = new Intl.PluralRules(locale);
  const wordForm = (n: number) =>
    wordForms[plural.select(n) as keyof typeof wordForms] ?? wordForms.other;

  const all = (attr: string) => [...container.querySelectorAll<HTMLElement>(`[${attr}]`)];
  const write = (attr: string, text: string) => {
    for (const el of all(attr)) el.textContent = text;
  };

  /** Reads a field as typed in the page language: "1,000" / "1 000", "2.5" / "2,5". */
  const num = (input: HTMLInputElement): number => {
    const value = parseLocaleNumber(input.value, lang);
    return Number.isFinite(value) ? value : 0;
  };

  /** A count of things: "1,500", "1.500" and "1 500" are all fifteen hundred. */
  const wholeNum = (input: HTMLInputElement): number => {
    const value = parseCount(input.value, lang);
    return Number.isFinite(value) ? value : 0;
  };

  /** Fields that take a whole number, and those that take any number from zero up. */
  const whole = [...container.querySelectorAll<HTMLInputElement>("[data-check='whole']")];
  const numeric = [...container.querySelectorAll<HTMLInputElement>("[data-check='number']")];
  const hints = [...container.querySelectorAll<HTMLElement>("[data-hint]")];
  const fits = (input: HTMLInputElement): boolean => {
    if (!input.value.trim()) return true;
    if (!whole.includes(input)) return parseLocaleNumber(input.value, lang) >= 0;
    const value = parseCount(input.value, lang);
    return Number.isInteger(value) && value >= 0;
  };
  /** One line under a group of fields says what was expected; the sum goes on as before. */
  function showHints() {
    const bad = new Set<string>();
    for (const input of [...whole, ...numeric]) {
      const ok = fits(input);
      input.setAttribute("aria-invalid", String(!ok));
      if (!ok) bad.add(input.dataset.hintId ?? "");
    }
    for (const hint of hints) {
      const text = bad.has(hint.dataset.hint ?? "") ? (hint.dataset.message ?? "") : "";
      if (hint.textContent !== text) hint.textContent = text;
    }
  }

  const countWords = (text: string) => (plug ? plug.countWords(text) : countSpeechWords(text));
  /** Set by the textarea, cleared as soon as a count is typed over it. */
  let fromText =
    textarea.value.trim().length > 0 && countWords(textarea.value) === wholeNum(wordsInput);

  /** "1 h 4 min 12 sec", with the zero components dropped. */
  function verbose(time: SpeechPaceTime): string {
    if (time.totalSeconds <= 0) return "—";
    const parts: string[] = [];
    if (time.hours) parts.push(`${time.hours} ${labels.hour}`);
    if (time.minutes) parts.push(`${time.minutes} ${labels.minute}`);
    if (time.seconds || parts.length === 0) parts.push(`${time.seconds} ${labels.second}`);
    return parts.join(" ");
  }

  const clock = (time: SpeechPaceTime) => (time.totalSeconds > 0 ? time.clock : "—");
  const count = (value: number) => (value > 0 ? number.format(value) : "—");

  function currentDirection(): SpeechDirection {
    const active = container.querySelector<HTMLButtonElement>("[data-mode][aria-pressed='true']");
    return active?.dataset.mode === "timeToWords" ? "timeToWords" : "wordsToTime";
  }

  const paceButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-pace]")];

  function update() {
    const direction = currentDirection();
    showHints();

    for (const panel of all("data-panel")) {
      panel.hidden = panel.dataset.panel !== direction;
    }
    for (const group of all("data-results")) {
      group.hidden = group.dataset.results !== direction;
    }

    const targetSeconds = targetSecondsFrom(num(minutesInput), num(secondsInput));
    const result = wordsToMinutes({
      direction,
      words: wholeNum(wordsInput),
      targetSeconds,
      wpm: num(wpmInput),
      readingWpm,
      paces,
      wordsPerPage,
    });
    if (plug) {
      const { slow, average, fast } = paces;
      if (direction === "timeToWords") {
        result.words = plug.wordsFor(targetSeconds, result.wpm);
        result.scriptPages = result.words / wordsPerPage;
        result.wordsAtSlow = plug.wordsFor(targetSeconds, slow);
        result.wordsAtAverage = plug.wordsFor(targetSeconds, average);
        result.wordsAtFast = plug.wordsFor(targetSeconds, fast);
      } else {
        const timed = (wpm: number) =>
          speechTime(plug.totalSeconds(result.words, wpm, fromText), wpm);
        result.headline = timed(result.wpm);
        result.slow = timed(slow);
        result.average = timed(average);
        result.fast = timed(fast);
      }
    }

    // Every direction has its own copy of the headline: write to all of them, the hidden
    // one included, so switching modes never shows a stale figure.
    for (const group of all("data-results")) {
      const timeToWords = group.dataset.results === "timeToWords";
      for (const el of group.querySelectorAll<HTMLElement>("[data-out-headline]")) {
        el.textContent = timeToWords ? count(result.words) : clock(result.headline);
      }
      for (const el of group.querySelectorAll<HTMLElement>("[data-out-headline-verbose]")) {
        el.textContent = verbose(result.headline);
      }
    }
    write("data-out-wpm", number.format(result.wpm));

    write("data-out-slow", clock(result.slow));
    write("data-out-average", clock(result.average));
    write("data-out-fast", clock(result.fast));
    write("data-out-reading", clock(result.silentReading));
    write("data-out-pages", result.scriptPages > 0 ? oneDecimal.format(result.scriptPages) : "—");
    write("data-out-words", count(result.words));
    // Characters belong to the pasted script: show them only while the word count still
    // comes from that script, not after the count was typed over or in the other mode.
    const ofScript = direction === "wordsToTime" && fromText;
    write("data-out-characters", ofScript ? count(textarea.value.trim().length) : "—");
    write("data-out-words-slow", count(result.wordsAtSlow));
    write("data-out-words-average", count(result.wordsAtAverage));
    write("data-out-words-fast", count(result.wordsAtFast));

    // "72 слова при среднем темпе", not "72 слов": captions agree with their number.
    const byKey: Record<string, number> = {
      headline: result.words,
      slow: result.wordsAtSlow,
      average: result.wordsAtAverage,
      fast: result.wordsAtFast,
    };
    for (const el of all("data-word-label")) {
      const n = byKey[el.dataset.wordLabel ?? ""] ?? 0;
      el.textContent = `${wordForm(n)}${el.dataset.tail ?? ""}`;
    }

    for (const button of paceButtons) {
      const key = button.dataset.pace as SpeechPaceKey;
      button.setAttribute("aria-pressed", String(paces[key] === result.wpm));
    }
    plug?.changed({ direction, words: result.words, wpm: result.wpm, targetSeconds, fromText });
  }

  function setWpm(value: number) {
    const clamped = Math.min(MAX_WPM, Math.max(MIN_WPM, Math.round(value)));
    wpmInput.value = String(clamped);
    wpmRange.value = String(clamped);
  }

  function readText() {
    fromText = textarea.value.trim().length > 0;
    wordsInput.value = String(countWords(textarea.value));
    if (charsInput) charsInput.value = String(textarea.value.trim().length);
  }

  textarea.addEventListener("input", () => {
    readText();
    update();
  });

  charsInput?.addEventListener("input", () => {
    fromText = false;
    wordsInput.value = String(wordsFromCharacters(wholeNum(charsInput)));
    update();
  });
  wordsInput.addEventListener("input", () => {
    fromText = false;
    if (charsInput) charsInput.value = "";
  });

  wpmRange.addEventListener("input", () => {
    setWpm(num(wpmRange));
    update();
  });
  wpmInput.addEventListener("input", () => {
    // A field cleared mid-edit is not a pace of 0: keep the last result until a number is in.
    if (!wpmInput.value.trim()) return;
    wpmRange.value = String(Math.min(MAX_WPM, Math.max(MIN_WPM, num(wpmInput) || MIN_WPM)));
    update();
  });
  wpmInput.addEventListener("change", () => {
    setWpm(num(wpmInput) || paces.average);
    update();
  });

  for (const button of paceButtons) {
    button.addEventListener("click", () => {
      const key = button.dataset.pace as SpeechPaceKey;
      if (!(key in paces)) return;
      setWpm(paces[key]);
      update();
    });
  }

  for (const button of container.querySelectorAll<HTMLButtonElement>("[data-preset-minutes]")) {
    button.addEventListener("click", () => {
      minutesInput.value = button.dataset.presetMinutes ?? "5";
      secondsInput.value = "0";
      update();
    });
  }

  const modeButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-mode]")];
  const activeMode = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
  // The hover tint is for the inactive button only; on the active one it would paint a light
  // background under white text.
  const inactiveHover = "hover:bg-zinc-100 dark:hover:bg-zinc-800";
  function paintModes(active: HTMLButtonElement | undefined) {
    for (const other of modeButtons) {
      const on = other === active;
      other.setAttribute("aria-pressed", String(on));
      for (const cls of activeMode.split(" ")) other.classList.toggle(cls, on);
      for (const cls of inactiveHover.split(" ")) other.classList.toggle(cls, !on);
    }
  }
  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      paintModes(button);
      update();
    });
  }
  paintModes(modeButtons.find((b) => b.getAttribute("aria-pressed") === "true"));

  for (const input of [wordsInput, minutesInput, secondsInput]) {
    input.addEventListener("input", update);
    input.addEventListener("change", update);
  }
  for (const input of [wordsInput, charsInput, minutesInput, secondsInput]) {
    bindArrowStep(input, { min: 0 });
  }

  update();

  const pad = (n: number) => String(Math.floor(n));
  return {
    getText: () => textarea.value,
    setText(text) {
      textarea.value = text;
      readText();
      update();
    },
    setWords(words) {
      fromText = false;
      wordsInput.value = String(Math.max(0, Math.floor(words)));
      if (charsInput) charsInput.value = "";
      update();
    },
    setTarget(seconds) {
      minutesInput.value = pad(seconds / 60);
      secondsInput.value = pad(seconds % 60);
      update();
    },
    setWpm(wpm) {
      setWpm(wpm);
      update();
    },
    setDirection(direction) {
      paintModes(modeButtons.find((b) => b.dataset.mode === direction));
      update();
    },
    recount() {
      if (fromText) readText();
      update();
    },
    update,
  };
}
