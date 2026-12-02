import {
  DEFAULT_SETTINGS,
  POMODORO_SOUNDS,
  type PomodoroConfig,
  type PomodoroPhase,
  type PomodoroRun,
  type PomodoroSettings,
  extendRun,
  formatClock,
  isUntouched,
  newRun,
  normalizeConfig,
  parsePomodoroHash,
  parseRun,
  parseSettings,
  pauseRun,
  planSessions,
  planSummary,
  pomodoroHash,
  retimeRun,
  runRemainingMs,
  sessionLabels,
  setProgress,
  settleRun,
  skipRun,
  startRun,
} from "@belun/tool-engines/utility/pomodoro-timer";
import { screenWakeLock } from "../../lib/media";
import { pageLang } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { clockTime, fill } from "../../lib/pomodoro-format";
import type { PomodoroScriptStrings } from "../../lib/pomodoro-strings";
import { miniWindow } from "./mini";
import { momentOf } from "./moment";
import { mountPlanner } from "./planner";
import { PomodoroAudio } from "./sound";
import { mountStats } from "./stats";
import { KEYS, readStore, writeStore } from "./store";
import { listSessionsLeft, mountTasks } from "./tasks";

const TICK_MS = 200;
/** Minutes the "+5 min" button adds. */
const MORE_MINUTES = 5;

const PHASE_RING_CLASSES: Record<PomodoroPhase, string[]> = {
  work: ["border-zinc-900", "dark:border-zinc-100"],
  shortBreak: ["border-emerald-500", "dark:border-emerald-400"],
  longBreak: ["border-sky-500", "dark:border-sky-400"],
};
const ALERT_CLASSES = ["text-rose-600", "dark:text-rose-400"];

type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
  webkitFullscreenEnabled?: boolean;
};

