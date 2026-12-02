import type {
  MicIssue,
  NoiseBand,
  SnrBand,
  classifyAudioLevel,
} from "@belun/tool-engines/system/microphone-test";

/** Texts of the microphone test, written by components/MicTestTool.astro as JSON in the page. */
export interface Strings {
  unsupported: string;
  insecure: string;
  waiting: string;
  blocked: string;
  dismissed: string;
  blockedSystem: string;
  notFound: string;
  busy: string;
  failed: string;
  live: string;
  device: string;
  disconnected: string;
  levelClipping: string;
  levelSilent: string;
  levelVeryQuiet: string;
  levelQuiet: string;
  levelGood: string;
  levelLoud: string;
  stoppedNoSignal: string;
  stoppedQuiet: string;
  stoppedGood: string;
  stoppedClipping: string;
  recordUnsupported: string;
  recording: string;
  seconds: string;
  recordIdle: string;
  recordAgain: string;
  recordReady: string;
  on: string;
  off: string;
  hz: string;
  channels: string;
  settingsEc: string;
  settingsNs: string;
  settingsAgc: string;
  zoom: string;
  clipFiltered: string;
  clipRaw: string;
  clipMixed: string;
  clipLevels: string;
  clipEmpty: string;
  clipPlayer: string;
  download: string;
  downloadWav: string;
  remove: string;
  comparing: string;
  compareReady: string;
  checkQuiet: string;
  checkSpeak: string;
  checkLeft: string;
  checkOk: string;
  checkWarn: string;
  checkFail: string;
  checkStopped: string;
  issues: Record<MicIssue, string>;
  noise: Record<NoiseBand, string>;
  snr: Record<SnrBand, string>;
  notMeasured: string;
  reachTop: string;
  reachCut: string;
  hearOn: string;
  hearOff: string;
  hearLive: string;
  hearDelayed: string;
  hearLatency: string;
  hearHowl: string;
  speakerPlaying: string;
  speakerHeard: string;
  speakerNotHeard: string;
  channelStates: Record<"identical" | "left" | "right" | "stereo", string>;
  report: {
    title: string;
    mic: string;
    processing: string;
    verdict: string;
    noise: string;
    speech: string;
    peak: string;
    snr: string;
    reach: string;
  };
}

export type LevelId = ReturnType<typeof classifyAudioLevel>;

/** Put values in place of `{name}`. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}
