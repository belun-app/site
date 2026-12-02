import {
  type ChannelMode,
  MAX_FREQUENCY,
  MIN_FREQUENCY,
  type SweepSettings,
  type ToneSettings,
  type Waveform,
  clampFrequency,
  describeTone,
  frequencyToSlider,
  normalizeSweep,
  parseFrequencyInput,
  sliderToFrequency,
  sweepFrequencyAt,
  sweepOctaves,
  transposeSemitones,
} from "@belun/tool-engines/media/online-tone-generator";
import {
  bindArrowStep,
  formatNumber,
  formatPercent,
  pageLang,
  readNum,
  readNumOr,
} from "../../lib/num";

const DEFAULT_LABELS = {
  unsupported: "This browser has no Web Audio support, so no tone can be generated.",
  idle: "Press Play, or hit the space bar. Turn your volume down first.",
  playing: "Playing. Space stops it, the arrow keys move the frequency.",
  stopped: "Stopped.",
  sweeping: "Sweeping {from} to {to} over {seconds} s.",
  sweepDone: "Sweep finished.",
  play: "Play",
  stop: "Stop",
  sweep: "Play sweep",
  invalid: "Enter a frequency in hertz (20–20000) or a note name such as A4.",
  centsSharp: "{cents} cents sharp of {note}",
  centsFlat: "{cents} cents flat of {note}",
  inTune: "{note}, in tune",
  left: "L",
  right: "R",
  silent: "silent",
  unitHz: "Hz",
  unitKHz: "kHz",
  unitMeters: "m",
  unitCentimeters: "cm",
};

type Labels = typeof DEFAULT_LABELS;

/** Glide time for frequency and level changes — long enough to kill zipper noise. */
const SMOOTHING = 0.012;

