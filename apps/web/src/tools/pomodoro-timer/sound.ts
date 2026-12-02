import type { PomodoroSound } from "@belun/tool-engines/utility/pomodoro-timer";
import { alarmIsDue, alarmNeedsReschedule } from "@belun/tool-engines/utility/stopwatch-timer";
import { createAudioContext, unlockAudio } from "../../lib/media";

/** One note of an alarm: offset (s), frequency (Hz), length (s), level, waveform. */
type Note = [at: number, hz: number, length: number, level: number, type: OscillatorType];

const SOUNDS: Record<PomodoroSound, Note[]> = {
  beep: [0, 0.3, 0.6].map((at): Note => [at, 660, 0.25, 0.35, "sine"]),
  bell: [
    [0, 880, 1.8, 0.3, "sine"],
    [0, 1760, 1.1, 0.12, "sine"],
    [0, 2640, 0.6, 0.06, "sine"],
  ],
  chime: [
    [0, 784, 0.5, 0.3, "triangle"],
    [0.35, 523, 0.9, 0.3, "triangle"],
  ],
  // A wind-up timer rings by hitting a bell about twelve times a second.
  ring: Array.from({ length: 18 }, (_, i): Note => [i * 0.08, 1568, 0.075, 0.28, "square"]),
};

/** Breaks end on a higher note than work, so the two can be told apart by ear. */
const BREAK_PITCH = 1.25;

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
}

function cancelVoices(voices: readonly Voice[]): void {
  for (const { osc, gain } of voices) {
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

/**
 * Alarm and ticking. The alarm is queued on the audio clock the moment a phase starts: that
 * clock is not throttled in a background tab, so it rings on time even while the page's own
 * timers wake once a minute. Every tick compares it with the system clock the countdown runs
 * on, and queues the alarm again when the two drifted apart (sleep, a call took the audio).
 */
export class PomodoroAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private queued: Voice[] = [];
  /** Audio-clock time (s) the queued alarm starts at; NaN when nothing is queued. */
  private at = Number.NaN;
  private lastClock = Number.NaN;
  private resuming = false;
  private ticks: { at: number; voice: Voice }[] = [];
  private sound: PomodoroSound = "beep";
  private level = 0.7;

  configure(sound: PomodoroSound, volume: number): void {
    this.sound = sound;
    this.level = Math.min(1, Math.max(0, volume / 100));
    if (this.master) this.master.gain.value = this.level;
  }

  /** Call inside a click or key press: Safari plays nothing from a context made later. */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = createAudioContext();
      if (!this.ctx) return;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.level;
      this.master.connect(this.ctx.destination);
    }
    unlockAudio(this.ctx);
  }

  /** True once a gesture has made the audio available. */
  get ready(): boolean {
    return this.ctx !== null;
  }

  /** Queues the alarm for the end of the phase. */
  arm(remainingMs: number, forBreakEnd: boolean): void {
    this.cancelAlarm();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.at = now + Math.max(0, remainingMs) / 1000;
    this.lastClock = now;
    this.queued = this.schedule(this.at, forBreakEnd);
  }

  /** On every tick of a running phase. */
  sync(remainingMs: number, forBreakEnd: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.queued.length) return;
    if (ctx.state !== "running") {
      this.wake();
      return;
    }
    const now = ctx.currentTime;
    if (now === this.lastClock) return;
    this.lastClock = now;
    if (alarmNeedsReschedule((this.at - now) * 1000, remainingMs))
      this.arm(remainingMs, forBreakEnd);
  }

  /** The phase ended by the system clock: let the queued alarm ring, or ring it now. */
  finish(ofBreak: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const due =
      this.queued.length > 0 &&
      ctx.state === "running" &&
      alarmIsDue((this.at - ctx.currentTime) * 1000);
    if (!due) {
      this.cancelAlarm();
      this.schedule(ctx.currentTime, ofBreak);
      if (ctx.state !== "running") this.wake();
    }
    // Handed over to the audio clock: arming the next phase must not cut the ringing.
    this.queued = [];
    this.at = Number.NaN;
  }

  cancelAlarm(): void {
    cancelVoices(this.queued);
    this.queued = [];
    this.at = Number.NaN;
  }

  /** The sample button. */
  play(): void {
    this.unlock();
    if (this.ctx) this.schedule(this.ctx.currentTime + 0.02, false);
  }

  // ---- Ticking: queued a little ahead, because a hidden tab wakes once a second ----
  tickFor(remainingMs: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    this.ticks = this.ticks.filter((t) => t.at > now - 0.1);
    const lastQueued = this.ticks.at(-1)?.at ?? now;
    // Ticks fall on whole seconds of the countdown.
    const toNext = (remainingMs % 1000) / 1000;
    for (let s = toNext; s < 2.2 && s * 1000 < remainingMs; s++) {
      const at = now + s;
      if (at < lastQueued + 0.5 && this.ticks.length) continue;
      const voice = this.note(at, 2400, 0.03, 0.07, "square");
      if (voice) this.ticks.push({ at, voice });
    }
  }

  stopTicks(): void {
    cancelVoices(this.ticks.map((t) => t.voice));
    this.ticks = [];
  }

  /** Asks the browser to give the audio back after a call, another app or sleep. */
  private wake(): void {
    const ctx = this.ctx;
    if (!ctx || this.resuming) return;
    this.resuming = true;
    try {
      Promise.resolve(ctx.resume?.())
        .catch(() => {})
        .finally(() => {
          this.resuming = false;
        });
    } catch {
      this.resuming = false;
    }
  }

  private schedule(at: number, ofBreak: boolean): Voice[] {
    const pitch = ofBreak ? BREAK_PITCH : 1;
    const voices: Voice[] = [];
    for (const [offset, hz, length, level, type] of SOUNDS[this.sound]) {
      const voice = this.note(at + offset, hz * pitch, length, level, type);
      if (voice) voices.push(voice);
    }
    return voices;
  }

  private note(
    at: number,
    hz: number,
    length: number,
    level: number,
    type: OscillatorType,
  ): Voice | null {
    const { ctx, master } = this;
    if (!ctx || !master) return null;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.02, length / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      osc.connect(gain).connect(master);
      osc.start(at);
      osc.stop(at + length + 0.02);
      return { osc, gain };
    } catch {
      return null;
    }
  }
}
