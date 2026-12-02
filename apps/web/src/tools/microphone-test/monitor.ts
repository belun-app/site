import {
  type ToneLeak,
  isFeedback,
  micFrame,
  toneLeak,
} from "@belun/tool-engines/system/microphone-test";
import type { Session } from "./check-run";

const BLOCK_MS = 50;
export const MAX_DELAY_S = 3;

export interface Monitor {
  setVolume(volume: number): void;
  setDelay(seconds: number): void;
  stop(): void;
}

/** Play the microphone back through the speakers or headphones; cut it when it starts to howl. */
export function startMonitor(
  session: Session,
  options: { volume: number; delay: number; onHowl: () => void },
): Monitor {
  const { ctx, source, analyser } = session;
  const delay = ctx.createDelay(MAX_DELAY_S + 0.5);
  const gain = ctx.createGain();
  delay.delayTime.value = options.delay;
  gain.gain.value = options.volume;
  source.connect(delay).connect(gain).connect(ctx.destination);

  const data = new Float32Array(analyser.fftSize);
  const recent: number[] = [];
  const stop = () => {
    window.clearInterval(timer);
    try {
      gain.disconnect();
      source.disconnect(delay);
    } catch {
      // Already torn down with the microphone.
    }
  };
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(data);
    recent.push(micFrame(data).db);
    if (recent.length > 40) recent.shift();
    if (isFeedback(recent, BLOCK_MS)) {
      stop();
      options.onHowl();
    }
  }, BLOCK_MS);

  return {
    setVolume(volume) {
      gain.gain.value = volume;
    },
    setDelay(seconds) {
      delay.delayTime.value = seconds;
    },
    stop,
  };
}

/** Delay the browser itself adds between the mic and the speaker, ms; null when it does not tell. */
export function monitorLatencyMs(session: Session): number | null {
  const ctx = session.ctx as AudioContext & { outputLatency?: number };
  const settings = (session.track.getSettings?.() ?? {}) as MediaTrackSettings & {
    latency?: number;
  };
  const seconds = (ctx.baseLatency ?? 0) + (ctx.outputLatency ?? 0) + (settings.latency ?? 0);
  const ms = Math.round(seconds * 1000);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

const TONE_HZ = 1000;
const TONE_MS = 1200;
const TONE_GAIN = 0.2;
const LISTEN_AT_MS = 800;

/** Play a tone on one side and find out whether the microphone hears it. */
export async function speakerTest(session: Session, side: "left" | "right"): Promise<ToneLeak> {
  const { ctx, source } = session;
  const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const ear = ctx.createAnalyser();
  ear.fftSize = 8192;
  source.connect(ear);
  const before = new Float32Array(ear.fftSize);
  const during = new Float32Array(ear.fftSize);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const merger = ctx.createChannelMerger(2);
  osc.frequency.value = TONE_HZ;
  osc.connect(gain);
  gain.connect(merger, 0, side === "left" ? 0 : 1);
  merger.connect(ctx.destination);
  try {
    // 8192 samples take 170–190 ms to fill with the moment before the tone.
    await wait(250);
    ear.getFloatTimeDomainData(before);
    // Short ramps: no click at either end.
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(TONE_GAIN, t + 0.03);
    gain.gain.setValueAtTime(TONE_GAIN, t + TONE_MS / 1000 - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + TONE_MS / 1000);
    osc.start(t);
    osc.stop(t + TONE_MS / 1000 + 0.05);
    await wait(LISTEN_AT_MS);
    ear.getFloatTimeDomainData(during);
    await wait(TONE_MS - LISTEN_AT_MS);
  } finally {
    merger.disconnect();
    try {
      source.disconnect(ear);
    } catch {
      // The microphone was closed meanwhile.
    }
  }
  return toneLeak(before, during, TONE_HZ, ctx.sampleRate);
}
