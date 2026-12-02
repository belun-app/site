/**
 * Screen recording helpers: picks a supported MediaRecorder video type, builds the capture
 * constraints and recorder options for a quality preset, and formats the result.
 */

/** Candidate container/codec strings, best first, for MediaRecorder screen capture. */
export const VIDEO_MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=h264,opus",
  "video/webm",
  "video/mp4;codecs=h264,mp4a.40.2",
  "video/mp4",
] as const;

export type QualityPreset = "high" | "balanced" | "small";

export interface QualityOption {
  id: QualityPreset;
  /** Cap on the captured frame height; 0 means "whatever the screen gives". */
  maxHeight: number;
  frameRate: number;
  /** Target video bitrate in bits per second. */
  videoBitsPerSecond: number;
}

/** The three presets offered in the UI, from sharpest to smallest file. */
export const QUALITY_PRESETS: Record<QualityPreset, QualityOption> = {
  high: { id: "high", maxHeight: 1440, frameRate: 30, videoBitsPerSecond: 8_000_000 },
  balanced: { id: "balanced", maxHeight: 1080, frameRate: 30, videoBitsPerSecond: 4_000_000 },
  small: { id: "small", maxHeight: 720, frameRate: 15, videoBitsPerSecond: 1_500_000 },
};

export interface DisplayCaptureOptions {
  quality: QualityPreset;
  /** Capture the audio the tab or screen is playing, when the browser allows it. */
  systemAudio: boolean;
}

export interface DisplayCaptureConstraints {
  video: { frameRate: { ideal: number }; height: { ideal: number } };
  audio: boolean;
}

export interface RecorderOptions {
  mimeType?: string;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
}

export interface RecordingSummary {
  /** Length of the recording in milliseconds */
  durationMs: number;
  /** Human clock label, mm:ss or h:mm:ss */
  durationLabel: string;
  sizeBytes: number;
  /** Human size label, e.g. "14.2 MB" */
  sizeLabel: string;
  /** Short container/codec label, e.g. "WebM (VP9 + Opus)" */
  format: string;
  /** File extension without the dot, e.g. "webm" */
  extension: string;
  /** Average bitrate over the whole recording, in Mbit/s */
  bitrateMbps: number;
  /** Frame size label, e.g. "1920 × 1080", or "—" when unknown */
  resolutionLabel: string;
}

export interface RecordingInput {
  durationMs: number;
  sizeBytes: number;
  mimeType: string;
  width?: number;
  height?: number;
}

const EMPTY: RecordingSummary = {
  durationMs: 0,
  durationLabel: "0:00",
  sizeBytes: 0,
  sizeLabel: "0 B",
  format: "—",
  extension: "webm",
  bitrateMbps: 0,
  resolutionLabel: "—",
};

/** Build the stats block shown under a finished screen recording. */
export function summarizeRecording(input: RecordingInput): RecordingSummary {
  const durationMs = Number.isFinite(input?.durationMs) ? Math.max(0, input.durationMs) : 0;
  const sizeBytes = Number.isFinite(input?.sizeBytes) ? Math.max(0, input.sizeBytes) : 0;
  if (durationMs === 0 && sizeBytes === 0) return { ...EMPTY };

  const mimeType = input?.mimeType ?? "";
  const seconds = durationMs / 1000;
  const bitsPerSecond = seconds > 0 ? (sizeBytes * 8) / seconds : 0;

  return {
    durationMs,
    durationLabel: formatDuration(durationMs),
    sizeBytes,
    sizeLabel: formatBytes(sizeBytes),
    format: describeVideoMimeType(mimeType),
    extension: extensionForVideoMimeType(mimeType),
    bitrateMbps: Math.round((bitsPerSecond / 1_000_000) * 100) / 100,
    resolutionLabel: formatResolution(input?.width, input?.height),
  };
}

/**
 * Pick the first container/codec the browser will actually record.
 * Pass MediaRecorder.isTypeSupported; returns "" when nothing matches, which
 * tells MediaRecorder to fall back to its own default.
 */
