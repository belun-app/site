import {
  ALARM_TOLERANCE_MS,
  type SavedStopwatch,
  alarmIsDue,
  alarmNeedsReschedule,
  clampSignal,
  computeLaps,
  countdownFromFields,
  formatCountdown,
  formatDuration,
  lapPace,
  lapSummary,
  lapsToTable,
  normalizeSignal,
  parseSavedStopwatch,
  parseSavedTimer,
  parseTimerHash,
  signalMarks,
  splitSeconds,
} from "@belun/tool-engines/utility/stopwatch-timer";
import { copyWithFeedback } from "../../lib/copy";
import { createAudioContext, screenWakeLock, unlockAudio } from "../../lib/media";
import { formatNumber, pageLang, readNum } from "../../lib/num";
import { countOf } from "../../lib/plural";

const HIGHLIGHT_FAST = "text-emerald-600 dark:text-emerald-400";
const HIGHLIGHT_SLOW = "text-rose-600 dark:text-rose-400";
/** A ▲/▼ after the split, so the fastest/slowest lap is not marked by colour alone. */
const MARK_FAST = "after:content-['_▲']";
const MARK_SLOW = "after:content-['_▼']";
const TICK_MS = 33;
/** Decimal sign of the page language: "00:01,51" on RU, "00:01.51" on EN. */
const SEP = pageLang() === "ru" ? "," : ".";

interface Beep {
  osc: OscillatorNode;
  gain: GainNode;
  /** Audio-clock time (s) the beep starts at. */
  at: number;
}

/** One context for the alarm and the repeating signal, made inside the first Start click. */
let sharedContext: AudioContext | null = null;
function audioContext(): AudioContext | null {
  sharedContext ??= createAudioContext();
  return sharedContext;
}

/** Queues one beep on the audio clock. */
function queueBeep(ctx: AudioContext, at: number, frequency: number, length: number): Beep {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length - 0.02);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length);
  return { osc, gain, at };
}

function cancelBeeps(beeps: readonly Beep[]): void {
  for (const { osc, gain } of beeps) {
    try {
      osc.stop(0);
    } catch {
      // Already stopped.
    }
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}

/** Asks the browser to give the audio back (call, other app, sleep); one request at a time. */
let resuming = false;
function wakeAudio(ctx: AudioContext): void {
  if (resuming) return;
  resuming = true;
  try {
    Promise.resolve(ctx.resume?.())
      .catch(() => {})
      .finally(() => {
        resuming = false;
      });
  } catch {
    resuming = false;
  }
}

/**
 * The timer alarm. The context is created and resumed inside the Start click (iOS
 * Safari plays nothing from a context made later), and the three beeps are queued on
 * the audio clock right away, for the moment the countdown ends: the audio clock is
 * not throttled in a background tab, so the beeps sound on time even when the page's
 * own timers only wake once a minute.
 *
 * The countdown itself runs on the system clock, and the audio clock stops while the
 * phone sleeps or a call takes the audio. So every tick compares the two and re-queues
 * the beeps when they drifted apart, and at 00:00 beeps still far ahead on a stalled
 * clock are replaced by beeps right away. Every queued beep keeps a handle, so pause,
 * reset and a new start cancel it: no late beep sounds during the next countdown.
 */
class Alarm {
  private ctx: AudioContext | null = null;
  private nodes: Beep[] = [];
  /** Audio-clock time (s) of the first queued beep; NaN when nothing is queued. */
  private at = Number.NaN;
  /** ctx.currentTime at the last check: a clock that has not moved yet tells nothing. */
  private lastClock = Number.NaN;

  /** Call inside the Start click (also on resume after a pause). */
  arm(remainingMs: number): void {
    this.ctx ??= audioContext();
    if (!this.ctx) return;
    unlockAudio(this.ctx);
    this.schedule(remainingMs);
  }

  /** On every tick of a running countdown: re-queue the beeps if the clocks drifted apart. */
  sync(wallRemainingMs: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.nodes.length) return;
    if (ctx.state !== "running") {
      // Interrupted (call, other app, sleep): ask for the audio back, compare once it runs.
      wakeAudio(ctx);
      return;
    }
    const now = ctx.currentTime;
    if (now === this.lastClock) return;
    this.lastClock = now;
    if (alarmNeedsReschedule((this.at - now) * 1000, wallRemainingMs))
      this.schedule(wallRemainingMs);
  }

  /** The countdown reached 00:00 on the system clock. */
  finish(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const due =
      this.nodes.length > 0 &&
      ctx.state === "running" &&
      alarmIsDue((this.at - ctx.currentTime) * 1000);
    if (due) return; // The queued beeps are sounding now.
    // Still far ahead on a clock that stood still: beep now instead.
    this.schedule(0);
    if (ctx.state !== "running") wakeAudio(ctx);
  }

  pause(): void {
    this.cancel();
  }

  cancel(): void {
    cancelBeeps(this.nodes);
    this.nodes = [];
    this.at = Number.NaN;
  }

  private schedule(remainingMs: number): void {
    this.cancel();
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const at = now + Math.max(0, remainingMs) / 1000;
      for (let i = 0; i < 3; i++) this.nodes.push(queueBeep(ctx, at + i * 0.35, 880, 0.3));
      this.at = at;
      this.lastClock = now;
    } catch {
      this.cancel();
    }
  }
}

