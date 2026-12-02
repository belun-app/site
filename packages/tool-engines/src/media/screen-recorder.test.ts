import { describe, expect, it } from "vitest";
import {
  QUALITY_PRESETS,
  buildDisplayConstraints,
  buildRecorderOptions,
  describeVideoMimeType,
  estimateSizeBytes,
  extensionForVideoMimeType,
  formatBytes,
  formatDuration,
  formatResolution,
  pickVideoMimeType,
  recordingFileName,
  resolveQuality,
  summarizeRecording,
} from "./screen-recorder.js";

// getDisplayMedia and MediaRecorder are mount-only; presets, constraints, stats and
// names are pure.

describe("summarizeRecording", () => {
  it("builds the stats block (hand-computed bitrate)", () => {
    // 30 000 000 B over 60 s: 30e6·8/60 = 4 Mbit/s; 30e6 / 1024² = 28.61 MB
    expect(
      summarizeRecording({
        durationMs: 60000,
        sizeBytes: 30_000_000,
        mimeType: "video/webm;codecs=vp9,opus",
        width: 1920,
        height: 1080,
      }),
    ).toEqual({
      durationMs: 60000,
      durationLabel: "1:00",
      sizeBytes: 30_000_000,
      sizeLabel: "28.6 MB",
      format: "WebM (VP9 + Opus)",
      extension: "webm",
      bitrateMbps: 4,
      resolutionLabel: "1920 × 1080",
    });
  });

  it("returns the empty summary for nothing recorded", () => {
    expect(summarizeRecording({ durationMs: 0, sizeBytes: 0, mimeType: "video/mp4" })).toEqual({
      durationMs: 0,
      durationLabel: "0:00",
      sizeBytes: 0,
      sizeLabel: "0 B",
      format: "—",
      extension: "webm",
      bitrateMbps: 0,
      resolutionLabel: "—",
    });
  });

  it("handles a size without a duration and an unknown frame size", () => {
    const r = summarizeRecording({
      durationMs: Number.NaN,
      sizeBytes: 2048,
      mimeType: "video/mp4",
    });
    expect(r).toMatchObject({ bitrateMbps: 0, extension: "mp4", resolutionLabel: "—" });
  });
});

describe("presets and constraints", () => {
  it("falls back to balanced for unknown quality ids", () => {
    expect(resolveQuality("ultra")).toBe(QUALITY_PRESETS.balanced);
    expect(resolveQuality(undefined)).toBe(QUALITY_PRESETS.balanced);
    expect(resolveQuality("small").frameRate).toBe(15);
  });

  it("builds getDisplayMedia constraints", () => {
    expect(buildDisplayConstraints({ quality: "small", systemAudio: true })).toEqual({
      video: { frameRate: { ideal: 15 }, height: { ideal: 720 } },
      audio: true,
    });
    expect(
      buildDisplayConstraints({ quality: "high", systemAudio: "yes" as unknown as boolean }).audio,
    ).toBe(false);
  });

  it("builds MediaRecorder options, omitting an empty mime type", () => {
    expect(buildRecorderOptions("high", "", false)).toEqual({
      videoBitsPerSecond: 8_000_000,
      audioBitsPerSecond: 0,
    });
    expect(buildRecorderOptions("small", "video/webm", true)).toEqual({
      mimeType: "video/webm",
      videoBitsPerSecond: 1_500_000,
      audioBitsPerSecond: 128_000,
    });
  });

  it("estimates file size from bitrate", () => {
    // (4 000 000 + 128 000) bit/s · 60 s / 8 = 30 960 000 B
    expect(estimateSizeBytes("balanced", 60, true)).toBe(30_960_000);
    // 1.5 Mbit/s · 10 s / 8 = 1 875 000 B
    expect(estimateSizeBytes("small", 10, false)).toBe(1_875_000);
    expect(estimateSizeBytes("high", Number.NaN, true)).toBe(0);
    expect(estimateSizeBytes("high", -5, true)).toBe(0);
  });
});

describe("pickVideoMimeType", () => {
  it("returns the first supported candidate and tolerates throwing probes", () => {
    expect(pickVideoMimeType((t) => t.startsWith("video/mp4"))).toBe(
      "video/mp4;codecs=h264,mp4a.40.2",
    );
    expect(
      pickVideoMimeType((t) => {
        if (t.includes("vp9")) throw new Error("nope");
        return true;
      }),
    ).toBe("video/webm;codecs=vp8,opus");
    expect(pickVideoMimeType(() => false)).toBe("");
    expect(pickVideoMimeType()).toBe("");
  });
});

describe("labels", () => {
  it.each([
    ["video/webm;codecs=vp9,opus", "WebM (VP9 + Opus)", "webm"],
    ["video/webm;codecs=vp8", "WebM (VP8)", "webm"],
    ["video/webm;codecs=av01", "WebM (AV1)", "webm"],
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "MP4 (H.264 + AAC)", "mp4"],
    ["video/webm", "WebM", "webm"],
    ["video/x-matroska;codecs=avc1", "Video (H.264)", "mkv"],
    ["", "—", "webm"],
  ])("%s -> %s / .%s", (mime, label, ext) => {
    expect(describeVideoMimeType(mime)).toBe(label);
    expect(extensionForVideoMimeType(mime)).toBe(ext);
  });

  it("formats resolution, duration and bytes", () => {
    expect(formatResolution(1919.6, 1080.4)).toBe("1920 × 1080");
    expect(formatResolution(0, 1080)).toBe("—");
    expect(formatResolution()).toBe("—");
    expect(formatDuration(3_600_000)).toBe("1:00:00");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024 ** 3)).toBe("1.0 GB");
  });

  it("names downloads with a local timestamp", () => {
    const d = new Date(2026, 8, 18, 14, 7, 32);
    expect(recordingFileName(d, "mp4")).toBe("screen-recording-2026-09-18-14-07-32.mp4");
    expect(recordingFileName(d, "")).toBe("screen-recording-2026-09-18-14-07-32.webm");
  });
});