export function pickVideoMimeType(isSupported?: (type: string) => boolean): string {
  if (typeof isSupported !== "function") return "";
  for (const candidate of VIDEO_MIME_CANDIDATES) {
    try {
      if (isSupported(candidate)) return candidate;
    } catch {
      // A browser that throws on an odd codec string simply loses that candidate.
    }
  }
  return "";
}

/** Turn a quality preset into the constraint object getDisplayMedia expects. */
export function buildDisplayConstraints(options: DisplayCaptureOptions): DisplayCaptureConstraints {
  const preset = resolveQuality(options?.quality);
  return {
    video: {
      frameRate: { ideal: preset.frameRate },
      height: { ideal: preset.maxHeight },
    },
    audio: options?.systemAudio === true,
  };
}

/** Bitrate settings for the MediaRecorder constructor, matched to the preset. */
export function buildRecorderOptions(
  quality: QualityPreset,
  mimeType: string,
  withAudio: boolean,
): RecorderOptions {
  const preset = resolveQuality(quality);
  const options: RecorderOptions = {
    videoBitsPerSecond: preset.videoBitsPerSecond,
    audioBitsPerSecond: withAudio ? 128_000 : 0,
  };
  if (mimeType) options.mimeType = mimeType;
  return options;
}

/** Fall back to the balanced preset for unknown or missing ids. */
export function resolveQuality(quality: QualityPreset | string | undefined): QualityOption {
  const key = (quality ?? "") as QualityPreset;
  return QUALITY_PRESETS[key] ?? QUALITY_PRESETS.balanced;
}

/**
 * Rough size of a recording before you make it — the number people actually
 * want when deciding whether a 20-minute demo will fit in an email.
 */
export function estimateSizeBytes(quality: QualityPreset, seconds: number, withAudio: boolean) {
  const preset = resolveQuality(quality);
  const duration = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const bits = (preset.videoBitsPerSecond + (withAudio ? 128_000 : 0)) * duration;
  return Math.round(bits / 8);
}

/** Format milliseconds as mm:ss, or h:mm:ss once the hour mark is passed. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** Format a byte count with one decimal place from KB upwards. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

/** "1920 × 1080", or "—" when the track never reported a frame size. */
export function formatResolution(width?: number, height?: number): string {
  const w = Number.isFinite(width) ? Math.round(width as number) : 0;
  const h = Number.isFinite(height) ? Math.round(height as number) : 0;
  if (w <= 0 || h <= 0) return "—";
  return `${w} × ${h}`;
}

/** Turn a MediaRecorder mime type into a short human label. */
export function describeVideoMimeType(mimeType: string): string {
  const type = (mimeType || "").toLowerCase();
  if (!type) return "—";

  const video = type.includes("vp9")
    ? "VP9"
    : type.includes("vp8")
      ? "VP8"
      : type.includes("av01")
        ? "AV1"
        : type.includes("h264") || type.includes("avc1")
          ? "H.264"
          : "";
  const audio = type.includes("opus")
    ? "Opus"
    : type.includes("mp4a") || type.includes("aac")
      ? "AAC"
      : "";
  const container = type.includes("webm") ? "WebM" : type.includes("mp4") ? "MP4" : "Video";

  const codecs = [video, audio].filter(Boolean).join(" + ");
  return codecs ? `${container} (${codecs})` : container;
}

/** File extension matching a MediaRecorder mime type. */
export function extensionForVideoMimeType(mimeType: string): string {
  const type = (mimeType || "").toLowerCase();
  if (type.includes("mp4")) return "mp4";
  if (type.includes("matroska") || type.includes("mkv")) return "mkv";
  return "webm";
}

/** Timestamped download name, e.g. screen-recording-2026-09-18-14-07-32.webm */
export function recordingFileName(
  date: Date,
  extension: string,
  prefix = "screen-recording",
): string {
  const valid = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(0);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = [
    valid.getFullYear(),
    pad(valid.getMonth() + 1),
    pad(valid.getDate()),
    pad(valid.getHours()),
    pad(valid.getMinutes()),
    pad(valid.getSeconds()),
  ];
  const ext = (extension || "webm").replace(/^\./, "");
  return `${prefix}-${stamp[0]}-${stamp[1]}-${stamp[2]}-${stamp[3]}-${stamp[4]}-${stamp[5]}.${ext}`;
}
