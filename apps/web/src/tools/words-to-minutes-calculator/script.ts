/**
 * The script tools on top of the calculator: what is said and what is not,
 * pauses, slides and spare time, a time limit, timed sections and minute marks, a rehearsal
 * timer and synthetic voices. The text never leaves the page.
 */
import {
  type Cue,
  MAX_WPM,
  type ParsedScript,
  type ScriptOptions,
  type TimingOptions,
  checkLimit,
  clockOf,
  markedScript,
  parseCount,
  parseLength,
  parseScript,
  scriptSections,
  scriptTiming,
  wordsForTarget,
} from "@belun/tool-engines/text/words-to-minutes-calculator";
import { bindCopy } from "../../lib/copy";
import { formatInt, pageLang, parseNum } from "../../lib/num";
import { mountFile } from "../word-counter/file";
import { type SpeechState, mount, pacesOf } from "./mount";
import { mountRehearsal } from "./rehearsal";
import { speechStrings } from "./strings";
import { mountVoices } from "./voices";

const EMPTY = parseScript("");

/** "1:09", "0:25" for the notes; seconds are rounded as everywhere else. */
const clock = (seconds: number) => clockOf(Math.abs(seconds));

export function mountSpeechTime(container: HTMLElement): void {
  const t = speechStrings();
  const lang = pageLang();
  const paces = pacesOf(lang);
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const $$ = <T extends HTMLElement>(sel: string) => [...container.querySelectorAll<T>(sel)];

  const optionBoxes = $$<HTMLInputElement>("[data-option]");
  const pauseInput = $<HTMLInputElement>("[data-pause-seconds]");
  const slidesInput = $<HTMLInputElement>("[data-slides]");
  const slideInput = $<HTMLInputElement>("[data-slide-seconds]");
  const bufferSelect = $<HTMLSelectElement>("[data-buffer]");
  const limitInput = $<HTMLInputElement>("[data-limit]");
  const verdict = $("[data-verdict]");
  const countNote = $("[data-count-note]");
  const saidBox = $<HTMLDetailsElement>("[data-said-box]");
  const saidBody = $("[data-said-body]");
  const extraNote = $("[data-extra-note]");
  const rangeNote = $("[data-range-note]");
  const scriptPanel = $("[data-script-panel]");
  const sectionsBody = $("[data-sections-body]");
  const speakersBox = $("[data-speakers]");
  const speakersBody = $("[data-speakers-body]");
  const everySelect = $<HTMLSelectElement>("[data-every]");
  const marksOut = $<HTMLTextAreaElement>("[data-marks]");
  if (!countNote || !scriptPanel || !sectionsBody || !marksOut || !everySelect) return;

  let script: ParsedScript = EMPTY;
  let parsedFor: string | null = null;
  let state: SpeechState | null = null;

  const options = (): ScriptOptions => {
    const on = (name: string) =>
      optionBoxes.find((box) => box.dataset.option === name)?.checked ?? false;
    return {
      skipBrackets: on("brackets"),
      skipParentheses: on("parentheses"),
      skipSpeakers: on("speakers"),
      sayNumbers: on("numbers"),
      lang,
    };
  };

  /** A number field: empty and nonsense fall back, negatives count as zero. */
  const field = (input: HTMLInputElement | null, fallback: number, max: number) => {
    const value = input ? parseNum(input.value) : Number.NaN;
    return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;
  };

  const timing = (wpm: number): TimingOptions => ({
    wpm,
    pauseSeconds: field(pauseInput, 2, 600),
    slideSeconds: field(slideInput, 5, 600),
    slides: Math.min(
      1000,
      Math.max(0, Math.floor(parseCount(slidesInput?.value ?? "", lang)) || 0),
    ),
    bufferPercent: Number(bufferSelect?.value ?? 0) || 0,
  });

  const cuesOf = (fromText: boolean): readonly Cue[] => (fromText ? script.cues : []);

  function read(text: string): ParsedScript {
    const key = `${JSON.stringify(options())}\n${text}`;
    if (key !== parsedFor) {
      script = text.trim() ? parseScript(text, options()) : EMPTY;
      parsedFor = key;
    }
    return script;
  }

  // --- notes under the text -----------------------------------------------------------

  function showCount(s: SpeechState) {
    if (!countNote) return;
    if (!s.fromText || s.direction === "timeToWords") {
      countNote.hidden = true;
      if (saidBox) saidBox.hidden = true;
      return;
    }
    const parts = [t.leftOut(script.skippedWords)];
    if (script.words > script.writtenWords) {
      parts.push(t.onPaper(script.writtenWords, script.words));
    }
    if (script.subtitleSeconds) {
      const wpm = Math.round(script.words / (script.subtitleSeconds / 60));
      parts.push(t.subtitles(clock(script.subtitleSeconds), wpm));
    }
    countNote.textContent = parts.filter(Boolean).join(" ");
    countNote.hidden = !countNote.textContent;

    // "14 → fourteen" is one word either way: only what changes the count is listed.
    const said = script.tokens.filter(
      (token) => token.said && token.words !== token.raw.split(/\s+/).length,
    );
    if (!saidBox || !saidBody) return;
    saidBox.hidden = said.length === 0;
    const shown = said.slice(0, 60);
    saidBody.replaceChildren(
      ...shown.map((token) => {
        const li = document.createElement("li");
        const raw = document.createElement("span");
        raw.className = "font-mono";
        raw.textContent = token.raw.replace(/[.,;:!?]$/, "");
        li.append(raw, t.figure(token.said ?? "", token.words));
        return li;
      }),
    );
    if (said.length > shown.length) {
      const li = document.createElement("li");
      li.textContent = t.more(said.length - shown.length);
      saidBody.append(li);
    }
  }

  function showTime(s: SpeechState) {
    if (!extraNote || !rangeNote) return;
    const opts = timing(s.wpm);
    if (s.direction === "timeToWords") {
      const slides = (opts.slides ?? 0) * (opts.slideSeconds ?? 0);
      extraNote.textContent = t.slot(slides > 0 ? clock(slides) : "", opts.bufferPercent ?? 0);
      extraNote.hidden = !extraNote.textContent;
      rangeNote.hidden = true;
      return;
    }
    const time = scriptTiming(s.words, cuesOf(s.fromText), opts);
    const part = (seconds: number) => (seconds > 0 ? clock(seconds) : "");
    extraNote.textContent = t.parts(
      clock(time.speechSeconds),
      part(time.pauseSeconds),
      part(time.slideSeconds),
      part(time.bufferSeconds),
    );
    extraNote.hidden = !extraNote.textContent;
    const at = (wpm: number) =>
      clock(scriptTiming(s.words, cuesOf(s.fromText), { ...opts, wpm }).totalSeconds);
    rangeNote.textContent = t.range(at(s.wpm * 1.1), at(s.wpm * 0.9));
    rangeNote.hidden = s.words <= 0;
  }

  function showLimit(s: SpeechState) {
    if (!verdict || !limitInput) return;
    const raw = limitInput.value.trim();
    const limit = parseLength(raw);
    limitInput.setAttribute("aria-invalid", String(raw !== "" && !(limit > 0)));
    if (s.direction === "timeToWords" || !raw) {
      verdict.textContent = "";
      verdict.dataset.state = "";
      return;
    }
    if (!(limit > 0)) {
      verdict.textContent = t.limitFormat;
      verdict.dataset.state = "bad";
      return;
    }
    if (s.words <= 0) {
      verdict.textContent = "";
      verdict.dataset.state = "";
      return;
    }
    const c = checkLimit(s.words, cuesOf(s.fromText), timing(s.wpm), limit);
    const over = Math.round(c.overSeconds);
    if (over > 0) {
      verdict.textContent =
        c.words >= s.words
          ? t.noRoom(clock(over), clock(limit))
          : t.over(
              clock(over),
              clock(limit),
              c.words,
              c.wpmNeeded !== null && c.wpmNeeded <= MAX_WPM ? c.wpmNeeded : null,
            );
      verdict.dataset.state = "bad";
    } else {
      const free = Math.max(0, -c.words);
      verdict.textContent =
        over === 0 ? t.exact(clock(limit)) : t.fits(clock(limit), clock(over), free);
      verdict.dataset.state = "good";
    }
  }

  // --- sections, speakers, marks ------------------------------------------------------

  function showScript(s: SpeechState) {
    if (!scriptPanel || !sectionsBody || !marksOut || !everySelect) return;
    const on = s.fromText && s.direction === "wordsToTime" && script.words > 0;
    scriptPanel.hidden = !on;
    if (!on) return;
    const opts = timing(s.wpm);
    const sections = scriptSections(script, opts);
    const shown = sections.slice(0, 200);
    sectionsBody.replaceChildren(
      ...shown.map((section) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-200 dark:border-zinc-800 align-top";
        const cell = (text: string, cls: string) => {
          const td = document.createElement("td");
          td.className = cls;
          td.textContent = text;
          tr.append(td);
        };
        cell(clock(section.start), "py-1.5 pr-4 font-mono tabular-nums");
        cell(section.title, "py-1.5 pr-4 [overflow-wrap:anywhere]");
        cell(formatInt(section.words), "py-1.5 pr-4 tabular-nums text-right");
        cell(clock(section.seconds), "py-1.5 tabular-nums text-right");
        return tr;
      }),
    );
    if (sections.length > shown.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 4;
      td.className = "py-1.5 text-zinc-500";
      td.textContent = t.moreSections(sections.length - shown.length);
      tr.append(td);
      sectionsBody.append(tr);
    }

    if (speakersBox && speakersBody) {
      const named = script.speakers.filter((sp) => sp.name);
      speakersBox.hidden = named.length < 2;
      speakersBody.textContent = named
        .map((sp) => t.speaker(sp.name, clock((sp.words / s.wpm) * 60), sp.words))
        .join(", ");
    }

    marksOut.value = markedScript(script, opts, Number(everySelect.value) || 60);
  }

  function cueSheet(s: SpeechState): string {
    const opts = timing(s.wpm);
    const total = scriptTiming(s.words, script.cues, opts).totalSeconds;
    const [start, length, words, section] = t.sheetColumns;
    const rows = scriptSections(script, opts).map((sec) => [
      clock(sec.start),
      clock(sec.seconds),
      String(sec.words),
      sec.title,
    ]);
    const line = (row: string[]) =>
      `${row[0].padStart(7)}  ${row[1].padStart(6)}  ${row[2].padStart(5)}  ${row[3]}`;
    const every = everySelect?.selectedOptions[0]?.textContent?.trim() ?? "";
    return [
      t.sheetHead(clock(total), s.words, s.wpm),
      "",
      ...[[start, length, words, section], ...rows].map(line),
      "",
      t.sheetMarks(every),
      "",
      marksOut?.value ?? "",
    ].join("\n");
  }

  function summary(s: SpeechState): string {
    if (s.direction === "timeToWords") {
      return `${t.resultWords(clock(s.targetSeconds), s.words, s.wpm)} (${t.page})`;
    }
    const total = scriptTiming(s.words, cuesOf(s.fromText), timing(s.wpm)).totalSeconds;
    const extra = extraNote && !extraNote.hidden ? ` (${extraNote.textContent})` : "";
    return `${t.resultTime(s.words, clock(total), s.wpm, extra)} (${t.page})`;
  }

  /** A link that opens the page with the same numbers. The script itself is never in it. */
  function link(s: SpeechState): string {
    const url = new URL(location.href);
    const parts =
      s.direction === "timeToWords" ? [`time=${clock(s.targetSeconds)}`] : [`words=${s.words}`];
    parts.push(`wpm=${s.wpm}`);
    const opts = timing(s.wpm);
    if (opts.slides) parts.push(`slides=${opts.slides}`, `per=${opts.slideSeconds}`);
    if (opts.bufferPercent) parts.push(`spare=${opts.bufferPercent}`);
    const limit = parseLength(limitInput?.value ?? "");
    if (limit > 0 && s.direction === "wordsToTime") parts.push(`limit=${clock(limit)}`);
    url.search = "";
    url.hash = parts.join("&");
    return url.href;
  }

  // --- wiring -------------------------------------------------------------------------

  const rehearsal = mountRehearsal(container, {
    script: () => (state?.fromText ? script : EMPTY),
    timing: () => timing(state?.wpm ?? paces.average),
    useWpm: (wpm) => controls?.setWpm(wpm),
  });
  const voices = mountVoices(container, {
    script: () => (state?.fromText ? script : EMPTY),
    words: () => state?.words ?? 0,
    useWpm: (wpm) => controls?.setWpm(wpm),
  });

  const controls = mount(container, {
    countWords: (text) => read(text).words,
    totalSeconds: (words, wpm, fromText) =>
      scriptTiming(words, cuesOf(fromText), timing(wpm)).totalSeconds,
    wordsFor: (target, wpm) => wordsForTarget(target, timing(wpm)),
    changed(next) {
      state = next;
      showCount(next);
      showTime(next);
      showLimit(next);
      showScript(next);
      rehearsal.refresh();
      voices.refresh();
    },
  });
  const ctl = controls;
  if (!ctl) return;

  for (const box of optionBoxes) box.addEventListener("change", () => ctl.recount());
  for (const input of [pauseInput, slidesInput, slideInput, limitInput]) {
    input?.addEventListener("input", () => ctl.update());
  }
  bufferSelect?.addEventListener("change", () => ctl.update());
  everySelect.addEventListener("change", () => ctl.update());

  const file = mountFile(container, ctl.getText, ctl.setText);
  $("[data-text]")?.addEventListener("input", () => file.clear());
  $("[data-sample]")?.addEventListener("click", () => {
    if (ctl.getText() === t.sample) return;
    if (ctl.getText().trim() && !confirm(t.replaceSample)) return;
    file.clear();
    ctl.setDirection("wordsToTime");
    ctl.setText(t.sample);
  });
  $("[data-clear]")?.addEventListener("click", () => {
    file.clear();
    ctl.setText("");
    $("[data-text]")?.focus();
  });

  bindCopy($("[data-copy-result]"), () => (state ? summary(state) : ""));
  bindCopy($("[data-copy-link]"), () => (state ? link(state) : ""));
  bindCopy($("[data-copy-marks]"), () => marksOut.value);
  $("[data-download-sheet]")?.addEventListener("click", () => {
    if (!state) return;
    const blob = new Blob(["﻿", cueSheet(state)], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = t.sheetName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // #words=500&wpm=130, #time=5:00: the links in the tables and the ones people share.
  function applyHash(hash: string): boolean {
    const q = new URLSearchParams(hash.replace(/^#/, ""));
    const words = q.has("words") ? parseNum(q.get("words") ?? "") : Number.NaN;
    const time = q.has("time") ? parseLength(q.get("time") ?? "") : Number.NaN;
    if (!(words > 0) && !(time > 0)) return false;
    const wpm = parseNum(q.get("wpm") ?? "");
    const set = (input: HTMLInputElement | null, key: string) => {
      if (input && q.has(key)) input.value = q.get(key) ?? "";
    };
    set(slidesInput, "slides");
    set(slideInput, "per");
    set(limitInput, "limit");
    if (bufferSelect && q.has("spare")) {
      const value = q.get("spare") ?? "";
      if ([...bufferSelect.options].some((o) => o.value === value)) bufferSelect.value = value;
    }
    if (q.has("wpm") && Number.isFinite(wpm)) ctl?.setWpm(wpm);
    if (time > 0) {
      ctl?.setDirection("timeToWords");
      ctl?.setTarget(Math.min(time, 360000));
    } else {
      ctl?.setDirection("wordsToTime");
      ctl?.setWords(Math.min(words, 1e9));
    }
    return true;
  }
  applyHash(location.hash);
  window.addEventListener("hashchange", () => {
    if (applyHash(location.hash)) container.scrollIntoView({ block: "start" });
  });
  // At once on a click, also when the same link is clicked twice and the address stays.
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href^='#']");
    if (a && applyHash(a.hash)) {
      container.scrollIntoView({ block: "start" });
    }
  });
}