function fullscreenSupported(): boolean {
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  return (
    Boolean(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled) &&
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
  const s = JSON.parse(container.dataset.strings ?? "{}") as PomodoroScriptStrings;
  const lang = pageLang();
  const baseTitle = document.title;
  const embedded = document.documentElement.hasAttribute("data-embed");

  const display = $("[data-display]");
  const phaseLabel = $("[data-phase-label]");
  const ring = $("[data-ring]");
  const dots = $("[data-dots]");
  const status = $("[data-status]");
  const taskNow = $("[data-task-now]");
  const setLine = $("[data-set-line]");
  const finishLine = $("[data-finish-line]");
  const startBtn = $<HTMLButtonElement>("[data-btn-start]");
  const skipBtn = $<HTMLButtonElement>("[data-btn-skip]");
  const resetBtn = $<HTMLButtonElement>("[data-btn-reset]");
  const moreBtn = $<HTMLButtonElement>("[data-btn-more]");
  const fullBtn = $<HTMLButtonElement>("[data-btn-full]");
  const miniBtn = $<HTMLButtonElement>("[data-btn-mini]");
  const interruptedBtn = $<HTMLButtonElement>("[data-btn-interrupted]");
  const presets = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-preset]"));
  const lengthInputs: Record<keyof PomodoroConfig, HTMLInputElement | null> = {
    workMinutes: $<HTMLInputElement>("[data-work-minutes]"),
    shortBreakMinutes: $<HTMLInputElement>("[data-short-break-minutes]"),
    longBreakMinutes: $<HTMLInputElement>("[data-long-break-minutes]"),
    sessionsUntilLongBreak: $<HTMLInputElement>("[data-sessions-until-long-break]"),
  };
  const soundSelect = $<HTMLSelectElement>("[data-sound]");
  const volumeInput = $<HTMLInputElement>("[data-volume]");
  const soundTest = $<HTMLButtonElement>("[data-sound-test]");
  const tickingBox = $<HTMLInputElement>("[data-ticking]");
  const autoBreaksBox = $<HTMLInputElement>("[data-auto-breaks]");
  const autoWorkBox = $<HTMLInputElement>("[data-auto-work]");
  const notifyWrap = $("[data-notify-wrap]");
  const notifyBox = $<HTMLInputElement>("[data-notify]");
  const notifyNote = $("[data-notify-note]");

  const audio = new PomodoroAudio();
  const wake = screenWakeLock();

  let settings: PomodoroSettings = parseSettings(readStore(KEYS.settings));
  let run: PomodoroRun = newRun(settings.config);
  /** Interruptions noted during the current work session. */
  let interruptions = 0;
  /** Volume to come back to when M un-mutes. */
  let volumeBeforeMute = settings.volume || DEFAULT_SETTINGS.volume;

  const tasks = mountTasks(container, s, () => renderLines());
  const stats = mountStats(container, s);

  // ---------------------------------------------------------------- drawing

  /** Text is written only when it changes: screen readers and the layout stay quiet. */
  function setText(el: HTMLElement | null, text: string) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  const clockNow = () => formatClock(runRemainingMs(run, Date.now()) / 1000);

  function startLabel() {
    if (run.running) return s.pause;
    return isUntouched(run) ? s.start : s.resume;
  }

  const miniView = () => ({
    label: s.phase[run.phase],
    time: clockNow(),
    button: startLabel(),
    running: run.running,
  });
  const mini = miniWindow(
    baseTitle,
    () => toggle(),
    () => tick(),
    miniView,
  );

  function renderClock() {
    const time = clockNow();
    setText(display, time);
    const title = run.running ? `${time} ${s.phase[run.phase]} · ${baseTitle}` : baseTitle;
    if (document.title !== title) document.title = title;
    mini.update(miniView());
  }

  function renderPhase() {
    setText(phaseLabel, s.phase[run.phase]);
    if (ring) {
      for (const classes of Object.values(PHASE_RING_CLASSES)) ring.classList.remove(...classes);
      ring.classList.add(...PHASE_RING_CLASSES[run.phase]);
    }
    const total = settings.config.sessionsUntilLongBreak;
    const done = setProgress(run, settings.config);
    if (dots) {
      dots.replaceChildren(
        ...Array.from({ length: total }, (_, i) => {
          const dot = document.createElement("span");
          dot.className = `size-3 rounded-full border border-zinc-500 dark:border-zinc-400 ${
            i < done ? "bg-zinc-700 dark:bg-zinc-200" : ""
          }`;
          return dot;
        }),
      );
      dots.setAttribute("aria-label", fill(s.setDone, { done, total }));
    }
    setText(setLine, fill(s.setDone, { done, total }));
    setText(startBtn, startLabel());
    const current = pomodoroHash(settings.config);
    for (const b of presets) b.setAttribute("aria-pressed", String(b.dataset.preset === current));
    setText(interruptedBtn, fill(s.interruptions, { n: interruptions }));
    renderClock();
    renderLines();
  }

  /** Where the timetable stands: a fresh start needs no explanation. */
  function planFrom() {
    const remainingMs = runRemainingMs(run, Date.now());
    if (run.phase === "work" && isUntouched(run) && run.completed === 0) return undefined;
    return { phase: run.phase, completed: run.completed, remainingMs };
  }

  /** The finish time, the next long break and the task in work. */
  function renderLines() {
    const now = Date.now();
    const task = embedded ? null : tasks.active();
    if (taskNow) {
      setText(taskNow, task ? `${s.working}: ${task.title}` : "");
      taskNow.classList.toggle("hidden", !task);
    }
    const parts: string[] = [];
    const { config } = settings;
    if (run.phase === "longBreak") {
      if (run.running) parts.push(fill(s.longBreakEnds, { time: clockTime(run.endsAt, lang) }));
    } else {
      const every = config.sessionsUntilLongBreak;
      const toLong = every - (run.completed % every);
      const { endMs } = planSummary(
        planSessions({ startMs: now, config, from: planFrom(), sessions: toLong }),
        now,
      );
      parts.push(fill(s.longBreakAt, { time: momentOf(endMs, now, lang, s) }));
    }
    const left = embedded ? 0 : listSessionsLeft(tasks.list());
    if (left > 0) {
      const { endMs } = planSummary(
        planSessions({ startMs: now, config, from: planFrom(), sessions: left }),
        now,
      );
      parts.push(
        fill(s.listDone, {
          left: countOf(left, s.sessionsLeft),
          time: momentOf(endMs, now, lang, s),
        }),
      );
    }
    setText(finishLine, parts.join(". "));
  }

  function setStatus(text: string) {
    setText(status, text);
  }

  function clearAlert() {
    display?.classList.remove(...ALERT_CLASSES);
  }

  // ---------------------------------------------------------------- the run

  function saveRun() {
    const fresh = run.phase === "work" && isUntouched(run) && run.completed === 0;
    writeStore(KEYS.run, fresh ? null : JSON.stringify(run), "sessionStorage");
  }

  /** Everything that follows from a new state of the run. */
  function apply(next: PomodoroRun) {
    run = next;
    if (run.running) {
      wake.request();
      audio.arm(runRemainingMs(run, Date.now()), run.phase !== "work");
      startTicking();
    } else {
      wake.release();
      audio.cancelAlarm();
    }
    audio.stopTicks();
    saveRun();
    renderPhase();
  }

  function toggle() {
    // The run may be over while a throttled tab has not noticed it yet.
    if (run.running && run.endsAt <= Date.now()) {
      finish();
      return;
    }
    audio.unlock();
    setStatus("");
    clearAlert();
    apply(run.running ? pauseRun(run, Date.now()) : startRun(run, Date.now()));
  }

  function finish() {
    const settled = settleRun(run, Date.now(), settings.config, settings.auto);
    const last = settled.finished.at(-1);
    if (!last) return;
    for (const f of settled.finished) {
      if (f.phase !== "work") continue;
      stats.session(f.endedAt, f.durationMs);
      tasks.credit();
      interruptions = 0;
    }
    const wasWork = last.phase === "work";
    audio.finish(!wasWork);
    try {
      navigator.vibrate?.([250, 120, 250]);
    } catch {
      // Not allowed before the first tap.
    }
    notify(wasWork);
    apply(settled.run);
    display?.classList.add(...ALERT_CLASSES);
    setTimeout(clearAlert, 4000);
    if (settled.missed)
      setStatus(
        fill(wasWork ? s.missedWork : s.missedBreak, { time: clockTime(last.endedAt, lang) }),
      );
    else setStatus(wasWork ? s.doneWork : s.doneBreak);
  }

  function skip() {
    const cut = run.phase === "work" && !isUntouched(run);
    clearAlert();
    interruptions = 0;
    if (run.running) audio.unlock();
    apply(skipRun(run, Date.now(), settings.config));
    setStatus(cut ? s.skippedWork : "");
  }

  function reset() {
    clearAlert();
    interruptions = 0;
    apply(newRun(settings.config));
    setStatus("");
  }

  function more() {
    const next = extendRun(run, MORE_MINUTES);
    if (next === run) return;
    if (run.running) audio.unlock();
    apply(next);
  }

  function interrupted() {
    if (embedded) return;
    interruptions++;
    stats.interruption();
    renderPhase();
  }

  startBtn?.addEventListener("click", toggle);
  skipBtn?.addEventListener("click", skip);
  resetBtn?.addEventListener("click", reset);
  moreBtn?.addEventListener("click", more);
  interruptedBtn?.addEventListener("click", interrupted);

  // ---------------------------------------------------------------- ticking loop

  let ticking: number | null = null;
  function tick() {
    if (!run.running) {
      if (ticking !== null) clearInterval(ticking);
      ticking = null;
      return;
    }
    const left = run.endsAt - Date.now();
    if (left <= 0) {
      finish();
      return;
    }
    renderClock();
    audio.sync(left, run.phase !== "work");
    if (settings.ticking && run.phase === "work") audio.tickFor(left);
  }
  function startTicking() {
    ticking ??= window.setInterval(tick, TICK_MS);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    // A throttled tab may be a minute behind.
    tick();
    stats.render();
    renderLines();
  });
  // Finish times of a timer that is not running move with the clock; a new day starts a new count.
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    renderLines();
    stats.render();
  }, 15_000);

  // ---------------------------------------------------------------- settings

  function saveSettings() {
    writeStore(KEYS.settings, JSON.stringify(settings));
  }

  function showLengths() {
    for (const [key, input] of Object.entries(lengthInputs))
      if (input) input.value = String(settings.config[key as keyof PomodoroConfig]);
  }

  function setConfig(config: PomodoroConfig) {
    const before = settings.config;
    const after = normalizeConfig(config);
    settings = { ...settings, config: after };
    showLengths();
    saveSettings();
    const next = retimeRun(run, before, after);
    if (next !== run) {
      run = next;
      saveRun();
    }
    renderPhase();
  }

  for (const [key, input] of Object.entries(lengthInputs)) {
    input?.addEventListener("change", () => {
      const value = Number(input.value);
      // An emptied field goes back to what it was.
      if (input.value.trim() === "" || !Number.isFinite(value)) showLengths();
      else setConfig({ ...settings.config, [key]: value });
    });
  }

  for (const b of presets)
    b.addEventListener("click", () => {
      const config = parsePomodoroHash(b.dataset.preset ?? "");
      if (config) setConfig(config);
    });

  function showSettings() {
    showLengths();
    if (soundSelect) soundSelect.value = settings.sound;
    if (volumeInput) volumeInput.value = String(settings.volume);
    if (tickingBox) tickingBox.checked = settings.ticking;
    if (autoBreaksBox) autoBreaksBox.checked = settings.auto.breaks;
    if (autoWorkBox) autoWorkBox.checked = settings.auto.work;
    if (notifyBox) notifyBox.checked = settings.notify && notifyPermission() === "granted";
    audio.configure(settings.sound, settings.volume);
  }

  function setVolume(volume: number) {
    if (volume > 0) volumeBeforeMute = volume;
    settings = { ...settings, volume };
    if (volumeInput) volumeInput.value = String(volume);
    audio.configure(settings.sound, volume);
    saveSettings();
  }

  volumeInput?.addEventListener("input", () => setVolume(Number(volumeInput.value)));
  soundSelect?.addEventListener("change", () => {
    const sound = POMODORO_SOUNDS.find((x) => x === soundSelect.value) ?? "beep";
    settings = { ...settings, sound };
    audio.configure(sound, settings.volume);
    saveSettings();
    if (run.running) audio.arm(runRemainingMs(run, Date.now()), run.phase !== "work");
  });
  soundTest?.addEventListener("click", () => audio.play());
  tickingBox?.addEventListener("change", () => {
    settings = { ...settings, ticking: tickingBox.checked };
    saveSettings();
    if (settings.ticking) audio.unlock();
    else audio.stopTicks();
  });
  const onAuto = () => {
    settings = {
      ...settings,
      auto: { breaks: Boolean(autoBreaksBox?.checked), work: Boolean(autoWorkBox?.checked) },
    };
    saveSettings();
  };
  autoBreaksBox?.addEventListener("change", onAuto);
  autoWorkBox?.addEventListener("change", onAuto);

  // ---------------------------------------------------------------- notifications

  function notifyPermission(): NotificationPermission | "none" {
    try {
      return typeof Notification === "undefined" ? "none" : Notification.permission;
    } catch {
      return "none";
    }
  }

  function notify(wasWork: boolean) {
    if (!settings.notify || notifyPermission() !== "granted") return;
    if (document.visibilityState === "visible" && document.hasFocus()) return;
    try {
      const n = new Notification(wasWork ? s.notifyWork : s.notifyBreak, {
        body: wasWork ? s.doneWork : s.doneBreak,
        tag: "belun-pomodoro",
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {
      // Chrome on Android only allows notifications from a service worker.
    }
  }

  if (!embedded && notifyPermission() !== "none") notifyWrap?.classList.remove("hidden");
  notifyBox?.addEventListener("change", async () => {
    let on = notifyBox.checked;
    if (on && notifyPermission() !== "granted") {
      try {
        on = (await Notification.requestPermission()) === "granted";
      } catch {
        on = false;
      }
      notifyBox.checked = on;
      setText(notifyNote, on ? "" : s.notifyBlocked);
    }
    settings = { ...settings, notify: on };
    saveSettings();
  });

  // ---------------------------------------------------------------- mini window, full screen

  if (miniBtn && mini.supported && !embedded) {
    miniBtn.hidden = false;
    miniBtn.addEventListener("click", () => void mini.open());
  }
  // iPhone Safari has no element full screen: do not offer a button that cannot work.
  if (fullBtn && !fullscreenSupported()) fullBtn.hidden = true;
  fullBtn?.addEventListener("click", () => ring && toggleFullscreen(ring));
  const onFullscreenChange = () => {
    const on = fullscreenElement() === ring;
    for (const c of ["sm:text-8xl", "md:text-9xl"]) display?.classList.toggle(c, on);
    setText(fullBtn, on ? s.exitFull : s.full);
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  // ---------------------------------------------------------------- keyboard

  /**
   * The button last focused by a mouse or touch press. Space on it would natively click it
   * again (Skip after a Skip click), so Space runs the shortcut there instead; a button
   * reached with Tab keeps its native Space.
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
    if (t?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"))
      return;
    if (t?.closest("dialog, [popover]")) return;
    const control = t?.closest("button, a, summary") ?? null;
    if (e.code === "Space" && control && control !== pointerFocused) return;
    spaceUpTarget = e.code === "Space" ? control : null;
    // e.code, not e.key: the same physical keys work on a Russian layout.
    if (e.code === "Space") {
      e.preventDefault();
      toggle();
    } else if (e.code === "KeyS") skip();
    else if (e.code === "KeyR") reset();
    else if (e.code === "KeyI") interrupted();
    else if (e.code === "KeyF") {
      if (ring && fullscreenSupported()) toggleFullscreen(ring);
    } else if (e.code === "KeyM") {
      setVolume(settings.volume > 0 ? 0 : volumeBeforeMute);
      setStatus(settings.volume > 0 ? s.unmuted : s.muted);
    }
  });

  // ---------------------------------------------------------------- links "#50-10"

  function applyHash(hash: string): boolean {
    const config = parsePomodoroHash(hash);
    if (!config) return false;
    setConfig(config);
    return true;
  }
  window.addEventListener("hashchange", () => applyHash(location.hash));
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
    const hash = a?.getAttribute("href");
    if (!hash || !applyHash(hash)) return;
    e.preventDefault();
    try {
      history.replaceState(history.state, "", hash);
    } catch {
      // A sandboxed frame: the lengths are set anyway.
    }
    (ring ?? container).scrollIntoView({ block: "center" });
    startBtn?.focus({ preventScroll: true });
  });

  // ---------------------------------------------------------------- other tabs

  window.addEventListener("storage", (e) => {
    if (e.key === KEYS.tasks || e.key === KEYS.chosen) tasks.reload();
    else if (e.key === KEYS.log) stats.reload();
  });

  mountPlanner(container, s, () => ({
    config: settings.config,
    from: planFrom(),
    labels: sessionLabels(tasks.list(), tasks.chosen()),
  }));

  // ---------------------------------------------------------------- start

  showSettings();
  const saved = parseRun(readStore(KEYS.run, "sessionStorage"), Date.now());
  if (saved) {
    run = saved;
    if (run.running && run.endsAt <= Date.now()) finish();
    else if (run.running) {
      apply(run);
      armAfterReload();
    }
  }
  applyHash(location.hash);
  renderPhase();

  /** A reloaded page may not play sound before it is touched: queue the alarm on the first tap. */
  function armAfterReload() {
    setStatus(s.soundAfterReload);
    const arm = () => {
      document.removeEventListener("pointerup", arm, true);
      document.removeEventListener("keydown", arm, true);
      audio.unlock();
      if (!run.running) return;
      if (status?.textContent === s.soundAfterReload) setStatus("");
      audio.arm(runRemainingMs(run, Date.now()), run.phase !== "work");
    };
    document.addEventListener("pointerup", arm, true);
    document.addEventListener("keydown", arm, true);
  }
}