/** How far ahead (ms) signals are queued: longer than a background tab's 60 s wake-ups. */
const SIGNAL_HORIZON_MS = 150_000;

/**
 * The stopwatch's repeating signal ("a beep every 30 s"). Like the alarm, the beeps wait on
 * the audio clock, so a throttled background tab does not delay them; every tick tops the
 * queue up and re-aligns it when the audio clock stood still for a while.
 */
class RepeatSignal {
  private beeps: Beep[] = [];
  /** Audio-clock time (s) that matches 00:00 on the stopwatch. */
  private base = 0;
  private everyMs = 0;
  /** Stopwatch time (ms) up to which signals are queued. */
  private queuedTo = 0;
  private lastClock = Number.NaN;

  /** Call inside a click: starts beeping every `seconds` (0 = off) from `elapsedMs` on. */
  start(elapsedMs: number, seconds: number): void {
    this.stop();
    if (seconds <= 0) return;
    const ctx = audioContext();
    if (!ctx) return;
    unlockAudio(ctx);
    this.everyMs = seconds * 1000;
    this.align(ctx, elapsedMs);
  }

  stop(): void {
    cancelBeeps(this.beeps);
    this.beeps = [];
    this.everyMs = 0;
  }

  /** On every tick of a running stopwatch. */
  sync(elapsedMs: number): void {
    const ctx = sharedContext;
    if (!ctx || this.everyMs <= 0) return;
    if (ctx.state !== "running") {
      wakeAudio(ctx);
      return;
    }
    const now = ctx.currentTime;
    if (now === this.lastClock) return;
    this.lastClock = now;
    if (Math.abs((now - this.base) * 1000 - elapsedMs) > ALARM_TOLERANCE_MS) {
      cancelBeeps(this.beeps);
      this.align(ctx, elapsedMs);
    } else this.fill(ctx, elapsedMs);
  }

  private align(ctx: AudioContext, elapsedMs: number): void {
    this.beeps = [];
    this.lastClock = ctx.currentTime;
    this.base = ctx.currentTime - elapsedMs / 1000;
    this.queuedTo = elapsedMs;
    this.fill(ctx, elapsedMs);
  }

  private fill(ctx: AudioContext, elapsedMs: number): void {
    const to = elapsedMs + SIGNAL_HORIZON_MS;
    const marks = signalMarks(this.queuedTo, to, this.everyMs);
    this.queuedTo = to;
    if (!marks.length) return;
    this.beeps = this.beeps.filter((b) => b.at + 1 > ctx.currentTime);
    try {
      for (const mark of marks)
        this.beeps.push(queueBeep(ctx, this.base + mark / 1000, 1320, 0.25));
    } catch {
      this.stop();
    }
  }
}

// ---- Saved measurement ----
/**
 * The measurement is kept in two places. sessionStorage belongs to this tab: after a reload
 * the stopwatch simply goes on. localStorage outlives the tab: a new tab offers to continue,
 * and does not do it by itself, or yesterday's forgotten stopwatch would open at 23:14:05.
 */
const SW_KEY = "belun_stopwatch";
const TM_KEY = "belun_stopwatch_timer";

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null; // Cookies and site data blocked.
  }
}