/** Fade applied at start and stop so a tone never begins or ends with a click. */
const FADE = 0.025;

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const playBtn = get<HTMLButtonElement>("data-btn-play");
  const sweepBtn = get<HTMLButtonElement>("data-btn-sweep");
  const freqSlider = get<HTMLInputElement>("data-freq-slider");
  const freqInput = get<HTMLInputElement>("data-freq-input");
  const freqDisplay = get("data-freq-display");
  const freqUnit = get("data-freq-unit");
  const noteDisplay = get("data-note");
  const periodDisplay = get("data-period");
  const wavelengthDisplay = get("data-wavelength");
  const levelDisplay = get("data-level");
  const waveformSelect = get<HTMLSelectElement>("data-waveform");
  const volumeInput = get<HTMLInputElement>("data-volume");
  const volumeDisplay = get("data-volume-display");
  const balanceInput = get<HTMLInputElement>("data-balance");
  const balanceDisplay = get("data-balance-display");
  const channelSelect = get<HTMLSelectElement>("data-channel");
  const statusEl = get("data-status");
  const canvas = get<HTMLCanvasElement>("data-scope");
  const sweepFrom = get<HTMLInputElement>("data-sweep-from");
  const sweepTo = get<HTMLInputElement>("data-sweep-to");
  const sweepSeconds = get<HTMLInputElement>("data-sweep-seconds");
  const sweepModeSelect = get<HTMLSelectElement>("data-sweep-mode");
  const sweepOctavesEl = get("data-sweep-octaves");
  const stepButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-freq-step]")];
  const semitoneButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-semitone]")];
  const presetButtons = [...container.querySelectorAll<HTMLButtonElement>("[data-preset]")];

  if (!playBtn) return;

  const AudioCtor =
    typeof window !== "undefined"
      ? (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;

  const state: ToneSettings = {
    frequencyHz: clampFrequency(Number(freqInput?.value ?? 440)),
    waveform: (waveformSelect?.value as Waveform) ?? "sine",
    volume: Number(volumeInput?.value ?? 40),
    balance: Number(balanceInput?.value ?? 0) / 100,
    channel: (channelSelect?.value as ChannelMode) ?? "both",
  };

  let ctx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  let leftGain: GainNode | null = null;
  let rightGain: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let scopeData: Float32Array<ArrayBuffer> | null = null;
  let playing = false;
  let sweeping = false;
  let sweepStartedAt = 0;
  let activeSweep: SweepSettings | null = null;
  let frame: number | null = null;

  if (!AudioCtor) {
    if (statusEl) statusEl.textContent = labels.unsupported;
    playBtn.disabled = true;
    if (sweepBtn) sweepBtn.disabled = true;
  }

  // ---------------------------------------------------------------- audio graph

  function ensureContext(): AudioContext | null {
    if (!AudioCtor) return null;
    if (!ctx) {
      ctx = new AudioCtor();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      scopeData = new Float32Array(analyser.fftSize);

      // Two gains into a merger rather than a StereoPannerNode: a panner cannot mute
      // one side outright, and "which speaker is the left one" is half of what people
      // open a tone generator for.
      const merger = ctx.createChannelMerger(2);
      leftGain = ctx.createGain();
      rightGain = ctx.createGain();
      leftGain.gain.value = 0;
      rightGain.gain.value = 0;
      leftGain.connect(merger, 0, 0);
      rightGain.connect(merger, 0, 1);
      merger.connect(analyser);
      analyser.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  }

  /** Target gains for the current settings, or zero while stopped. */
  function applyLevel(immediate = false): void {
    if (!ctx || !leftGain || !rightGain) return;
    const tone = describeTone(state);
    const now = ctx.currentTime;
    const l = playing ? tone.leftGain : 0;
    const r = playing ? tone.rightGain : 0;
    if (immediate) {
      leftGain.gain.setValueAtTime(l, now);
      rightGain.gain.setValueAtTime(r, now);
      return;
    }
    leftGain.gain.setTargetAtTime(l, now, SMOOTHING);
    rightGain.gain.setTargetAtTime(r, now, SMOOTHING);
  }

  function startOscillator(): void {
    const audio = ensureContext();
    if (!audio || !leftGain || !rightGain) return;
    stopOscillator(true);
    osc = audio.createOscillator();
    osc.type = state.waveform;
    osc.frequency.setValueAtTime(state.frequencyHz, audio.currentTime);
    osc.connect(leftGain);
    osc.connect(rightGain);
    osc.start();
  }

  function stopOscillator(hard = false): void {
    if (!osc || !ctx) {
      osc = null;
      return;
    }
    const node = osc;
    osc = null;
    try {
      node.stop(ctx.currentTime + (hard ? 0 : FADE + 0.01));
    } catch {
      // Already stopped — nothing to do.
    }
    setTimeout(() => node.disconnect(), hard ? 0 : 80);
  }

  // -------------------------------------------------------------------- playback

  function play(): void {
    const audio = ensureContext();
    if (!audio) return;
    cancelSweep();
    playing = true;
    startOscillator();
    applyLevel(true);
    // Ramp up from silence: a square wave switched on at full level pops hard enough
    // to be unpleasant in headphones.
    const tone = describeTone(state);
    if (leftGain && rightGain) {
      const now = audio.currentTime;
      leftGain.gain.setValueAtTime(0, now);
      rightGain.gain.setValueAtTime(0, now);
      leftGain.gain.linearRampToValueAtTime(tone.leftGain, now + FADE);
      rightGain.gain.linearRampToValueAtTime(tone.rightGain, now + FADE);
    }
    setPlayingUi(true);
    if (statusEl) statusEl.textContent = labels.playing;
    startPainting();
  }

  function stop(): void {
    const wasSweeping = sweeping;
    cancelSweep();
    playing = false;
    if (ctx && leftGain && rightGain) {
      const now = ctx.currentTime;
      leftGain.gain.cancelScheduledValues(now);
      rightGain.gain.cancelScheduledValues(now);
      leftGain.gain.setValueAtTime(leftGain.gain.value, now);
      rightGain.gain.setValueAtTime(rightGain.gain.value, now);
      leftGain.gain.linearRampToValueAtTime(0, now + FADE);
      rightGain.gain.linearRampToValueAtTime(0, now + FADE);
    }
    stopOscillator();
    setPlayingUi(false);
    if (statusEl) statusEl.textContent = wasSweeping ? labels.sweepDone : labels.stopped;
    stopPainting();
    clearScope();
  }

  /** Frequency for the text field: no grouping, the page's decimal sign. */
  function freqText(hz: number): string {
    return formatNumber(hz, { maxDecimals: 2, grouping: false });
  }

  /** "440 Hz" / "1,50 кГц" with the page's units. */
  function freqLabel(hz: number): string {
    if (hz >= 1000) return `${formatNumber(hz / 1000, { decimals: 2 })} ${labels.unitKHz}`;
    if (hz >= 100) return `${formatNumber(Math.round(hz))} ${labels.unitHz}`;
    return `${formatNumber(hz, { maxDecimals: hz >= 10 ? 1 : 2 })} ${labels.unitHz}`;
  }

  function setPlayingUi(on: boolean): void {
    playBtn?.setAttribute("aria-pressed", on ? "true" : "false");
    if (playBtn) playBtn.textContent = on ? labels.stop : labels.play;
  }

  // ----------------------------------------------------------------------- sweep

  function readSweep(): SweepSettings {
    return normalizeSweep({
      fromHz: Number(sweepFrom?.value ?? 20),
      toHz: Number(sweepTo?.value ?? 20000),
      durationSeconds: readNumOr(sweepSeconds, 10),
      mode: sweepModeSelect?.value === "linear" ? "linear" : "logarithmic",
    });
  }

  function cancelSweep(): void {
    sweeping = false;
    activeSweep = null;
    if (osc && ctx) {
      osc.frequency.cancelScheduledValues(ctx.currentTime);
      osc.frequency.setValueAtTime(state.frequencyHz, ctx.currentTime);
    }
  }

  function startSweep(): void {
    const audio = ensureContext();
    if (!audio) return;
    const sweep = readSweep();
    playing = true;
    startOscillator();
    if (!osc || !leftGain || !rightGain) return;

    const now = audio.currentTime;
    const tone = describeTone(state);
    leftGain.gain.setValueAtTime(0, now);
    rightGain.gain.setValueAtTime(0, now);
    leftGain.gain.linearRampToValueAtTime(tone.leftGain, now + FADE);
    rightGain.gain.linearRampToValueAtTime(tone.rightGain, now + FADE);

    osc.frequency.cancelScheduledValues(now);
    osc.frequency.setValueAtTime(sweep.fromHz, now);
    // exponentialRampToValueAtTime is the log sweep: equal time per octave, which is
    // how a hearing or speaker check should spend its seconds. Both endpoints are
    // non-zero by construction, so the exponential ramp is legal.
    if (sweep.mode === "linear") {
      osc.frequency.linearRampToValueAtTime(sweep.toHz, now + sweep.durationSeconds);
    } else {
      osc.frequency.exponentialRampToValueAtTime(sweep.toHz, now + sweep.durationSeconds);
    }

    sweeping = true;
    activeSweep = sweep;
    sweepStartedAt = now;
    setPlayingUi(true);
    if (statusEl) {
      statusEl.textContent = labels.sweeping
        .replace("{from}", freqLabel(sweep.fromHz))
        .replace("{to}", freqLabel(sweep.toHz))
        .replace("{seconds}", formatNumber(sweep.durationSeconds, { maxDecimals: 1 }));
    }
    startPainting();
  }

  // ------------------------------------------------------------------ rendering

  function renderReadout(hz: number): void {
    const tone = describeTone({ ...state, frequencyHz: hz });
    const value = tone.frequencyHz;
    if (freqDisplay) {
      freqDisplay.textContent =
        value >= 1000
          ? formatNumber(value / 1000, { decimals: 2 })
          : value >= 100
            ? formatNumber(Math.round(value))
            : formatNumber(value, { decimals: 1 });
    }
    if (freqUnit) freqUnit.textContent = value >= 1000 ? labels.unitKHz : labels.unitHz;

    if (noteDisplay) {
      const n = tone.note;
      noteDisplay.textContent = n.inTune
        ? labels.inTune.replace("{note}", n.name)
        : (n.cents > 0 ? labels.centsSharp : labels.centsFlat)
            .replace("{cents}", formatNumber(Math.abs(n.cents)))
            .replace("{note}", n.name);
    }
    if (periodDisplay) {
      periodDisplay.textContent =
        tone.periodMs >= 1
          ? formatNumber(tone.periodMs, { decimals: 2 })
          : formatNumber(tone.periodMs, { decimals: 3 });
    }
    if (wavelengthDisplay) {
      wavelengthDisplay.textContent =
        tone.wavelengthMeters >= 1
          ? `${formatNumber(tone.wavelengthMeters, { decimals: 2 })} ${labels.unitMeters}`
          : `${Math.round(tone.wavelengthMeters * 100)} ${labels.unitCentimeters}`;
    }
    if (levelDisplay) {
      levelDisplay.textContent = Number.isFinite(tone.gainDb)
        ? `${formatNumber(tone.gainDb, { decimals: 1 })} dBFS`
        : labels.silent;
    }
  }

  function renderControls(): void {
    renderReadout(state.frequencyHz);
    if (freqSlider) {
      const pos = String(frequencyToSlider(state.frequencyHz));
      if (freqSlider.value !== pos) freqSlider.value = pos;
    }
    if (freqInput && document.activeElement !== freqInput) {
      freqInput.value = freqText(state.frequencyHz);
    }
    if (volumeDisplay) volumeDisplay.textContent = formatPercent(state.volume);
    if (balanceDisplay) {
      const b = Math.round(state.balance * 100);
      balanceDisplay.textContent =
        b === 0 ? "0" : b < 0 ? `${labels.left} ${-b}` : `${labels.right} ${b}`;
    }
    if (sweepOctavesEl)
      sweepOctavesEl.textContent = formatNumber(sweepOctaves(readSweep()), { decimals: 2 });
  }

  function setFrequency(hz: number, fromSlider = false): void {
    const next = clampFrequency(hz);
    if (next === state.frequencyHz) return;
    state.frequencyHz = next;
    if (sweeping) cancelSweep();
    if (osc && ctx) osc.frequency.setTargetAtTime(next, ctx.currentTime, SMOOTHING);
    renderReadout(next);
    if (!fromSlider && freqSlider) freqSlider.value = String(frequencyToSlider(next));
    if (freqInput && document.activeElement !== freqInput) freqInput.value = freqText(next);
  }

  // ----------------------------------------------------------------- oscilloscope

  function clearScope(): void {
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    c.clearRect(0, 0, canvas.width, canvas.height);
  }

  /**
   * One cycle or two of the live signal. The trigger hunts for the first upward
   * zero crossing so the trace sits still instead of sliding sideways, which is the
   * same thing a hardware scope's trigger does.
   */
  function drawScope(): void {
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !analyser || !scopeData) return;
    analyser.getFloatTimeDomainData(scopeData);

    const w = canvas.width;
    const h = canvas.height;
    c.clearRect(0, 0, w, h);

    const dark = document.documentElement.classList.contains("dark");
    c.strokeStyle = dark ? "rgba(113,113,122,0.35)" : "rgba(161,161,170,0.35)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, h / 2);
    c.lineTo(w, h / 2);
    c.stroke();

    const sampleRate = ctx?.sampleRate ?? 48000;
    const shown = sweeping ? currentSweepFrequency() : state.frequencyHz;
    // Show about two periods, but never fewer than 128 samples — at 20 Hz two periods
    // is longer than the buffer, so the window is capped at what we actually have.
    const perCycle = sampleRate / Math.max(shown, 1);
    const window = Math.min(scopeData.length, Math.max(128, Math.round(perCycle * 2)));

    let start = 0;
    for (let i = 1; i < scopeData.length - window; i++) {
      if (scopeData[i - 1] <= 0 && scopeData[i] > 0) {
        start = i;
        break;
      }
    }

    c.strokeStyle = dark ? "rgb(244 244 245)" : "rgb(24 24 27)";
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 0; x < w; x++) {
      const idx = start + Math.floor((x / w) * window);
      const v = scopeData[Math.min(idx, scopeData.length - 1)] ?? 0;
      // Normalised to a fixed ±1 scale and padded, so a quiet tone looks quiet.
      const y = h / 2 - v * (h / 2) * 0.92;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }

  function currentSweepFrequency(): number {
    if (!activeSweep || !ctx) return state.frequencyHz;
    return sweepFrequencyAt(activeSweep, ctx.currentTime - sweepStartedAt);
  }

  function paint(): void {
    if (!playing) {
      frame = null;
      return;
    }
    if (sweeping && activeSweep && ctx) {
      const elapsed = ctx.currentTime - sweepStartedAt;
      renderReadout(currentSweepFrequency());
      if (elapsed >= activeSweep.durationSeconds) {
        stop();
        return;
      }
    }
    drawScope();
    frame = requestAnimationFrame(paint);
  }

  function startPainting(): void {
    if (frame === null) frame = requestAnimationFrame(paint);
  }

  function stopPainting(): void {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }

  // -------------------------------------------------------------------- bindings

  playBtn.addEventListener("click", () => {
    if (playing) stop();
    else play();
  });

  sweepBtn?.addEventListener("click", () => {
    if (sweeping) stop();
    else startSweep();
  });

  freqSlider?.addEventListener("input", () => {
    setFrequency(sliderToFrequency(Number(freqSlider.value)), true);
    if (freqInput) freqInput.value = freqText(state.frequencyHz);
  });

  freqInput?.addEventListener("input", () => {
    const parsed = parseFrequencyInput(freqInput.value, undefined, pageLang());
    if (parsed !== null) {
      setFrequency(parsed);
      freqInput.setCustomValidity("");
    }
  });

  if (freqInput) {
    // The field also takes note names and kHz ("A4", "1.5 kHz"); only a plain number steps,
    // so ArrowUp/Down never replaces a note with the minimum.
    freqInput.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (!Number.isFinite(readNum(freqInput))) e.stopImmediatePropagation();
    });
    bindArrowStep(freqInput, { min: MIN_FREQUENCY, max: MAX_FREQUENCY });
  }
  bindArrowStep(sweepSeconds, { min: 0.5, max: 300 });

  freqInput?.addEventListener("change", () => {
    const parsed = parseFrequencyInput(freqInput.value, undefined, pageLang());
    if (parsed === null) {
      if (statusEl) statusEl.textContent = labels.invalid;
      freqInput.value = freqText(state.frequencyHz);
      return;
    }
    setFrequency(parsed);
    freqInput.value = freqText(state.frequencyHz);
  });

  for (const btn of stepButtons) {
    btn.addEventListener("click", () => {
      setFrequency(state.frequencyHz + Number(btn.dataset.freqStep ?? 0));
    });
  }

  for (const btn of semitoneButtons) {
    btn.addEventListener("click", () => {
      setFrequency(transposeSemitones(state.frequencyHz, Number(btn.dataset.semitone ?? 0)));
    });
  }

  for (const btn of presetButtons) {
    btn.addEventListener("click", () => {
      setFrequency(Number(btn.dataset.preset ?? 440));
    });
  }

  waveformSelect?.addEventListener("change", () => {
    state.waveform = (waveformSelect.value as Waveform) ?? "sine";
    if (osc) osc.type = state.waveform;
    // The per-shape trim changes with the waveform, so the level has to follow.
    applyLevel();
    renderReadout(sweeping ? currentSweepFrequency() : state.frequencyHz);
  });

  volumeInput?.addEventListener("input", () => {
    state.volume = Number(volumeInput.value);
    applyLevel();
    renderControls();
  });

  balanceInput?.addEventListener("input", () => {
    state.balance = Number(balanceInput.value) / 100;
    applyLevel();
    renderControls();
  });

  channelSelect?.addEventListener("change", () => {
    state.channel = (channelSelect.value as ChannelMode) ?? "both";
    applyLevel();
  });

  for (const el of [sweepFrom, sweepTo, sweepSeconds, sweepModeSelect]) {
    el?.addEventListener("change", () => {
      if (sweepOctavesEl)
        sweepOctavesEl.textContent = formatNumber(sweepOctaves(readSweep()), { decimals: 2 });
    });
  }

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || target?.isContentEditable) {
      return;
    }
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      if (playing) stop();
      else play();
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      if (event.shiftKey) setFrequency(transposeSemitones(state.frequencyHz, 1));
      else setFrequency(state.frequencyHz + frequencyNudge());
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (event.shiftKey) setFrequency(transposeSemitones(state.frequencyHz, -1));
      else setFrequency(state.frequencyHz - frequencyNudge());
    }
  });

  /** One hertz down low, bigger steps up high — a 1 Hz step at 15 kHz is pointless. */
  function frequencyNudge(): number {
    if (state.frequencyHz < 100) return 1;
    if (state.frequencyHz < 1000) return 5;
    if (state.frequencyHz < 5000) return 25;
    return 100;
  }

  window.addEventListener("pagehide", () => {
    if (playing) stop();
  });

  // Visitors who leave the tab with a 15 kHz tone running will not thank us.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) stop();
  });

  if (freqSlider) freqSlider.min = String(0);
  if (freqInput) {
    freqInput.min = String(MIN_FREQUENCY);
    freqInput.max = String(MAX_FREQUENCY);
  }

  renderControls();
  if (statusEl && AudioCtor) statusEl.textContent = labels.idle;
}
