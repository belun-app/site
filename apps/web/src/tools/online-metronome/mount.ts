import {
  type AccentLevel,
  MAX_BPM,
  MIN_BPM,
  type MetronomeSettings,
  type ScheduledClick,
  buildClicks,
  clampBpm,
  clickIntervalSeconds,
  describeTempo,
  nextAccent,
  normalizeSettings,
  noteDurations,
  parseTimeSignature,
  tapTempo,
} from "@belun/tool-engines/media/online-metronome";
import { bindArrowStep, formatInt, formatNumber, readNum } from "../../lib/num";

const DEFAULT_LABELS = {
  unsupported: "This browser has no Web Audio support, so the metronome cannot make sound.",
  idle: "Press Start, or hit the space bar.",
  playing: "Running. Space stops it, the arrow keys nudge the tempo.",
  stopped: "Stopped.",
  start: "Start",
  stop: "Stop",
  tapHint: "Tap at least twice in time",
  tapReading: "Tap tempo: {bpm} BPM from {taps} taps",
  beatLabel: "Beat {n} — {level}",
  strong: "accented",
  medium: "half accent",
  normal: "normal",
  mute: "silent",
};

type Labels = typeof DEFAULT_LABELS;
type SoundName = "click" | "beep" | "wood";

/** How often the scheduler wakes up, and how far ahead of the clock it writes. */
const TICK_MS = 25;
const SCHEDULE_AHEAD = 0.12;

/**
 * `data-note` value on the page paired with the field it reads. The page side is
 * kebab-case because HTML lowercases attribute names.
 */
const NOTE_ROWS = [
  ["whole", "whole"],
  ["dotted-half", "dottedHalf"],
  ["half", "half"],
  ["dotted-quarter", "dottedQuarter"],
  ["quarter", "quarter"],
  ["triplet-quarter", "tripletQuarter"],
  ["dotted-eighth", "dottedEighth"],
  ["eighth", "eighth"],
  ["triplet-eighth", "tripletEighth"],
  ["sixteenth", "sixteenth"],
  ["thirty-second", "thirtySecond"],
] as const;

