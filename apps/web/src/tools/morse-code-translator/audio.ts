import {
  type MorseScheduleItem,
  morseSchedule,
  morseToTimeline,
  timelineDuration,
} from "@belun/tool-engines/convert/morse-code-translator";

const PEAK_GAIN = 0.25;
const RAMP_S = 0.004;
const LEAD_S = 0.05;
const TAIL_MS = 250;

type AudioContextCtor = typeof AudioContext;

export interface PlaySettings {
  wpm: number;
  /** Overall speed, at or below `wpm`: stretches the gaps between letters and words. */
  spacingWpm: number;
  toneHz: number;
}

export interface PlayHooks {
  /** Called once when playback ends by itself, is stopped, or is replaced by another. */
  onEnd?: () => void;
  /** Called on every animation frame with the tone state and the letter being sent. */
  onFrame?: (toneOn: boolean, letter: MorseScheduleItem | null) => void;
}

export interface MorsePlayer {
  /** "empty" when there is nothing to play, "unavailable" without Web Audio. */
  play: (
    morse: string,
    settings: PlaySettings,
    hooks?: PlayHooks,
  ) => "ok" | "empty" | "unavailable";
  stop: () => void;
}

/** One sound at a time: starting a new one stops the one before. */
export function createMorsePlayer(): MorsePlayer {
  let audioCtx: AudioContext | null = null;
  let stopTimer: number | null = null;
  let frame: number | null = null;
  let onEnd: (() => void) | undefined;

  function stop() {
    if (stopTimer !== null) window.clearTimeout(stopTimer);
    stopTimer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    const ended = onEnd;
    onEnd = undefined;
    ended?.();
  }

  function play(morse: string, settings: PlaySettings, hooks: PlayHooks = {}) {
    stop();

    const timeline = morseToTimeline(morse, settings.wpm, settings.spacingWpm);
    if (timeline.length === 0) return "empty";

    const AC: AudioContextCtor | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!AC) return "unavailable";

    let ctx: AudioContext;
    try {
      ctx = new AC();
    } catch {
      return "unavailable";
    }
    audioCtx = ctx;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = settings.toneHz;
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ctx.destination);

    const startAt = ctx.currentTime + LEAD_S;
    const tones: [number, number][] = [];
    let at = startAt;
    for (const item of timeline) {
      const seconds = item.ms / 1000;
      if (item.tone) {
        // Short ramps keep the tone from clicking at each edge.
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(PEAK_GAIN, at + RAMP_S);
        gain.gain.setValueAtTime(PEAK_GAIN, at + Math.max(seconds - RAMP_S, RAMP_S));
        gain.gain.linearRampToValueAtTime(0, at + seconds);
        tones.push([at, at + seconds]);
      }
      at += seconds;
    }

    osc.start();
    osc.stop(at + 0.05);

    onEnd = hooks.onEnd;
    stopTimer = window.setTimeout(stop, timelineDuration(timeline) + TAIL_MS);

    const { onFrame } = hooks;
    if (onFrame) {
      const schedule = morseSchedule(morse, settings.wpm, settings.spacingWpm);
      let tone = 0;
      let letter = 0;
      const tick = () => {
        if (audioCtx !== ctx) return;
        const now = ctx.currentTime;
        while (tone < tones.length && tones[tone][1] <= now) tone++;
        const ms = (now - startAt) * 1000;
        while (letter + 1 < schedule.length && schedule[letter + 1].startMs <= ms) letter++;
        onFrame(tone < tones.length && tones[tone][0] <= now, schedule[letter] ?? null);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    return "ok";
  }

  return { play, stop };
}