function readSaved(kind: "localStorage" | "sessionStorage", key: string): string | null {
  try {
    return storage(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** `value` null removes the record. */
function writeSaved(
  kind: "localStorage" | "sessionStorage",
  key: string,
  value: string | null,
): void {
  try {
    const store = storage(kind);
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, value);
  } catch {
    // Private mode or a full quota: the stopwatch works, it just is not saved.
  }
}

function downloadText(text: string, filename: string): void {
  // The byte-order mark makes Excel read the file as UTF-8.
  const blob = new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
  webkitFullscreenEnabled?: boolean;
};

function fullscreenSupported(): boolean {
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? false;
  return (
    Boolean(enabled) &&
    (typeof el.requestFullscreen === "function" || typeof el.webkitRequestFullscreen === "function")
  );
}

function fullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function toggleFullscreen(stage: FullscreenElement): void {
  const doc = document as FullscreenDocument;
  try {
    if (fullscreenElement()) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
      else doc.webkitExitFullscreen?.();
    } else if (typeof stage.requestFullscreen === "function") {
      void stage.requestFullscreen().catch(() => {});
    } else {
      stage.webkitRequestFullscreen?.();
    }
  } catch {
    // Not allowed here (iframe without allowfullscreen): the clock stays inline.
  }
}

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const baseTitle = document.title;
  const wake = screenWakeLock();
  // The embedded widget keeps nothing: in a third-party iframe storage is partitioned or off.
  const canSave = !document.documentElement.hasAttribute("data-embed");

  // ---- Tabs (ARIA tabs: arrows, Home/End, roving tabindex) ----
  const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-tab]"));
  const panels = Array.from(container.querySelectorAll<HTMLElement>("[data-panel]"));
  let activeTab = "stopwatch";

  function selectTab(name: string, focus = false) {
    activeTab = name;
    for (const tab of tabs) {
      const active = tab.dataset.tab === name;
      tab.classList.toggle("bg-zinc-900", active);
      tab.classList.toggle("dark:bg-zinc-100", active);
      tab.classList.toggle("text-white", active);
      tab.classList.toggle("dark:text-zinc-900", active);
      tab.classList.toggle("text-zinc-600", !active);
      tab.classList.toggle("dark:text-zinc-400", !active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focus) tab.focus();
    }
    for (const panel of panels) panel.classList.toggle("hidden", panel.dataset.panel !== name);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => tab.dataset.tab && selectTab(tab.dataset.tab));
    tab.addEventListener("keydown", (e) => {
      let next = -1;
      if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
      else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;
      if (next < 0) return;
      e.preventDefault();
      const name = tabs[next].dataset.tab;
      if (name) selectTab(name, true);
    });
  });

  // ---- Stopwatch ----
  const swStage = $("[data-sw-stage]");
  const swDisplay = $("[data-sw-display]");
  const swStart = $<HTMLButtonElement>("[data-sw-start]");
  const swLapBtn = $<HTMLButtonElement>("[data-sw-lap]");
  const swReset = $<HTMLButtonElement>("[data-sw-reset]");
  const swFull = $<HTMLButtonElement>("[data-sw-fullscreen]");
  const swLapsBody = $("[data-sw-laps]");
  const swLapsWrap = $("[data-sw-laps-wrap]");
  const labelFastest = swLapsWrap?.dataset.labelFastest ?? "Fastest lap";
  const labelSlowest = swLapsWrap?.dataset.labelSlowest ?? "Slowest lap";
  const swPaceHead = $("[data-sw-pace-head]");
  const swSummary = $("[data-sw-summary]");
  const swCopy = $<HTMLButtonElement>("[data-sw-copy]");
  const swCsv = $<HTMLButtonElement>("[data-sw-csv]");
  const swSignal = $<HTMLSelectElement>("[data-sw-signal]");
  const swSignalOwn = $<HTMLInputElement>("[data-sw-signal-own]");
  const swSignalOwnWrap = $("[data-sw-signal-own-wrap]");
  const swMetres = $<HTMLInputElement>("[data-sw-metres]");
  const swHint = $("[data-sw-hint]");
  const swSaved = $("[data-sw-saved]");
  const swSavedText = $("[data-sw-saved-text]");
  const swSavedContinue = $<HTMLButtonElement>("[data-sw-saved-continue]");
  const swSavedDelete = $<HTMLButtonElement>("[data-sw-saved-delete]");
  const signal = new RepeatSignal();

  let swRunning = false;
  let swElapsed = 0;
  let swStartedAt = 0;
  const swLapTimes: number[] = [];

  const swNow = () => (swRunning ? swElapsed + (Date.now() - swStartedAt) : swElapsed);

  function renderSwDisplay() {
    if (swDisplay) swDisplay.textContent = formatDuration(swNow(), true, SEP).display;
  }

  /** Lap length in metres, 0 when the field is empty or not a positive number. */
  function lapMetres(): number {
    const value = swMetres ? readNum(swMetres) : Number.NaN;
    return Number.isFinite(value) && value > 0 && value <= 1_000_000 ? value : 0;
  }

  /** Seconds between signals from the select or its "own" field, 0 = off. */
  function signalSeconds(): number {
    const own = swSignal?.value === "own";
    return normalizeSignal(Number(own ? swSignalOwn?.value : swSignal?.value) || 0);
  }

  function saveStopwatch() {
    if (!canSave) return;
    const empty = !swRunning && swElapsed === 0;
    const state: SavedStopwatch = {
      startedAt: swRunning ? swStartedAt : null,
      elapsed: swElapsed,
      laps: swLapTimes,
      savedAt: Date.now(),
      signalS: signalSeconds(),
      metres: lapMetres(),
    };
    const text = empty ? null : JSON.stringify(state);
    writeSaved("sessionStorage", SW_KEY, text);
    writeSaved("localStorage", SW_KEY, text);
  }

  function restoreStopwatch(state: SavedStopwatch) {
    hideSaved();
    swElapsed = state.elapsed;
    swStartedAt = state.startedAt ?? 0;
    swRunning = state.startedAt !== null;
    swLapTimes.splice(0, swLapTimes.length, ...state.laps);
    if (swMetres && state.metres > 0) swMetres.value = String(state.metres).replace(".", SEP);
    if (swSignal && swSignalOwn && state.signalS > 0) {
      const value = String(state.signalS);
      const listed = Array.from(swSignal.options).some((o) => o.value === value);
      swSignal.value = listed ? value : "own";
      if (!listed) swSignalOwn.value = value;
      syncSignalField();
    }
    renderSwDisplay();
    renderLaps();
    setSwStartLabel();
    if (swLapBtn) swLapBtn.disabled = !swRunning;
    if (swRunning) startTicking();
    updateTitle();
    syncWakeLock();
  }

  function hideSaved() {
    swSaved?.classList.add("hidden");
    swHint?.classList.remove("hidden");
  }

  function renderLaps() {
    if (!swLapsBody) return;
    const { laps, fastestIndex, slowestIndex } = computeLaps(swLapTimes);
    const metres = lapMetres();
    swPaceHead?.classList.toggle("hidden", metres === 0);
    renderSummary(laps, metres);
    swLapsBody.replaceChildren();
    swLapsWrap?.classList.toggle("hidden", laps.length === 0);
    for (const lap of laps.slice().reverse()) {
      const pos = lap.index - 1;
      const fast = pos === fastestIndex;
      const slow = pos === slowestIndex;
      const tr = document.createElement("tr");
      tr.className = `border-t border-zinc-100 dark:border-zinc-800 ${fast ? HIGHLIGHT_FAST : slow ? HIGHLIGHT_SLOW : ""}`;
      if (fast || slow) {
        tr.title = fast ? labelFastest : labelSlowest;
        tr.setAttribute("aria-label", `${lap.index}: ${tr.title}`);
      }
      const cells: [string, string][] = [
        [String(lap.index), "py-2 px-2 sm:px-4 tabular-nums"],
        [
          formatDuration(lap.duration, true, SEP).display,
          `py-2 px-2 sm:px-4 font-mono tabular-nums ${fast ? MARK_FAST : slow ? MARK_SLOW : ""}`,
        ],
        [
          formatDuration(lap.total, true, SEP).display,
          "py-2 px-2 sm:px-4 font-mono tabular-nums text-zinc-500 dark:text-zinc-400",
        ],
      ];
      if (metres > 0)
        cells.push([
          lapPace(lap.duration, metres)?.display ?? "",
          "py-2 px-2 sm:px-4 font-mono tabular-nums",
        ]);
      for (const [text, cls] of cells) {
        const td = document.createElement("td");
        td.className = cls;
        td.textContent = text;
        tr.appendChild(td);
      }
      swLapsBody.appendChild(tr);
    }
  }

  function renderSummary(laps: ReturnType<typeof computeLaps>["laps"], metres: number) {
    if (!swSummary) return;
    const sum = lapSummary(laps);
    if (!sum) {
      swSummary.textContent = "";
      return;
    }
    const d = swSummary.dataset;
    const time = (ms: number) => formatDuration(ms, true, SEP).display;
    const parts = [
      countOf(sum.count, d.laps),
      `${d.average ?? "average"} ${time(sum.averageMs)}`,
      `${d.spread ?? "spread"} ${time(sum.spreadMs)}`,
    ];
    const pace = lapPace(sum.averageMs, metres);
    if (pace)
      parts.push(
        `${pace.display} ${d.perKm ?? "/km"}`,
        `${formatNumber(pace.kmh, { maxDecimals: 1 })} ${d.kmh ?? "km/h"}`,
      );
    swSummary.textContent = parts.join(" · ");
  }

  function lapTable(delimiter: string): string {
    return lapsToTable(computeLaps(swLapTimes).laps, {
      headers: (swSummary?.dataset.headers ?? "Lap|Split|Total|Split, s|min/km|km/h").split("|"),
      delimiter,
      decimalSeparator: SEP,
      metres: lapMetres(),
    });
  }

  swCopy?.addEventListener("click", () => void copyWithFeedback(swCopy, lapTable("\t")));
  swCsv?.addEventListener("click", () => {
    const now = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
    // Russian Excel splits a CSV on ";" because the comma is the decimal sign there.
    downloadText(
      lapTable(SEP === "," ? ";" : ","),
      `${swCsv.dataset.filename || "laps"}-${stamp}.csv`,
    );
  });

  function setSwStartLabel() {
    if (!swStart) return;
    if (swRunning) swStart.textContent = swStart.dataset.labelPause || "Pause";
    else
      swStart.textContent =
        swElapsed > 0
          ? swStart.dataset.labelResume || "Resume"
          : swStart.dataset.labelStart || "Start";
  }

  function toggleStopwatch() {
    if (swRunning) {
      swElapsed = swNow();
      swRunning = false;
      signal.stop();
      // Show exactly what was measured, not the last 33 ms frame.
      renderSwDisplay();
    } else {
      swStartedAt = Date.now();
      swRunning = true;
      signal.start(swElapsed, signalSeconds());
      startTicking();
      hideSaved();
    }
    setSwStartLabel();
    if (swLapBtn) swLapBtn.disabled = !swRunning;
    updateTitle();
    syncWakeLock();
    saveStopwatch();
  }

  function lap() {
    if (!swRunning) return;
    swLapTimes.push(swNow());
    renderLaps();
    saveStopwatch();
  }

  function resetStopwatch() {
    // Reset on an untouched 00:00 must not throw away an offered measurement.
    const touched = swRunning || swElapsed > 0;
    swRunning = false;
    swElapsed = 0;
    swLapTimes.length = 0;
    signal.stop();
    renderSwDisplay();
    renderLaps();
    setSwStartLabel();
    if (swLapBtn) swLapBtn.disabled = true;
    updateTitle();
    syncWakeLock();
    if (!touched) return;
    hideSaved();
    saveStopwatch();
  }

  function syncSignalField() {
    swSignalOwnWrap?.classList.toggle("hidden", swSignal?.value !== "own");
  }
  const onSignalChange = () => {
    syncSignalField();
    if (swRunning) {
      signal.start(swNow(), signalSeconds());
      saveStopwatch();
    }
  };
  swSignal?.addEventListener("change", onSignalChange);
  swSignalOwn?.addEventListener("input", onSignalChange);
  // Leaving the field: an interval that cannot beep becomes the nearest one that can.
  swSignalOwn?.addEventListener("change", () => {
    const typed = swSignalOwn.value === "" ? Number.NaN : Number(swSignalOwn.value);
    const value = clampSignal(typed) || Number(swSignalOwn.defaultValue);
    if (swSignalOwn.value === String(value)) return;
    swSignalOwn.value = String(value);
    onSignalChange();
  });
  swMetres?.addEventListener("input", () => {
    renderLaps();
    if (swRunning || swElapsed > 0) saveStopwatch();
  });

  swStart?.addEventListener("click", toggleStopwatch);
  swLapBtn?.addEventListener("click", lap);
  swReset?.addEventListener("click", resetStopwatch);
  swFull?.addEventListener("click", () => swStage && toggleFullscreen(swStage));

  // ---- Timer ----
  const tmStage = $("[data-tm-stage]");
  const tmDisplay = $("[data-tm-display]");
  const tmHours = $<HTMLInputElement>("[data-tm-hours]");
  const tmMinutes = $<HTMLInputElement>("[data-tm-minutes]");
  const tmSeconds = $<HTMLInputElement>("[data-tm-seconds]");
  const tmStart = $<HTMLButtonElement>("[data-tm-start]");
  const tmReset = $<HTMLButtonElement>("[data-tm-reset]");
  const tmFull = $<HTMLButtonElement>("[data-tm-fullscreen]");
  const tmStatus = $("[data-tm-status]");
  const tmNote = $("[data-tm-note]");
  const presets = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-tm-preset]"));
  const alarm = new Alarm();

  let tmRunning = false;
  /** True only while a started countdown is paused: the main button then reads Resume. */
  let tmPaused = false;
  let tmRemaining = 0;
  let tmEndsAt = 0;
  let tmFinished = false;
  /** What the running or paused countdown was started with, ms. */
  let tmDuration = 0;
  const doneText = tmStatus?.dataset.doneText || "Time's up!";

  const readFields = () =>
    countdownFromFields(
      Number(tmHours?.value || 0),
      Number(tmMinutes?.value || 0),
      Number(tmSeconds?.value || 0),
    );
  const inputDuration = () => readFields().seconds * 1000;

  /** Writes the time that counts back into the fields, so they never show another one. */
  function commitFields() {
    const { seconds, capped } = readFields();
    setTmFields(seconds);
    if (capped) showNote();
  }

  /**
   * Below the clock, not above the buttons: it appears when a field loses focus, and Start
   * must not move away from under the press that took the focus.
   */
  function showNote(show = true) {
    tmNote?.classList.toggle("hidden", !show);
  }

  function showStatus(text: string | undefined) {
    if (!tmStatus || !text) return;
    tmStatus.textContent = text;
    tmStatus.classList.remove("hidden");
  }

  const tmNow = () => (tmRunning ? Math.max(0, tmEndsAt - Date.now()) : tmRemaining);

  function renderTmDisplay() {
    const text = formatCountdown(tmNow()).display;
    if (tmDisplay) tmDisplay.textContent = text;
    updateTitle();
  }

  /** The running clock in the tab's title: the timer first, then the stopwatch. */
  function updateTitle() {
    let prefix = "";
    if (tmRunning) prefix = formatCountdown(tmNow()).display;
    else if (tmFinished) prefix = doneText;
    else if (swRunning) prefix = formatDuration(swNow(), false).display;
    const title = prefix ? `${prefix} · ${baseTitle}` : baseTitle;
    if (document.title !== title) document.title = title;
  }

  function saveTimer() {
    if (!canSave) return;
    const active = tmRunning || (tmPaused && tmRemaining > 0);
    writeSaved(
      "sessionStorage",
      TM_KEY,
      active
        ? JSON.stringify({
            endsAt: tmRunning ? tmEndsAt : null,
            remaining: tmRunning ? 0 : tmRemaining,
            durationS: tmDuration / 1000,
          })
        : null,
    );
  }

  function setTmFields(seconds: number) {
    const { h, m, s } = splitSeconds(seconds);
    if (tmHours) tmHours.value = String(h);
    if (tmMinutes) tmMinutes.value = String(m);
    if (tmSeconds) tmSeconds.value = String(s);
  }

  function setTmStartLabel() {
    if (!tmStart) return;
    if (tmRunning) tmStart.textContent = tmStart.dataset.labelPause || "Pause";
    else
      tmStart.textContent = tmPaused
        ? tmStart.dataset.labelResume || "Resume"
        : tmStart.dataset.labelStart || "Start";
  }

  function clearFinished() {
    tmFinished = false;
    tmStatus?.classList.add("hidden");
    tmDisplay?.classList.remove("text-rose-600", "dark:text-rose-400", "animate-pulse");
    updateTitle();
  }

  /** Back to the duration in the fields, stopped, with no alarm queued. */
  function stopTimer() {
    tmRunning = false;
    tmPaused = false;
    alarm.cancel();
    clearFinished();
    showNote(false);
    syncWakeLock();
    saveTimer();
  }

  function finishTimer() {
    tmRunning = false;
    tmPaused = false;
    tmRemaining = 0;
    tmFinished = true;
    alarm.finish();
    renderTmDisplay();
    setTmStartLabel();
    showStatus(doneText);
    tmDisplay?.classList.add("text-rose-600", "dark:text-rose-400", "animate-pulse");
    updateTitle();
    syncWakeLock();
    saveTimer();
  }

  function toggleTimer() {
    if (tmRunning) {
      tmRemaining = tmNow();
      // Pressed in the last frame: it ran out, and there is nothing left to resume.
      if (tmRemaining === 0) {
        finishTimer();
        return;
      }
      tmRunning = false;
      tmPaused = true;
      alarm.pause();
      tmStatus?.classList.add("hidden");
      renderTmDisplay();
    } else {
      clearFinished();
      if (!tmPaused) {
        commitFields();
        tmRemaining = inputDuration();
        tmDuration = tmRemaining;
      }
      if (tmRemaining <= 0) {
        showStatus(tmStatus?.dataset.zeroText);
        return;
      }
      // Inside the click: unlock audio and queue the beeps for the end time.
      alarm.arm(tmRemaining);
      tmEndsAt = Date.now() + tmRemaining;
      tmRunning = true;
      tmPaused = false;
      startTicking();
    }
    setTmStartLabel();
    updateTitle();
    syncWakeLock();
    saveTimer();
  }

  function resetTimer() {
    stopTimer();
    tmRemaining = inputDuration();
    renderTmDisplay();
    setTmStartLabel();
  }

  tmStart?.addEventListener("click", toggleTimer);
  tmReset?.addEventListener("click", resetTimer);

  const tmFields = [tmHours, tmMinutes, tmSeconds];
  for (const input of tmFields) {
    input?.addEventListener("input", () => {
      showNote(false);
      if (tmRunning) return;
      stopTimer();
      tmRemaining = inputDuration();
      renderTmDisplay();
      setTmStartLabel();
    });
    // Not between the three fields: minutes must not change under the visitor who has just
    // typed 1.5 hours and goes on to the next field.
    input?.addEventListener("focusout", (e) => {
      if (!tmFields.includes(e.relatedTarget as HTMLInputElement | null)) commitFields();
    });
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") commitFields();
    });
  }

  for (const btn of presets) {
    btn.addEventListener("click", () => {
      const secs = Number(btn.dataset.tmPreset || 0);
      setTimer(secs);
    });
  }

  /** Fills the fields with a new duration; a countdown that was going is dropped. */
  function setTimer(secs: number) {
    stopTimer();
    setTmFields(secs);
    tmRemaining = secs * 1000;
    renderTmDisplay();
    setTmStartLabel();
  }

  // ---- Links to a countdown: #timer, #timer=300, #timer=5m ----
  /** Opens the Timer tab from the hash; a countdown that is running is left alone. */
  function applyHash(hash: string): boolean {
    const link = parseTimerHash(hash);
    if (!link) return false;
    selectTab("timer");
    if (tmRunning) return true;
    if (link.seconds !== null) setTimer(link.seconds);
    if (link.problem === "max") showNote();
    else if (link.problem) showStatus(tmStatus?.dataset.linkText);
    return true;
  }
  window.addEventListener("hashchange", () => applyHash(location.hash));
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#timer"]');
    const hash = a?.getAttribute("href");
    if (!hash || !applyHash(hash)) return;
    e.preventDefault();
    try {
      history.replaceState(history.state, "", hash);
    } catch {
      // A sandboxed frame: the tab is open anyway.
    }
    (tmStage ?? container).scrollIntoView({ block: "center" });
    tmStart?.focus({ preventScroll: true });
  });

  tmFull?.addEventListener("click", () => tmStage && toggleFullscreen(tmStage));

  // ---- Screen stays on while anything runs ----
  function syncWakeLock() {
    if (swRunning || tmRunning) wake.request();
    else wake.release();
  }

  // ---- Shared ticking loop ----
  let ticking: number | null = null;
  function tick() {
    if (swRunning) {
      renderSwDisplay();
      signal.sync(swNow());
      updateTitle();
    }
    if (tmRunning) {
      if (Date.now() >= tmEndsAt) finishTimer();
      else {
        renderTmDisplay();
        alarm.sync(tmEndsAt - Date.now());
      }
    }
    if (!swRunning && !tmRunning && ticking !== null) {
      clearInterval(ticking);
      ticking = null;
    }
  }
  function startTicking() {
    if (ticking !== null) return;
    ticking = window.setInterval(tick, TICK_MS);
  }
  // A throttled background tab may not tick for a minute: catch up the moment it is back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });

  // ---- Keyboard shortcuts: Space start/pause, L lap, R reset, F full screen ----
  /**
   * The button last focused by a mouse/touch press. Space on it would natively click
   * it again (Lap after a Lap click), so Space runs the shortcut there instead; a
   * button reached with Tab keeps its native Space.
   */
  let pointerFocused: Element | null = null;
  document.addEventListener(
    "pointerdown",
    (e) => {
      pointerFocused = (e.target as Element | null)?.closest?.("button, a, summary") ?? null;
    },
    true,
  );
  document.addEventListener("focusin", (e) => {
    if (e.target !== pointerFocused) pointerFocused = null;
  });
  let spaceUpTarget: Element | null = null;
  document.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || !spaceUpTarget) return;
    if (e.target === spaceUpTarget) e.preventDefault();
    spaceUpTarget = null;
  });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target as HTMLElement | null;
    // Typing in a field (the timer's time inputs) is never a shortcut.
    if (t?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"))
      return;
    const control = t?.closest("button, a, summary") ?? null;
    if (e.code === "Space" && control && control !== pointerFocused) return;
    // Some browsers click a button on the Space keyup: that one belongs to the shortcut too.
    spaceUpTarget = e.code === "Space" ? control : null;
    const sw = activeTab === "stopwatch";
    // e.code, not e.key: the same physical keys work on a Russian layout.
    if (e.code === "Space") {
      e.preventDefault();
      if (sw) toggleStopwatch();
      else toggleTimer();
    } else if (e.code === "KeyL") {
      if (sw) lap();
    } else if (e.code === "KeyR") {
      if (sw) resetStopwatch();
      else resetTimer();
    } else if (e.code === "KeyF") {
      const stage = sw ? swStage : tmStage;
      if (stage && fullscreenSupported()) toggleFullscreen(stage);
    }
  });

  // ---- Full screen: bigger digits, the button becomes "Exit full screen" ----
  if (!fullscreenSupported()) {
    // iPhone Safari has no element full screen: do not offer a button that cannot work.
    for (const b of [swFull, tmFull]) if (b) b.hidden = true;
  }
  const BIG = ["sm:text-8xl", "md:text-9xl"];
  const onFullscreenChange = () => {
    const fs = fullscreenElement();
    for (const el of [swDisplay, tmDisplay]) {
      if (!el) continue;
      const inThisStage = fs && (fs === swStage || fs === tmStage) && fs.contains(el);
      for (const c of BIG) el.classList.toggle(c, Boolean(inThisStage));
    }
    for (const b of [swFull, tmFull]) {
      if (!b) continue;
      const exit = Boolean(fs?.contains(b));
      b.textContent = exit
        ? b.dataset.labelExit || "Exit full screen"
        : b.dataset.labelEnter || "Full screen";
    }
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  // Init
  selectTab("stopwatch");
  renderSwDisplay();
  setSwStartLabel();
  if (swLapBtn) swLapBtn.disabled = true;
  tmRemaining = inputDuration();
  renderTmDisplay();
  setTmStartLabel();

  // ---- Bring back what was going on before a reload or in a closed tab ----
  function restoreTimer(): boolean {
    const saved = parseSavedTimer(readSaved("sessionStorage", TM_KEY), Date.now());
    if (!saved) return false;
    setTmFields(saved.durationS);
    tmDuration = saved.durationS * 1000;
    if (saved.endsAt === null) {
      tmRemaining = saved.remaining;
      tmPaused = true;
      renderTmDisplay();
    } else if (saved.endsAt <= Date.now()) {
      finishTimer();
    } else {
      tmEndsAt = saved.endsAt;
      tmRunning = true;
      startTicking();
      renderTmDisplay();
      syncWakeLock();
      armAfterReload();
    }
    setTmStartLabel();
    return true;
  }

  /**
   * A reloaded page may not play sound before the visitor touches it, so the alarm is queued
   * on the first click or key, and until then the status line says so.
   */
  function armAfterReload() {
    showStatus(tmStatus?.dataset.soundText);
    const arm = () => {
      document.removeEventListener("pointerup", arm, true);
      document.removeEventListener("keydown", arm, true);
      if (!tmRunning) return;
      tmStatus?.classList.add("hidden");
      alarm.arm(tmNow());
    };
    document.addEventListener("pointerup", arm, true);
    document.addEventListener("keydown", arm, true);
  }

  if (canSave) {
    const timerBack = restoreTimer();
    const now = Date.now();
    const own = parseSavedStopwatch(readSaved("sessionStorage", SW_KEY), now);
    if (own) {
      restoreStopwatch(own);
      armSignalAfterReload();
    } else {
      const left = parseSavedStopwatch(readSaved("localStorage", SW_KEY), now);
      if (left) offerSaved(left);
    }
    if (timerBack && !swRunning) selectTab("timer");
  }
  applyHash(location.hash);

  /** The repeating signal, too, needs one touch after a reload. */
  function armSignalAfterReload() {
    if (!swRunning || signalSeconds() === 0) return;
    const arm = () => {
      document.removeEventListener("pointerup", arm, true);
      document.removeEventListener("keydown", arm, true);
      if (swRunning) signal.start(swNow(), signalSeconds());
    };
    document.addEventListener("pointerup", arm, true);
    document.addEventListener("keydown", arm, true);
  }

  function offerSaved(state: SavedStopwatch) {
    if (!swSaved || !swSavedText) return;
    const total = state.elapsed + (state.startedAt === null ? 0 : Date.now() - state.startedAt);
    const d = swSavedText.dataset;
    const time = formatDuration(total, false).display;
    const laps = state.laps.length ? `, ${countOf(state.laps.length, d.laps)}` : "";
    const text = state.startedAt === null ? d.paused : d.running;
    swSavedText.textContent = (text ?? "{time}").replace("{time}", `${time}${laps}`);
    swSaved.classList.remove("hidden");
    swHint?.classList.add("hidden");
    swSavedContinue?.addEventListener("click", () => {
      restoreStopwatch(state);
      if (swRunning) signal.start(swNow(), signalSeconds());
      saveStopwatch();
      swStart?.focus();
    });
    swSavedDelete?.addEventListener("click", () => {
      hideSaved();
      writeSaved("localStorage", SW_KEY, null);
      swStart?.focus();
    });
  }
}
