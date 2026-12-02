import {
  type ChannelState,
  type MicCheckInput,
  type MicFrame,
  compareChannels,
  micFrame,
} from "@belun/tool-engines/system/microphone-test";

/** An open microphone and its audio graph. */
export interface Session {
  stream: MediaStream;
  track: MediaStreamTrack;
  ctx: AudioContext;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
}

const QUIET_MS = 3000;
const SPEAK_MS = 7000;
export const CHECK_SECONDS = (QUIET_MS + SPEAK_MS) / 1000;
/** The click on the button and the reaction to a new prompt are not measured. */
const SKIP_MS = 400;
const STEP_MS = 40;
/** A long window is 0.68 s at 48 kHz; the first one is taken when it holds only this phase. */
const LONG_FFT = 32768;
const LONG_EVERY_MS = 650;
const LONG_FIRST_MS = 1150;

export type Phase = "quiet" | "speak";

export interface CheckRun {
  /** Null when cancelled */
  done: Promise<MicCheckInput | null>;
  cancel(): void;
}

/** Collect the sample windows of the two parts; the verdict is the engine's. */
export function runCheck(
  session: Session,
  onProgress: (phase: Phase, leftSeconds: number, share: number) => void,
): CheckRun {
  const { ctx, source, track } = session;
  const short = new Float32Array(session.analyser.fftSize);
  const longNode = ctx.createAnalyser();
  longNode.fftSize = LONG_FFT;
  source.connect(longNode);

  const settings = track.getSettings?.() ?? {};
  // Analysers mix down to mono, so each channel gets its own.
  const splitter = settings.channelCount === 2 ? ctx.createChannelSplitter(2) : null;
  const sides = splitter ? [ctx.createAnalyser(), ctx.createAnalyser()] : [];
  if (splitter) {
    source.connect(splitter);
    sides.forEach((node, i) => splitter.connect(node, i));
  }
  const sideData = sides.map((node) => new Float32Array(node.fftSize));

  const frames: Record<Phase, MicFrame[]> = { quiet: [], speak: [] };
  const pcm: Record<Phase, Float32Array[]> = { quiet: [], speak: [] };
  const channelVotes = new Map<ChannelState, number>();
  const startedAt = performance.now();
  let nextLong = LONG_FIRST_MS;
  let phase: Phase = "quiet";
  let timer = 0;
  let finish: (value: MicCheckInput | null) => void = () => {};

  const done = new Promise<MicCheckInput | null>((resolve) => {
    finish = (value) => {
      window.clearInterval(timer);
      try {
        source.disconnect(longNode);
        if (splitter) source.disconnect(splitter);
      } catch {
        // The graph was torn down with the microphone.
      }
      resolve(value);
    };
  });

  timer = window.setInterval(() => {
    const total = performance.now() - startedAt;
    if (total >= QUIET_MS + SPEAK_MS) {
      const best = [...channelVotes].sort((a, b) => b[1] - a[1])[0]?.[0];
      finish({
        quiet: frames.quiet,
        speech: frames.speak,
        quietPcm: pcm.quiet,
        speechPcm: pcm.speak,
        sampleRate: ctx.sampleRate,
        deviceRate: settings.sampleRate,
        channels: best,
      });
      return;
    }
    const now: Phase = total < QUIET_MS ? "quiet" : "speak";
    if (now !== phase) {
      phase = now;
      nextLong = LONG_FIRST_MS;
    }
    const inPhase = phase === "quiet" ? total : total - QUIET_MS;
    const length = phase === "quiet" ? QUIET_MS : SPEAK_MS;
    onProgress(phase, Math.ceil((length - inPhase) / 1000), total / (QUIET_MS + SPEAK_MS));
    if (inPhase < SKIP_MS) return;

    session.analyser.getFloatTimeDomainData(short);
    frames[phase].push(micFrame(short));
    if (inPhase >= nextLong) {
      const chunk = new Float32Array(LONG_FFT);
      longNode.getFloatTimeDomainData(chunk);
      pcm[phase].push(chunk);
      nextLong = inPhase + LONG_EVERY_MS;
    }
    if (phase === "speak" && sides.length === 2) {
      sides.forEach((node, i) => node.getFloatTimeDomainData(sideData[i]));
      const state = compareChannels(sideData[0], sideData[1]);
      if (state !== "silent") channelVotes.set(state, (channelVotes.get(state) ?? 0) + 1);
    }
  }, STEP_MS);

  return { done, cancel: () => finish(null) };
}
