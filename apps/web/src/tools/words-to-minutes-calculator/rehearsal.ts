/**
 * Reading the script aloud against the clock: the sentence that should be spoken now is
 * marked and kept in view, and the real time gives the reader's own words per minute.
 */
import {
  MAX_WPM,
  MIN_WPM,
  type ParsedScript,
  type RehearsalLine,
  type TimingOptions,
  clockOf,
  cueTime,
  parseScript,
  rehearsalLines,
  scriptTiming,
} from "@belun/tool-engines/text/words-to-minutes-calculator";
import { speechStrings } from "./strings";

export interface RehearsalHost {
  script(): ParsedScript;
  timing(): TimingOptions;
  useWpm(wpm: number): void;
}

/** Shorter than this and the reading says nothing about the pace. */
const MIN_SECONDS = 5;

export function mountRehearsal(container: HTMLElement, host: RehearsalHost): { refresh(): void } {
  const t = speechStrings();
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const box = $<HTMLDetailsElement>("[data-rehearsal]");
  const view = $("[data-rehearsal-text]");
  const startBtn = $<HTMLButtonElement>("[data-rehearsal-start]");
  const finishBtn = $<HTMLButtonElement>("[data-rehearsal-finish]");
  const resetBtn = $<HTMLButtonElement>("[data-rehearsal-reset]");
  const elapsedOut = $("[data-rehearsal-elapsed]");
  const planOut = $("[data-rehearsal-plan]");
  const result = $("[data-rehearsal-result]");
  const useBtn = $<HTMLButtonElement>("[data-rehearsal-use]");
  const sizeInput = $<HTMLInputElement>("[data-rehearsal-size]");
  const note = $("[data-rehearsal-note]");
  if (!box || !view || !startBtn || !finishBtn || !resetBtn || !elapsedOut || !planOut || !result) {
    return { refresh() {} };
  }

  const PASSAGE = parseScript(t.passage);
  let script: ParsedScript = PASSAGE;
  let options: TimingOptions = host.timing();
  let lines: RehearsalLine[] = [];
  let spans: HTMLElement[] = [];
  let current = -1;
  /** Milliseconds gathered before the last start; `since` is null while stopped. */
  let gathered = 0;
  let since: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let measured = 0;
  let lock: { release(): Promise<void> } | null = null;

  const elapsed = () => (gathered + (since === null ? 0 : performance.now() - since)) / 1000;
  const touched = () => gathered > 0 || since !== null;

  function mark(index: number, scroll: boolean) {
    if (index === current) return;
    spans[current]?.removeAttribute("data-now");
    current = index;
    const span = spans[index];
    if (!span || !view) return;
    span.setAttribute("data-now", "");
    if (scroll) view.scrollTop = Math.max(0, span.offsetTop - view.clientHeight / 3);
  }

  function tick() {
    const now = elapsed();
    if (elapsedOut) elapsedOut.textContent = clockOf(Math.floor(now));
    let i = current < 0 ? 0 : current;
    if (lines[i] && lines[i].start > now) i = 0;
    while (i + 1 < lines.length && lines[i + 1].start <= now) i++;
    mark(i, true);
  }

  function paint() {
    if (!view || !planOut) return;
    lines = rehearsalLines(script, options);
    spans = [];
    current = -1;
    const nodes: Node[] = [];
    let p: HTMLParagraphElement | null = null;
    for (const line of lines) {
      if (line.opens || !p) {
        p = document.createElement("p");
        nodes.push(p);
      }
      const span = document.createElement("span");
      span.className = line.cue
        ? "text-zinc-500 italic data-[now]:bg-amber-200 dark:data-[now]:bg-amber-900 rounded"
        : "data-[now]:bg-amber-200 dark:data-[now]:bg-amber-900 rounded";
      span.textContent = line.text;
      p.append(span, " ");
      spans.push(span);
    }
    view.replaceChildren(...nodes);
    view.scrollTop = 0;
    planOut.textContent = clockOf(scriptTiming(script.words, script.cues, options).totalSeconds);
  }

  const setButtons = () => {
    const running = since !== null;
    startBtn.textContent =
      (running
        ? startBtn.dataset.pause
        : touched()
          ? startBtn.dataset.resume
          : startBtn.dataset.start) ?? "";
    finishBtn.disabled = !touched();
    resetBtn.disabled = !touched() && result.hidden;
  };

  async function keepAwake(on: boolean) {
    try {
      if (on && !lock) {
        const wake = (
          navigator as {
            wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> };
          }
        ).wakeLock;
        lock = (await wake?.request("screen")) ?? null;
        if (since === null) await keepAwake(false);
      } else if (!on && lock) {
        const held = lock;
        lock = null;
        await held.release();
      }
    } catch {
      // Not allowed or not supported: the screen may dim, nothing else changes.
    }
  }

  function stopClock() {
    if (since !== null) gathered += performance.now() - since;
    since = null;
    clearInterval(timer);
    void keepAwake(false);
  }

  function reset() {
    stopClock();
    gathered = 0;
    if (!elapsedOut || !result || !useBtn) return;
    elapsedOut.textContent = "0:00";
    result.hidden = true;
    useBtn.hidden = true;
    load();
    setButtons();
  }

  function load() {
    const own = host.script();
    script = own.words > 0 ? own : PASSAGE;
    options = host.timing();
    if (note) note.hidden = script !== PASSAGE;
    paint();
  }

  startBtn.addEventListener("click", () => {
    if (since !== null) {
      stopClock();
    } else {
      result.hidden = true;
      if (useBtn) useBtn.hidden = true;
      since = performance.now();
      timer = setInterval(tick, 100);
      tick();
      void keepAwake(true);
    }
    setButtons();
  });

  finishBtn.addEventListener("click", () => {
    stopClock();
    const took = elapsed();
    gathered = 0;
    setButtons();
    mark(-1, false);
    result.hidden = false;
    elapsedOut.textContent = clockOf(took);
    const cues = script.cues.reduce((sum, c) => sum + cueTime(c, options), 0);
    if (took < MIN_SECONDS || took <= cues) {
      result.textContent = t.tooShort;
      if (useBtn) useBtn.hidden = true;
    } else {
      const raw = script.words / ((took - cues) / 60);
      measured = Math.min(MAX_WPM, Math.max(MIN_WPM, Math.round(raw)));
      result.textContent = t.measured(
        script.words,
        clockOf(took),
        Math.round(raw),
        cues > 0 ? clockOf(cues) : "",
      );
      if (useBtn) {
        useBtn.textContent = t.usePace(measured);
        useBtn.hidden = raw > MAX_WPM * 1.5;
      }
    }
    setButtons();
  });

  resetBtn.addEventListener("click", reset);
  useBtn?.addEventListener("click", () => host.useWpm(measured));
  const resize = () => {
    view.style.fontSize = `${sizeInput?.value ?? 20}px`;
  };
  sizeInput?.addEventListener("input", resize);
  resize();

  // A space bar anywhere in the text box starts and stops, as on a clicker.
  view.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    e.preventDefault();
    startBtn.click();
  });
  box.addEventListener("toggle", () => {
    if (!box.open && since !== null) {
      stopClock();
      setButtons();
    }
    if (box.open && !touched()) load();
  });
  window.addEventListener("pagehide", () => void keepAwake(false));
  setButtons();

  return {
    /** The script or the pace has changed. A reading that is under way is left alone. */
    refresh() {
      if (!box.open || touched()) return;
      load();
    },
  };
}