/** A click already written to the audio clock, waiting for its visual flash. */
interface PendingFlash {
  click: ScheduledClick;
  time: number;
}

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const playBtn = get<HTMLButtonElement>("data-btn-play");
  const tapBtn = get<HTMLButtonElement>("data-btn-tap");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");
  const slider = get<HTMLInputElement>("data-bpm-slider");
  const bpmInput = get<HTMLInputElement>("data-bpm-input");
  const bpmDisplay = get("data-bpm-display");
  const tempoName = get("data-tempo-name");
  const signatureSelect = get<HTMLSelectElement>("data-signature");
  const subdivisionSelect = get<HTMLSelectElement>("data-subdivision");
  const soundSelect = get<HTMLSelectElement>("data-sound");
  const volumeInput = get<HTMLInputElement>("data-volume");
  const beatsWrap = get("data-beats");
  const barDisplay = get("data-bar");
  const statusEl = get("data-status");
  const tapHint = get("data-tap-hint");
  const stepButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-bpm-step]")];

  if (!playBtn || !beatsWrap) return;

  const AudioCtor =
    typeof window !== "undefined"
      ? (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;

  const state: MetronomeSettings = normalizeSettings({
    bpm: Number(slider?.value ?? 120),
    beats: 4,
    unit: 4,
    subdivision: 1,
  });
  let sound: SoundName = (soundSelect?.value as SoundName) ?? "click";
  let volume = Number(volumeInput?.value ?? 70) / 100;

  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let playing = false;
  let timer: number | null = null;
  let frame: number | null = null;
  let tickIndex = 0;
  let nextClickTime = 0;
  const pending: PendingFlash[] = [];
  let taps: number[] = [];

  if (!AudioCtor) {
    if (statusEl) statusEl.textContent = labels.unsupported;
    playBtn.disabled = true;
    if (tapBtn) tapBtn.disabled = true;
  }

  // ---------------------------------------------------------------- audio

  function ensureContext(): AudioContext | null {
    if (!AudioCtor) return null;
    if (!ctx) {
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);

      // One second of white noise, reused by every click so no buffer is allocated
      // inside the scheduler loop.
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noise = buffer;
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  }

  /**
   * Three voices, all synthesised — no samples to download, so the first click is
   * never late. "click" is filtered noise, which is what a digital metronome sounds
   * like; "wood" drops the pitch over 40 ms the way a woodblock does.
   */
  function playClick(click: ScheduledClick, when: number): void {
    if (!ctx || !master || click.gain <= 0 || click.frequencyHz <= 0) return;
    const peak = Math.max(0.0001, click.gain);
    const env = ctx.createGain();
    env.connect(master);
    env.gain.setValueAtTime(0.0001, when);

    if (sound === "beep") {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(click.frequencyHz, when);
      osc.connect(env);
      env.gain.linearRampToValueAtTime(peak, when + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
      osc.start(when);
      osc.stop(when + 0.09);
      return;
    }

    if (sound === "wood") {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(click.frequencyHz * 1.1, when);
      osc.frequency.exponentialRampToValueAtTime(click.frequencyHz * 0.45, when + 0.045);
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.setValueAtTime(click.frequencyHz, when);
      band.Q.value = 2.5;
      osc.connect(band).connect(env);
      env.gain.linearRampToValueAtTime(peak, when + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
      osc.start(when);
      osc.stop(when + 0.08);
      return;
    }

    const source = ctx.createBufferSource();
    if (noise) source.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.setValueAtTime(click.frequencyHz, when);
    band.Q.value = 1.4;
    source.connect(band).connect(env);
    env.gain.linearRampToValueAtTime(peak, when + 0.001);
    env.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
    source.start(when);
    source.stop(when + 0.05);
  }

  // ------------------------------------------------------------- scheduler

  function scheduler(): void {
    if (!ctx || !playing) return;
    const interval = clickIntervalSeconds(state.bpm, state.subdivision);
    const horizon = ctx.currentTime + SCHEDULE_AHEAD;
    // Tempo changes take effect from the next unwritten click, so a slider drag
    // never re-triggers the beat that is already on its way to the speakers.
    while (nextClickTime < horizon) {
      const [click] = buildClicks(state, tickIndex, 1);
      playClick(click, nextClickTime);
      pending.push({ click, time: nextClickTime });
      tickIndex += 1;
      nextClickTime += interval;
    }
  }

  /**
   * The audio clock schedules ahead of time; the display must not. Each click waits in
   * `pending` until its moment actually arrives, which is why the light lands with the
   * sound instead of up to 120 ms early.
   */
  function paint(): void {
    if (!playing) return;
    const now = ctx?.currentTime ?? 0;
    while (pending.length > 0 && pending[0].time <= now) {
      const { click } = pending.shift() as PendingFlash;
      if (click.subIndex === 0) highlight(click);
    }
    frame = requestAnimationFrame(paint);
  }

  function highlight(click: ScheduledClick): void {
    const dots = beatsWrap?.querySelectorAll<HTMLElement>("[data-beat]") ?? [];
    dots.forEach((dot, i) => {
      dot.dataset.active = i === click.beatInBar ? "true" : "false";
    });
    if (barDisplay) barDisplay.textContent = String(click.bar);
  }

  function clearHighlight(): void {
    for (const dot of beatsWrap?.querySelectorAll<HTMLElement>("[data-beat]") ?? []) {
      dot.dataset.active = "false";
    }
  }

  function start(): void {
    const audio = ensureContext();
    if (!audio) return;
    playing = true;
    tickIndex = 0;
    pending.length = 0;
    // A short head start keeps the very first click from being cut off while the
    // context finishes waking up on iOS.
    nextClickTime = audio.currentTime + 0.08;
    timer = window.setInterval(scheduler, TICK_MS);
    scheduler();
    frame = requestAnimationFrame(paint);
    playBtn?.setAttribute("aria-pressed", "true");
    if (playBtn) playBtn.textContent = labels.stop;
    if (statusEl) statusEl.textContent = labels.playing;
  }

  function stop(): void {
    playing = false;
    if (timer !== null) window.clearInterval(timer);
    if (frame !== null) cancelAnimationFrame(frame);
    timer = null;
    frame = null;
    pending.length = 0;
    clearHighlight();
    if (barDisplay) barDisplay.textContent = "—";
    playBtn?.setAttribute("aria-pressed", "false");
    if (playBtn) playBtn.textContent = labels.start;
    if (statusEl) statusEl.textContent = labels.stopped;
  }

  // ------------------------------------------------------------------ view

  function accentLabel(level: AccentLevel): string {
    return labels[level] ?? level;
  }

  function renderBeats(): void {
    if (!beatsWrap) return;
    beatsWrap.textContent = "";
    for (let i = 0; i < state.beats; i++) {
      const level = state.accents?.[i] ?? "normal";
      const dot = document.createElement("button");
      dot.type = "button";
      dot.dataset.beat = String(i);
      dot.dataset.level = level;
      dot.dataset.active = "false";
      dot.className = "beat-dot";
      dot.textContent = String(i + 1);
      dot.setAttribute(
        "aria-label",
        labels.beatLabel.replace("{n}", String(i + 1)).replace("{level}", accentLabel(level)),
      );
      dot.addEventListener("click", () => {
        if (!state.accents) return;
        state.accents[i] = nextAccent(state.accents[i]);
        renderBeats();
      });
      beatsWrap.appendChild(dot);
    }
  }

  function renderTempo(): void {
    const bpm = state.bpm;
    const shown = formatNumber(bpm, { maxDecimals: 1, grouping: false });
    if (bpmDisplay) bpmDisplay.textContent = shown;
    if (tempoName) tempoName.textContent = describeTempo(bpm).name;
    if (slider && slider.value !== String(Math.round(bpm))) slider.value = String(Math.round(bpm));
    if (bpmInput && document.activeElement !== bpmInput) bpmInput.value = shown;

    const durations = noteDurations(bpm);
    for (const [attr, key] of NOTE_ROWS) {
      const el = container.querySelector<HTMLElement>(`[data-note="${attr}"]`);
      if (el) el.textContent = formatNumber(durations[key], { decimals: 1 });
    }
  }

  function setBpm(value: number): void {
    const next = clampBpm(value);
    if (next === state.bpm) return;
    state.bpm = next;
    renderTempo();
  }

  // --------------------------------------------------------------- bindings

  playBtn.addEventListener("click", () => {
    if (playing) stop();
    else start();
  });

  resetBtn?.addEventListener("click", () => {
    stop();
    const fresh = normalizeSettings({ bpm: 120, beats: 4, unit: 4, subdivision: 1 });
    state.bpm = fresh.bpm;
    state.beats = fresh.beats;
    state.unit = fresh.unit;
    state.subdivision = fresh.subdivision;
    state.accents = fresh.accents;
    if (signatureSelect) signatureSelect.value = "4/4";
    if (subdivisionSelect) subdivisionSelect.value = "1";
    taps = [];
    if (tapHint) tapHint.textContent = labels.tapHint;
    renderBeats();
    renderTempo();
    if (statusEl) statusEl.textContent = labels.idle;
  });

  slider?.addEventListener("input", () => setBpm(Number(slider.value)));

  bindArrowStep(bpmInput, { min: MIN_BPM, max: MAX_BPM });
  bpmInput?.addEventListener("input", () => {
    const raw = readNum(bpmInput);
    // Let the field hold an out-of-range value while it is being typed; the clamp
    // happens on blur so "1" on the way to "180" is not rewritten to 30.
    if (Number.isFinite(raw) && raw >= MIN_BPM && raw <= MAX_BPM) setBpm(raw);
  });
  bpmInput?.addEventListener("change", () => {
    const raw = readNum(bpmInput);
    if (Number.isFinite(raw)) setBpm(raw);
    bpmInput.value = formatNumber(state.bpm, { maxDecimals: 1, grouping: false });
  });

  for (const btn of stepButtons) {
    btn.addEventListener("click", () => setBpm(state.bpm + Number(btn.dataset.bpmStep ?? 0)));
  }

  signatureSelect?.addEventListener("change", () => {
    const { beats, unit } = parseTimeSignature(signatureSelect.value);
    const fresh = normalizeSettings({ ...state, beats, unit, accents: undefined });
    state.beats = fresh.beats;
    state.unit = fresh.unit;
    state.accents = fresh.accents;
    tickIndex = 0;
    renderBeats();
  });

  subdivisionSelect?.addEventListener("change", () => {
    state.subdivision = Math.max(1, Number(subdivisionSelect.value) || 1);
  });

  soundSelect?.addEventListener("change", () => {
    sound = (soundSelect.value as SoundName) ?? "click";
  });

  volumeInput?.addEventListener("input", () => {
    volume = Math.min(1, Math.max(0, Number(volumeInput.value) / 100));
    if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.01);
  });

  function registerTap(): void {
    const now = performance.now();
    taps = [...taps.filter((t) => now - t < 4000), now];
    const result = tapTempo(taps);
    if (result.bpm > 0) {
      setBpm(result.bpm);
      if (tapHint) {
        tapHint.textContent = labels.tapReading
          .replace("{bpm}", formatInt(Math.round(result.bpm)))
          .replace("{taps}", String(result.taps));
      }
    } else if (tapHint) {
      tapHint.textContent = labels.tapHint;
    }
  }

  tapBtn?.addEventListener("click", registerTap);

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || target?.isContentEditable) {
      return;
    }
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      if (playing) stop();
      else start();
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      setBpm(state.bpm + (event.shiftKey ? 5 : 1));
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      setBpm(state.bpm - (event.shiftKey ? 5 : 1));
      return;
    }
    if (event.key === "t" || event.key === "T") registerTap();
  });

  window.addEventListener("pagehide", () => {
    if (playing) stop();
  });

  renderBeats();
  renderTempo();
  if (statusEl && AudioCtor) statusEl.textContent = labels.idle;
}
