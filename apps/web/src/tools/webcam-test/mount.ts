import {
  type AudioLevelResult,
  analyzeAudioLevel,
  classifyAudioLevel,
} from "@belun/tool-engines/system/microphone-test";
import {
  CHECK_LIMITS,
  FPS_BANDS,
  type FrameStats,
  type NoiseBand,
  SCAN_SIZES,
  type ScanResult,
  type WebcamCheck,
  type WebcamInfoResult,
  type WebcamIssue,
  analyzeFrame,
  analyzeVideoStream,
  browserFamily,
  checkWebcam,
  classifyCameraError,
  classifyLight,
  classifyNoise,
  frameDifference,
  largestSmoothSize,
  measureFrameRate,
  measureNoise,
  measureSharpness,
} from "@belun/tool-engines/system/webcam-test";
import { bindCopy } from "../../lib/copy";
import {
  createAudioContext,
  listDevices,
  onPageLeave,
  stopStream,
  unlockAudio,
} from "../../lib/media";
import { formatNumber, formatPercent } from "../../lib/num";
import { callProfile, callSupported, startCallPreview } from "./call";
import { type ControlLabels, createControlPanel } from "./controls";
import { createSavedReadings } from "./saved";

/** Length of the test clip. */
const RECORD_SECONDS = 10;
/** How often the picture is measured. */
const SAMPLE_MS = 400;
/** Samples taken before the first verdict: about three seconds, so auto exposure settles. */
const MIN_SAMPLES = CHECK_LIMITS.frozenFrames + 1;
/** Samples averaged for the verdict. */
const FRAME_WINDOW = 5;
/** The focus meter compares with the sharpest frame of this many samples (15 s). */
const FOCUS_WINDOW = Math.round(15_000 / SAMPLE_MS);
/** A live camera that shows nothing for this long has no picture. */
const NO_FRAMES_MS = 3000;
/** The microphone is called silent after this long without a sound. */
const MIC_SILENT_MS = 4000;
/** One resolution of the scan may take this long to switch. */
const SCAN_STEP_MS = 4000;
/** A working size then settles for this long and is counted for that long. */
const SCAN_SETTLE_MS = 500;
const SCAN_COUNT_MS = 1000;
const THUMB = { width: 64, height: 36 };
/** Side of the crop the focus meter reads; taken from the middle at half its native size. */
const FOCUS_SIDE = 160;
/** Strip of native pixels near the top of the frame (usually the wall) the noise meter reads. */
const NOISE_STRIP = { width: 320, height: 64 };

const DEFAULT_LABELS = {
  unsupported: "Your browser does not support camera access.",
  insecure: "Browsers give the camera only to HTTPS pages. Open this page over https://.",
  waiting: "Waiting for camera permission…",
  blocked: "Camera access was blocked. Allow it in the browser's site permissions and retry.",
  dismissed: "The camera prompt was closed without an answer. Press Start and allow access.",
  blockedSystem:
    "The operating system does not let this browser use the camera. Allow it in the system privacy settings.",
  notFound: "No camera was found. Plug one in or check that it is enabled.",
  busy: "The camera is busy in another app. Close it and try again.",
  failed: "Could not access the camera. Check your device and try again.",
  live: "The camera is on. Look at the picture, the verdict under it and the readings.",
  device: "Camera",
  stopped: "Test stopped. The camera and its indicator light should now be off.",
  ended: "The camera disconnected or another app took it. Press Start to test again.",
  hidden:
    "The test stopped while the tab was in the background, so the camera is off. Press Start to continue.",
  snapshotReady: "Snapshot taken — download it below or take another one.",
  mp: "MP",
  fps: "fps",
  checkWait: "Checking the picture…",
  checkOk: "The camera is fine: the picture is live, bright enough and steady.",
  checkWarn: "The camera works, but the picture can be better:",
  checkFail: "The camera is on, but the picture is wrong:",
  issues: {
    noFrames: "No frames arrive. Another app holds the camera, or it needs reconnecting.",
    black: "The frame is black. Open the shutter, then close other apps that use the camera.",
    flat: "The frame is one flat colour. The lens is covered or a virtual camera is selected.",
    frozen: "The picture does not change at all. It is a still image or the camera has hung.",
    slowDark: "{fps} fps and little light: the camera lengthens its exposure. Turn on a lamp.",
    slowMode: "The camera itself offers {reported} fps in this mode. Pick a lower resolution.",
    slow: "{fps} fps instead of {reported}. Close heavy tabs and plug the camera in directly.",
    dark: "Too dark. Put a lamp in front of you.",
    bright: "Overexposed. Move the light away from the lens or your face.",
    backlit: "The background is brighter than you. Turn away from the window.",
    lowRes: "Low resolution ({resolution}). Check that the right camera and mode are selected.",
  } as Record<WebcamIssue, string>,
  light: {
    none: "Black",
    dark: "Dark",
    dim: "Dim",
    good: "Good",
    bright: "Too bright",
  },
  noise: { low: "Low", visible: "Visible", strong: "Strong" } as Record<NoiseBand["id"], string>,
  micStart: "Check microphone",
  micStop: "Turn microphone off",
  micWaiting: "Waiting for microphone permission…",
  micSpeak: "Say something.",
  micSilent: "No sound. The microphone is muted, or another device is selected in the system.",
  micBlocked: "Microphone access was blocked.",
  micNotFound: "No microphone was found.",
  micFailed: "Could not open the microphone. Another app may hold it.",
  micEnded: "The microphone was disconnected.",
  micLevels: {
    clipping: "Clipping. Lower the input volume.",
    silent: "Silence.",
    "very-quiet": "Very quiet. Move closer or raise the input volume.",
    quiet: "Quiet but audible.",
    good: "You can be heard well.",
    loud: "Loud, close to clipping.",
  } as Record<ReturnType<typeof classifyAudioLevel>, string>,
  recording: "Stop recording ({left} s)",
  recordUnsupported: "Recording is not supported in this browser.",
  recordReady: "The clip is ready: play it below.",
  recordSilent: "The clip is ready. It has no sound, because there is no microphone access.",
  scanning: "Checking {n} of {total}…",
  scanDone: "{n} of {total} standard sizes work. The largest is {max}.",
  scanNone: "The camera refused every standard size.",
  scanYes: "yes",
  scanNo: "no",
  scanFps: "{measured} fps measured, {reported} promised",
  scanFpsOnly: "{measured} fps measured",
  scanPromised: "{reported} fps promised",
  scanBest: "Largest smooth size: {best} at {fps} fps.",
  scanNoBest: "None of them reached {full} fps. Turn on a lamp and scan again.",
  scanSlowCamera: "The camera itself promises no more than {fps} fps in any size.",
  scanScaled: "This browser may scale frames itself, so smaller sizes are not always camera modes.",
  callStarting: "Connecting the preview…",
  callReading: "{size}, {fps} fps, {mbps} Mbit/s.",
  callCpu:
    "This computer cannot encode that much and lowers the quality. Close heavy apps or pick a smaller size.",
  callDrops:
    "The stream drops frames: the camera gives {camera} fps. Too few bits for this picture, or a busy processor.",
  callOk: "The computer keeps up.",
  callFailed: "The browser could not start the call preview.",
  controls: {
    names: {
      brightness: "Brightness",
      contrast: "Contrast",
      saturation: "Saturation",
      sharpness: "Sharpness",
      exposureCompensation: "Exposure compensation",
      exposureTime: "Exposure time",
      colorTemperature: "Colour temperature",
      focusDistance: "Focus distance",
      zoom: "Zoom",
      exposureMode: "Automatic exposure",
      whiteBalanceMode: "Automatic white balance",
      focusMode: "Autofocus",
      torch: "Torch",
    },
    failed: "The camera refused this value.",
  } as ControlLabels,
  savedRemove: "Remove this reading",
  report: {
    title: "Webcam test",
    camera: "Camera",
    resolution: "Resolution",
    max: "Driver maximum",
    fps: "Frames per second",
    measured: "measured",
    reported: "reported",
    light: "Light",
    noise: "Noise",
    verdict: "Verdict",
    scan: "Sizes that work",
    mic: "Microphone",
  },
};

type Labels = typeof DEFAULT_LABELS;

/** Page labels over the defaults, one level deep. */
function readLabels(json: string | undefined): Labels {
  try {
    const page = JSON.parse(json ?? "{}") as Partial<Labels>;
    return {
      ...DEFAULT_LABELS,
      ...page,
      issues: { ...DEFAULT_LABELS.issues, ...page.issues },
      light: { ...DEFAULT_LABELS.light, ...page.light },
      noise: { ...DEFAULT_LABELS.noise, ...page.noise },
      micLevels: { ...DEFAULT_LABELS.micLevels, ...page.micLevels },
      controls: {
        failed: page.controls?.failed ?? DEFAULT_LABELS.controls.failed,
        names: { ...DEFAULT_LABELS.controls.names, ...page.controls?.names },
      },
      report: { ...DEFAULT_LABELS.report, ...page.report },
    };
  } catch {
    return DEFAULT_LABELS;
  }
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}

/** A canvas that is only read back. */
function readingContext(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", { willReadFrequently: true });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

/** Resolution asked for: "1080" (default) or "max" (up to 4K). */
const QUALITY: Record<string, { width: number; height: number }> = {
  "1080": { width: 1920, height: 1080 },
  max: { width: 3840, height: 2160 },
};

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  const labels = readLabels(container.dataset.labels);

  const startBtn = get<HTMLButtonElement>("data-btn-start");
  const stopBtn = get<HTMLButtonElement>("data-btn-stop");
  const snapshotBtn = get<HTMLButtonElement>("data-btn-snapshot");
  const statusEl = get("data-status");
  const panel = get("data-panel");
  const video = container.querySelector<HTMLVideoElement>("[data-video]") as VideoWithFrameCallback;
  const cameraWrap = get("data-camera-wrap");
  const cameraSel = get<HTMLSelectElement>("data-camera");
  const qualitySel = get<HTMLSelectElement>("data-quality");
  const mirrorBox = get<HTMLInputElement>("data-mirror");
  const deviceEl = get("data-device");
  const resolutionEl = get("data-resolution");
  const labelEl = get("data-resolution-label");
  const ratioEl = get("data-ratio");
  const megapixelsEl = get("data-megapixels");
  const reportedFpsEl = get("data-reported-fps");
  const measuredFpsEl = get("data-measured-fps");
  const snapshotWrap = get("data-snapshot-wrap");
  const snapshotCanvas = container.querySelector<HTMLCanvasElement>("[data-snapshot]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download]");
  // Optional blocks: a page without them keeps the plain preview.
  const helpEl = get("data-help");
  const checkEl = get("data-check");
  const checkTitle = get("data-check-title");
  const checkList = get("data-check-list");
  const lightEl = get("data-light");
  const focusEl = get("data-focus");
  const maxEl = get("data-max");
  const videoWrap = get("data-video-wrap");
  const gridBox = get<HTMLInputElement>("data-grid");
  const gridOverlay = get("data-grid-overlay");
  const fullscreenBtn = get<HTMLButtonElement>("data-btn-fullscreen");
  const micBtn = get<HTMLButtonElement>("data-btn-mic");
  const micRow = get("data-mic-row");
  const micMeter = get("data-mic-meter");
  const micText = get("data-mic-text");
  const recordBtn = get<HTMLButtonElement>("data-btn-record");
  const recordWrap = get("data-record-wrap");
  const recordVideo = container.querySelector<HTMLVideoElement>("[data-record-video]");
  const recordLink = container.querySelector<HTMLAnchorElement>("[data-record-download]");
  const scanBtn = get<HTMLButtonElement>("data-btn-scan");
  const scanWrap = get("data-scan-wrap");
  const scanText = get("data-scan-text");
  const scanList = get("data-scan-list");
  const scanBest = get("data-scan-best");
  const noiseEl = get("data-noise");
  const callSel = get<HTMLSelectElement>("data-call");
  const callWrap = get("data-call-wrap");
  const callVideo = container.querySelector<HTMLVideoElement>("[data-call-video]");
  const callText = get("data-call-text");
  const saveBtn = get<HTMLButtonElement>("data-btn-save");
  if (!startBtn || !stopBtn || !statusEl || !panel || !video) return;

  let stream: MediaStream | null = null;
  let frameTimes: number[] = [];
  /**
   * Bumped on every start and stop. A frame callback from an earlier session sees a
   * different number and ends its chain, so a restart never counts frames twice.
   */
  let session = 0;
  /**
   * Bumped by every start() and stop(): a getUserMedia that resolves after Stop (or
   * after a newer request) belongs to an old request, so its stream is stopped at once.
   */
  let requestId = 0;
  /** A getUserMedia request is pending (first start or a restart with new settings). */
  let starting = false;
  let frameHandle = 0;
  let rafHandle = 0;
  let lastReadingAt = 0;
  /** When the last frame arrived and since when frames are expected (performance.now()). */
  let lastFrameAt = 0;
  let watchedSince = 0;
  /** Browsers slow down frames of a video scrolled out of view: no verdict from those. */
  let inView = true;
  let info: WebcamInfoResult = analyzeVideoStream({ width: 0, height: 0 });

  // Picture check
  const thumb = checkEl ? readingContext(THUMB.width, THUMB.height) : null;
  const focusCrop = focusEl ? readingContext(FOCUS_SIDE, FOCUS_SIDE) : null;
  let sampleTimer = 0;
  let frames: FrameStats[] = [];
  let changes: number[] = [];
  let focusReadings: number[] = [];
  let lastThumb: Uint8ClampedArray | null = null;
  let check: WebcamCheck | null = null;
  /** The verdict of the previous sample: shown once two samples in a row agree. */
  let pendingCheck = "";
  let shownCheck = "";

  // Microphone and test clip
  let micStream: MediaStream | null = null;
  let micContext: AudioContext | null = null;
  let micRaf = 0;
  /** Bumped when the microphone is asked for or released: late answers are dropped. */
  let micRequest = 0;
  let micVerdict = "";
  let recorder: MediaRecorder | null = null;
  /** A record click is waiting for the microphone permission. */
  let recordPending = false;
  let recordTimer = 0;
  let clipUrl = "";
  const recordIdleText = recordBtn?.textContent?.trim() ?? "";

  // Resolution scan
  let scanning = false;
  let scanned: ScanResult[] = [];

  // Noise: frames a sample apart, read at native size
  const noiseStrip = noiseEl ? readingContext(NOISE_STRIP.width, NOISE_STRIP.height) : null;
  let lastStrip: Uint8ClampedArray | null = null;
  let noiseReadings: number[] = [];

  // Call preview
  let stopCallPreview: (() => void) | null = null;

  const controlPanel = createControlPanel(
    {
      wrap: get("data-controls-wrap"),
      list: get("data-controls"),
      reset: get("data-controls-reset"),
      note: get("data-controls-note"),
    },
    labels.controls,
    updateInfo,
  );
  const saved = createSavedReadings(
    { wrap: get("data-saved-wrap"), body: get("data-saved-body") },
    { remove: labels.savedRemove },
  );

  const setStatus = (text: string) => {
    statusEl.textContent = text;
  };

  const tiles = [
    deviceEl,
    resolutionEl,
    labelEl,
    ratioEl,
    megapixelsEl,
    reportedFpsEl,
    measuredFpsEl,
    lightEl,
    focusEl,
    noiseEl,
    maxEl,
  ];

  function updateInfo(): void {
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    const settings = track.getSettings();
    info = analyzeVideoStream({
      width: settings.width ?? video.videoWidth,
      height: settings.height ?? video.videoHeight,
      reportedFrameRate: settings.frameRate,
    });

    if (deviceEl) deviceEl.textContent = track.label || labels.device;
    if (resolutionEl) resolutionEl.textContent = info.resolution || "—";
    if (labelEl) labelEl.textContent = info.resolutionLabel || "—";
    if (ratioEl) ratioEl.textContent = info.aspectRatio || "—";
    if (megapixelsEl)
      megapixelsEl.textContent = info.megapixels
        ? `${formatNumber(info.megapixels, { maxDecimals: info.megapixels < 0.1 ? 2 : 1 })} ${labels.mp}`
        : "—";
    if (reportedFpsEl)
      reportedFpsEl.textContent = info.frameRate
        ? formatNumber(info.frameRate, { maxDecimals: 1 })
        : "—";
  }

  /** Frames from before a break (another size, out of view) say nothing about the rate now. */
  function restartWatch(): void {
    frameTimes = [];
    watchedSince = performance.now();
  }

  // ---- Picture check ----

  /** Frame rate right now; 0 when frames have stopped coming. */
  function currentFps(): number {
    if (!lastFrameAt || performance.now() - lastFrameAt > NO_FRAMES_MS) return 0;
    return measureFrameRate(frameTimes);
  }

  function resetCheck(): void {
    frames = [];
    changes = [];
    focusReadings = [];
    noiseReadings = [];
    lastStrip = null;
    lastThumb = null;
    check = null;
    pendingCheck = "";
    shownCheck = "";
    if (checkEl) {
      checkEl.dataset.state = "wait";
      if (checkTitle) checkTitle.textContent = labels.checkWait;
      checkList?.replaceChildren();
    }
  }

  function issueText(issue: WebcamIssue): string {
    return fill(labels.issues[issue], {
      fps: formatNumber(currentFps(), { maxDecimals: 0 }),
      reported: info.frameRate ? formatNumber(info.frameRate, { maxDecimals: 0 }) : "30",
      resolution: info.resolution,
    });
  }

  function showCheck(next: WebcamCheck): void {
    const key = `${next.state}:${next.issues.join()}`;
    const steady = key === pendingCheck;
    pendingCheck = key;
    if (!steady || key === shownCheck || !checkEl || !checkTitle || !checkList) return;
    shownCheck = key;
    check = next;
    checkEl.dataset.state = next.state;
    checkTitle.textContent =
      next.state === "ok"
        ? labels.checkOk
        : next.state === "warn"
          ? labels.checkWarn
          : labels.checkFail;
    checkList.replaceChildren(
      ...next.issues.map((issue) => {
        const item = document.createElement("li");
        item.dataset.issue = issue;
        item.textContent = issueText(issue);
        return item;
      }),
    );
  }

  /** Read the light of the whole frame and the sharpness of its middle. */
  function readFrame(): void {
    if (!thumb || video.readyState < 2 || !video.videoWidth) return;
    thumb.drawImage(video, 0, 0, THUMB.width, THUMB.height);
    const data = thumb.getImageData(0, 0, THUMB.width, THUMB.height).data;
    const stats = analyzeFrame(data, THUMB.width, THUMB.height);
    if (!stats) return;
    frames.push(stats);
    frames = frames.slice(-FRAME_WINDOW);
    if (lastThumb) changes.push(frameDifference(lastThumb, data));
    changes = changes.slice(-CHECK_LIMITS.frozenFrames);
    lastThumb = data;
    if (lightEl)
      lightEl.textContent = `${labels.light[classifyLight(stats.brightness)]} (${formatPercent(stats.brightness, { maxDecimals: 0 })})`;

    readNoise();
    if (!focusCrop || !focusEl) return;
    const side = Math.min(FOCUS_SIDE * 2, video.videoWidth, video.videoHeight);
    focusCrop.drawImage(
      video,
      (video.videoWidth - side) / 2,
      (video.videoHeight - side) / 2,
      side,
      side,
      0,
      0,
      FOCUS_SIDE,
      FOCUS_SIDE,
    );
    const crop = focusCrop.getImageData(0, 0, FOCUS_SIDE, FOCUS_SIDE).data;
    // Variance grows with the square of contrast: the root reads as "how crisp".
    focusReadings.push(Math.sqrt(measureSharpness(crop, FOCUS_SIDE, FOCUS_SIDE)));
    focusReadings = focusReadings.slice(-FOCUS_WINDOW);
    const best = Math.max(...focusReadings);
    const latest = focusReadings[focusReadings.length - 1];
    focusEl.textContent = best > 0 ? formatPercent((latest / best) * 100, { maxDecimals: 0 }) : "—";
  }

  /** Noise of the top of the frame: the median of the last readings, so one cough does not show. */
  function readNoise(): void {
    if (!noiseStrip || !noiseEl) return;
    const { width, height } = NOISE_STRIP;
    if (video.videoWidth < width || video.videoHeight < height * 2) return;
    noiseStrip.drawImage(
      video,
      Math.round((video.videoWidth - width) / 2),
      Math.round(video.videoHeight / 20),
      width,
      height,
      0,
      0,
      width,
      height,
    );
    const strip = noiseStrip.getImageData(0, 0, width, height).data;
    const noise = lastStrip ? measureNoise(lastStrip, strip, width, height) : null;
    lastStrip = strip;
    // Exactly nothing is the same frame twice, not a camera without noise.
    if (noise === null || noise === 0) return;
    noiseReadings.push(noise);
    noiseReadings = noiseReadings.slice(-FRAME_WINDOW);
    const median = [...noiseReadings].sort((a, b) => a - b)[Math.floor(noiseReadings.length / 2)];
    noiseEl.textContent = `${labels.noise[classifyNoise(median)]} (${formatPercent(median, { maxDecimals: 1 })})`;
  }

  function sample(): void {
    if (!stream || scanning || !inView) return;
    readFrame();
    const waited = performance.now() - watchedSince > NO_FRAMES_MS + 1000;
    if (frameTimes.length < 10 && !waited) return;
    // Nothing to measure at all is a verdict too, once the camera had time to start.
    if (changes.length < MIN_SAMPLES - 1 && !(waited && currentFps() === 0)) return;
    showCheck(
      checkWebcam({
        frames,
        changes,
        fps: currentFps(),
        reportedFps: info.frameRate,
        width: video.videoWidth,
        height: video.videoHeight,
      }),
    );
  }

  function recordFrame(now: number): void {
    frameTimes.push(now);
    lastFrameAt = now;
    if (frameTimes.length > 60) frameTimes = frameTimes.slice(-60);
    // Redraw the reading about twice a second, not on every frame.
    if (measuredFpsEl && frameTimes.length >= 10 && now - lastReadingAt >= 400) {
      lastReadingAt = now;
      const fps = measureFrameRate(frameTimes);
      measuredFpsEl.textContent = fps ? formatNumber(fps, { maxDecimals: 1 }) : "—";
    }
  }

  function watchFrames(): void {
    const mine = session;
    if (typeof video.requestVideoFrameCallback === "function") {
      const onFrame = (now: number): void => {
        if (mine !== session) return;
        recordFrame(now);
        frameHandle = video.requestVideoFrameCallback?.(onFrame) ?? 0;
      };
      frameHandle = video.requestVideoFrameCallback(onFrame);
      return;
    }
    // Firefox before 132 and old WebViews: count changes of the decoded frame counter
    // (or of currentTime) once per animation frame.
    const quality = () =>
      video.getVideoPlaybackQuality?.().totalVideoFrames ?? Math.round(video.currentTime * 1000);
    let last = quality();
    const tick = (now: number): void => {
      if (mine !== session) return;
      const current = quality();
      if (current !== last) {
        last = current;
        recordFrame(now);
      }
      rafHandle = requestAnimationFrame(tick);
    };
    rafHandle = requestAnimationFrame(tick);
  }

  function stopWatching(): void {
    session++;
    if (frameHandle) video.cancelVideoFrameCallback?.(frameHandle);
    if (rafHandle) cancelAnimationFrame(rafHandle);
    frameHandle = 0;
    rafHandle = 0;
    frameTimes = [];
    lastFrameAt = 0;
  }

  async function refreshCameras(): Promise<void> {
    if (!cameraSel) return;
    const cams = await listDevices("videoinput");
    const current = stream?.getVideoTracks()[0]?.getSettings().deviceId ?? cameraSel.value;
    cameraSel.replaceChildren(
      ...cams.map((cam, i) => {
        const opt = document.createElement("option");
        opt.value = cam.deviceId;
        opt.textContent = cam.label || `${labels.device} ${i + 1}`;
        return opt;
      }),
    );
    if (current && cams.some((c) => c.deviceId === current)) cameraSel.value = current;
    if (maxEl) {
      // The capabilities of the open track stop at its current mode; the device knows them all.
      const device = cams.find((c) => c.deviceId === current) as InputDeviceInfo | undefined;
      const caps = device?.getCapabilities?.() ?? {};
      const max = { width: caps.width?.max ?? 0, height: caps.height?.max ?? 0 };
      maxEl.textContent = analyzeVideoStream(max).resolution || "—";
    }
    // A list of one is not a choice.
    if (cameraWrap) cameraWrap.hidden = cams.length < 2;
  }

  function constraints(): MediaStreamConstraints {
    const size = QUALITY[qualitySel?.value ?? "1080"] ?? QUALITY["1080"];
    const video: MediaTrackConstraints = {
      width: { ideal: size.width },
      height: { ideal: size.height },
    };
    if (cameraSel?.value && cameraWrap && !cameraWrap.hidden)
      video.deviceId = { exact: cameraSel.value };
    return { video, audio: false };
  }

  /** Which permission steps to show under an error; the page marks them up. */
  function showHelp(code: string): void {
    if (!helpEl) return;
    const family = browserFamily(navigator.userAgent, navigator.maxTouchPoints);
    let any = false;
    for (const block of helpEl.querySelectorAll<HTMLElement>("[data-help-code]")) {
      block.hidden = !(block.dataset.helpCode ?? "").split(" ").includes(code);
      if (!block.hidden) any = true;
    }
    for (const line of helpEl.querySelectorAll<HTMLElement>("[data-help-browser]"))
      line.hidden = !(line.dataset.helpBrowser ?? "").split(" ").includes(family);
    helpEl.hidden = !any;
  }

  // ---- Microphone ----

  function setMicText(text: string): void {
    micVerdict = text;
    if (micText && micText.textContent !== text) micText.textContent = text;
  }

  function releaseMic(message = ""): void {
    micRequest++;
    cancelAnimationFrame(micRaf);
    stopStream(micStream);
    micStream = null;
    void micContext?.close().catch(() => {});
    micContext = null;
    if (micMeter) micMeter.style.width = "0%";
    if (micBtn) micBtn.textContent = labels.micStart;
    setMicText(message);
    if (micRow) micRow.hidden = message === "";
  }

  /** Open the microphone next to the camera. Resolves to whether it is on. */
  async function startMic(): Promise<boolean> {
    if (!micRow) return false;
    const id = ++micRequest;
    micRow.hidden = false;
    setMicText(labels.micWaiting);
    // Created inside the click, or iOS keeps it silent.
    const context = createAudioContext();
    unlockAudio(context);
    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      void context?.close().catch(() => {});
      if (id !== micRequest) return false;
      const code = classifyCameraError(err instanceof DOMException ? err.name : "");
      releaseMic(
        code === "blocked"
          ? labels.micBlocked
          : code === "notFound"
            ? labels.micNotFound
            : labels.micFailed,
      );
      return false;
    }
    if (id !== micRequest || !stream) {
      stopStream(next);
      void context?.close().catch(() => {});
      return false;
    }
    micStream = next;
    micContext = context;
    if (micBtn) micBtn.textContent = labels.micStop;
    setMicText(labels.micSpeak);
    next.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (micStream === next) releaseMic(labels.micEnded);
    });
    try {
      if (!context) throw new Error("no AudioContext");
      watchMic(context, next);
    } catch {
      releaseMic(labels.micFailed);
      return false;
    }
    return true;
  }

  function watchMic(context: AudioContext, source: MediaStream): void {
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(source).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const since = performance.now();
    let heardAt = 0;
    let textAt = since;
    let loudest: AudioLevelResult | null = null;
    const tick = (): void => {
      if (micStream !== source) return;
      analyser.getFloatTimeDomainData(samples);
      const level = analyzeAudioLevel(samples);
      const now = performance.now();
      if (micMeter) {
        micMeter.style.width = `${level.percent}%`;
        micMeter.classList.toggle("bg-red-500", level.clipping);
        micMeter.classList.toggle("bg-emerald-500", !level.clipping);
      }
      if (level.active) heardAt = now;
      if (!loudest || level.percent > loudest.percent) loudest = level;
      // The wording follows the loudest moment of each second, not every frame.
      if (now - textAt >= 1000) {
        if (loudest.active) setMicText(labels.micLevels[classifyAudioLevel(loudest)]);
        else if (now - (heardAt || since) >= MIC_SILENT_MS)
          setMicText(heardAt ? labels.micSpeak : labels.micSilent);
        textAt = now;
        loudest = null;
      }
      micRaf = requestAnimationFrame(tick);
    };
    micRaf = requestAnimationFrame(tick);
  }

  // ---- Test clip ----

  /** Drop a clip that is being recorded (camera closed or changed). */
  function cancelRecording(): void {
    window.clearInterval(recordTimer);
    recordTimer = 0;
    if (recorder) {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder = null;
    }
    recordPending = false;
    if (recordBtn) recordBtn.textContent = recordIdleText;
  }

  function newRecorder(source: MediaStream): MediaRecorder | null {
    if (typeof MediaRecorder === "undefined") return null;
    const type = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/webm;codecs=vp8,opus",
      "video/mp4",
    ]
      .filter((t) => MediaRecorder.isTypeSupported?.(t))
      .at(0);
    try {
      return new MediaRecorder(source, type ? { mimeType: type } : undefined);
    } catch {
      return null;
    }
  }

  async function record(): Promise<void> {
    if (!stream || !recordBtn || scanning || recordPending) return;
    if (recorder) {
      // A second press ends the clip early and keeps it.
      if (recorder.state !== "inactive") recorder.stop();
      return;
    }
    const id = requestId;
    if (!micStream) {
      recordPending = true;
      await startMic();
      if (id !== requestId) return; // Stopped or reopened meanwhile; release() cleaned up.
      recordPending = false;
      if (!stream) return;
    }
    const audio = micStream?.getAudioTracks() ?? [];
    const rec = newRecorder(new MediaStream([...stream.getVideoTracks(), ...audio]));
    if (!rec) {
      setStatus(labels.recordUnsupported);
      return;
    }
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      window.clearInterval(recordTimer);
      recordTimer = 0;
      recorder = null;
      recordBtn.textContent = recordIdleText;
      if (clipUrl) URL.revokeObjectURL(clipUrl);
      const type = rec.mimeType || chunks[0]?.type || "video/webm";
      clipUrl = URL.createObjectURL(new Blob(chunks, { type }));
      if (recordVideo) recordVideo.src = clipUrl;
      if (recordLink) {
        recordLink.href = clipUrl;
        recordLink.download = `webcam-test.${/mp4/.test(type) ? "mp4" : "webm"}`;
      }
      recordWrap?.classList.remove("hidden");
      recordWrap?.scrollIntoView({ block: "nearest" });
      setStatus(audio.length ? labels.recordReady : labels.recordSilent);
    };
    const endsAt = performance.now() + RECORD_SECONDS * 1000;
    const showLeft = (): void => {
      const left = Math.max(1, Math.ceil((endsAt - performance.now()) / 1000));
      recordBtn.textContent = fill(labels.recording, { left });
    };
    recorder = rec;
    try {
      rec.start();
    } catch {
      cancelRecording();
      setStatus(labels.recordUnsupported);
      return;
    }
    showLeft();
    recordTimer = window.setInterval(() => {
      if (performance.now() < endsAt) showLeft();
      else if (rec.state !== "inactive") rec.stop();
    }, 200);
  }

  // ---- Resolution scan ----

  function setScanning(on: boolean): void {
    scanning = on;
    for (const el of [cameraSel, qualitySel, snapshotBtn, recordBtn, scanBtn, callSel, saveBtn])
      if (el) el.disabled = on;
    controlPanel.lock(on);
  }

  function sizeLabel(size: { width: number; height: number }): string {
    const described = analyzeVideoStream(size);
    return `${described.resolution} (${described.resolutionLabel})`;
  }

  /** Frames per second of the size just set; 0 when the preview cannot be watched. */
  async function countFrames(): Promise<number> {
    const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
    await wait(SCAN_SETTLE_MS);
    frameTimes = [];
    const from = performance.now();
    await wait(SCAN_COUNT_MS);
    // A hidden or scrolled-away video is throttled: no number is better than a wrong one.
    if (!inView || performance.now() - from > SCAN_COUNT_MS * 1.5) return 0;
    return measureFrameRate(frameTimes);
  }

  function scanRates(result: ScanResult): string {
    const whole = (n: number) => formatNumber(n, { maxDecimals: 0 });
    const values = { measured: whole(result.measured), reported: whole(result.reported) };
    if (result.measured) return fill(result.reported ? labels.scanFps : labels.scanFpsOnly, values);
    return result.reported ? fill(labels.scanPromised, values) : "";
  }

  /** Ask the open camera for each standard size and count what it really gives there. */
  async function scan(): Promise<void> {
    const track = stream?.getVideoTracks()[0];
    if (!track?.applyConstraints || scanning || recorder || recordPending) return;
    const id = requestId;
    const canRefuseScaling =
      "resizeMode" in (navigator.mediaDevices.getSupportedConstraints?.() ?? {});
    const restore = constraints().video as MediaTrackConstraints;
    endCall();
    setScanning(true);
    scanned = [];
    if (scanBest) scanBest.textContent = "";
    scanList?.replaceChildren();
    scanWrap?.classList.remove("hidden");

    for (const [i, size] of SCAN_SIZES.entries()) {
      if (scanText)
        scanText.textContent = fill(labels.scanning, { n: i + 1, total: SCAN_SIZES.length });
      let ok = false;
      let measured = 0;
      let reported = 0;
      try {
        const wanted: MediaTrackConstraints & { resizeMode?: ConstrainDOMString } = {
          width: { exact: size.width },
          height: { exact: size.height },
          // Without a wish Chrome picks 30 and a 60 fps mode stays unseen.
          frameRate: { ideal: 60 },
        };
        // Without this Chrome crops and scales, and every smaller size "works".
        if (canRefuseScaling) wanted.resizeMode = { exact: "none" };
        await withTimeout(track.applyConstraints(wanted), SCAN_STEP_MS);
        const got = track.getSettings();
        // A phone held upright reports the same mode with the sides swapped.
        ok =
          (got.width === size.width && got.height === size.height) ||
          (got.width === size.height && got.height === size.width);
        reported = got.frameRate ?? 0;
        if (ok) measured = await countFrames();
      } catch {
        ok = false;
      }
      if (id !== requestId) return; // Stopped or reopened: stop() reset the controls.
      const result: ScanResult = { ...size, ok, measured, reported };
      scanned.push(result);
      const item = document.createElement("li");
      item.dataset.size = `${size.width}x${size.height}`;
      item.dataset.ok = String(ok);
      const parts = [sizeLabel(size), ok ? labels.scanYes : labels.scanNo];
      if (ok) parts.push(scanRates(result));
      item.textContent = parts.filter(Boolean).join(" · ");
      scanList?.append(item);
    }

    await withTimeout(track.applyConstraints(restore), SCAN_STEP_MS).catch(() => undefined);
    if (id !== requestId) return;
    const working = scanned.filter((s) => s.ok);
    const largest = working.at(-1);
    if (scanText) {
      const done = largest
        ? fill(labels.scanDone, {
            n: working.length,
            total: SCAN_SIZES.length,
            max: sizeLabel(largest),
          })
        : labels.scanNone;
      scanText.textContent = canRefuseScaling ? done : `${done} ${labels.scanScaled}`;
    }
    if (scanBest && working.some((w) => w.measured)) {
      const best = largestSmoothSize(scanned);
      const promised = Math.max(...working.map((w) => w.reported));
      scanBest.textContent = best
        ? fill(labels.scanBest, {
            best: sizeLabel(best),
            fps: formatNumber(best.measured, { maxDecimals: 0 }),
          })
        : promised > 0 && promised < FPS_BANDS[0].min
          ? fill(labels.scanSlowCamera, { fps: formatNumber(promised, { maxDecimals: 0 }) })
          : fill(labels.scanNoBest, { full: FPS_BANDS[0].min });
    }
    setScanning(false);
    // Frames from the other sizes say nothing about the current one.
    resetCheck();
    restartWatch();
    updateInfo();
  }

  // ---- Call preview ----

  function closeCallPreview(): void {
    stopCallPreview?.();
    stopCallPreview = null;
    callWrap?.classList.add("hidden");
  }

  /** Close the preview and say so in the list. */
  function endCall(): void {
    closeCallPreview();
    if (callSel) callSel.value = "";
  }

  function openCallPreview(): void {
    closeCallPreview();
    const profile = callProfile(callSel?.value ?? "");
    const track = stream?.getVideoTracks()[0];
    if (!profile || !track || !callVideo || !callWrap) return;
    const say = (text: string) => {
      if (callText && callText.textContent !== text) callText.textContent = text;
    };
    callWrap.classList.remove("hidden");
    say(labels.callStarting);
    if (!callSupported()) {
      say(labels.callFailed);
      return;
    }
    stopCallPreview = startCallPreview(track, callVideo, profile, {
      onReading: (r) => {
        const whole = (n: number) => formatNumber(n, { maxDecimals: 0 });
        const reading = fill(labels.callReading, {
          size: `${r.width} × ${r.height}`,
          fps: whole(r.fps),
          mbps: formatNumber(r.kbps / 1000, { maxDecimals: 2 }),
        });
        const drops = r.fps < r.cameraFps * CHECK_LIMITS.fpsDrop;
        const note = r.cpuLimited
          ? labels.callCpu
          : drops
            ? fill(labels.callDrops, { camera: whole(r.cameraFps) })
            : labels.callOk;
        say(`${reading} ${note}`);
      },
      onFail: () => say(labels.callFailed),
    });
    callWrap.scrollIntoView({ block: "nearest" });
  }

  // ---- Saved readings ----

  function saveReading(): void {
    if (!stream || scanning) return;
    const value = (el: HTMLElement | null) => el?.textContent?.trim() || "—";
    let picture = "";
    if (video.videoWidth) {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = Math.round((256 * video.videoHeight) / video.videoWidth);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      picture = canvas.toDataURL("image/jpeg", 0.85);
    }
    saved.add({
      picture,
      camera: value(deviceEl),
      resolution: info.resolution || "—",
      fps: value(measuredFpsEl),
      light: value(lightEl),
      noise: value(noiseEl),
      verdict: [value(checkTitle), ...(check?.issues.map(issueText) ?? [])].join(" "),
    });
  }

  // ---- Report ----

  function reportText(): string {
    if (!stream) return "";
    const r = labels.report;
    const number = (el: HTMLElement | null) => el?.textContent?.trim() || "—";
    const lines = [
      `${r.title}: ${location.origin}${location.pathname}`,
      `${r.camera}: ${number(deviceEl)}`,
      `${r.resolution}: ${info.resolution} (${info.resolutionLabel}, ${info.aspectRatio})`,
      `${r.max}: ${number(maxEl)}`,
      `${r.fps}: ${r.measured} ${number(measuredFpsEl)}, ${r.reported} ${number(reportedFpsEl)}`,
      `${r.light}: ${number(lightEl)}`,
    ];
    if (noiseEl) lines.push(`${r.noise}: ${number(noiseEl)}`);
    if (check)
      lines.push(`${r.verdict}: ${[number(checkTitle), ...check.issues.map(issueText)].join(" ")}`);
    const working = scanned.filter((s) => s.ok);
    if (scanned.length)
      lines.push(
        `${r.scan}: ${working.map((s) => `${s.width}×${s.height}${s.measured ? ` (${formatNumber(s.measured, { maxDecimals: 0 })} ${labels.fps})` : ""}`).join(", ") || "—"}`,
      );
    if (micVerdict) lines.push(`${r.mic}: ${micVerdict}`);
    lines.push(navigator.userAgent);
    return lines.join("\n");
  }

  function release(): void {
    cancelRecording();
    endCall();
    controlPanel.hide();
    window.clearInterval(sampleTimer);
    sampleTimer = 0;
    stopWatching();
    stopStream(stream);
    stream = null;
    video.srcObject = null;
  }

  async function start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus(window.isSecureContext ? labels.unsupported : labels.insecure);
      return;
    }
    const id = ++requestId;
    starting = true;
    startBtn.disabled = true;
    setScanning(false);
    setStatus(labels.waiting);
    showHelp("");
    for (const tile of tiles) if (tile) tile.textContent = "—";

    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia(constraints());
    } catch (err) {
      if (id !== requestId) return; // Stopped or superseded meanwhile.
      const code =
        err instanceof DOMException
          ? classifyCameraError(err.name, err.message)
          : err instanceof Error
            ? classifyCameraError(err.name) // OverconstrainedError is not a DOMException everywhere
            : "failed";
      // stop(): a failed restart (another camera or resolution) must not leave the live view up.
      stop(labels[code]);
      showHelp(code);
      return;
    }
    if (id !== requestId) {
      // Stop was pressed (or a newer request made) while the browser was asking.
      stopStream(next);
      return;
    }
    starting = false;

    release();
    stream = next;
    const track = stream.getVideoTracks()[0];
    // Unplugged, taken by another app, or permission revoked mid-test.
    track?.addEventListener("ended", () => {
      if (stream?.getVideoTracks()[0] !== track) return;
      stop(labels.ended);
    });

    video.srcObject = stream;
    video.addEventListener("loadedmetadata", updateInfo, { once: true });
    // A camera that sends no frames never starts playing: open the view anyway, so the
    // check can say so and Stop is within reach.
    await withTimeout(video.play(), 1500).catch(() => undefined);
    if (id !== requestId) return; // Stopped while the video was starting.
    updateInfo();
    watchFrames();
    scanned = [];
    scanWrap?.classList.add("hidden");
    resetCheck();
    restartWatch();
    if (checkEl) sampleTimer = window.setInterval(sample, SAMPLE_MS);
    if (track) controlPanel.show(track);

    // A disabled button may have dropped the focus to the body already.
    const hadFocus =
      document.activeElement === startBtn || document.activeElement === document.body;
    panel.classList.remove("hidden");
    startBtn.classList.add("hidden");
    stopBtn.classList.remove("hidden");
    startBtn.disabled = false;
    // Start just disappeared under the keyboard focus: move it to Stop.
    if (hadFocus) stopBtn.focus({ preventScroll: true });
    setStatus(labels.live);
    // On a short screen the preview opens below the fold: bring it up, or Start looks dead.
    checkEl?.scrollIntoView({ block: "nearest" });
    void refreshCameras();
  }

  function stop(message = labels.stopped): void {
    requestId++;
    starting = false;
    startBtn.disabled = false;
    release();
    releaseMic();
    setScanning(false);
    if (videoWrap && document.fullscreenElement === videoWrap)
      void document.exitFullscreen().catch(() => undefined);
    stopBtn.classList.add("hidden");
    startBtn.classList.remove("hidden");
    panel.classList.add("hidden");
    setStatus(message);
  }

  function applyMirror(): void {
    video.classList.toggle("-scale-x-100", Boolean(mirrorBox?.checked));
  }

  function applyGrid(): void {
    if (gridOverlay) gridOverlay.hidden = !gridBox?.checked;
  }

  type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

  function fullscreen(): void {
    if (videoWrap?.requestFullscreen) void videoWrap.requestFullscreen().catch(() => undefined);
    else (video as PhoneVideo).webkitEnterFullscreen?.(); // iPhone: the video only
  }

  function snapshot(): void {
    if (!stream || !snapshotCanvas || !video.videoWidth) return;
    snapshotCanvas.width = video.videoWidth;
    snapshotCanvas.height = video.videoHeight;
    const ctx = snapshotCanvas.getContext("2d");
    if (!ctx) return;
    // The snapshot looks like the preview: mirrored when the preview is.
    if (mirrorBox?.checked) {
      ctx.translate(snapshotCanvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (downloadLink) {
      downloadLink.href = snapshotCanvas.toDataURL("image/png");
      downloadLink.download = "webcam-snapshot.png";
    }
    snapshotWrap?.classList.remove("hidden");
    setStatus(labels.snapshotReady);
  }

  startBtn.addEventListener("click", start);
  stopBtn.addEventListener("click", () => stop());
  snapshotBtn?.addEventListener("click", snapshot);
  mirrorBox?.addEventListener("change", applyMirror);
  gridBox?.addEventListener("change", applyGrid);
  fullscreenBtn?.addEventListener("click", fullscreen);
  micBtn?.addEventListener("click", () => {
    if (micStream) releaseMic();
    else void startMic();
  });
  recordBtn?.addEventListener("click", () => void record());
  scanBtn?.addEventListener("click", () => void scan());
  callSel?.addEventListener("change", openCallPreview);
  saveBtn?.addEventListener("click", saveReading);
  bindCopy(get("data-btn-report"), reportText);
  // Another camera or resolution while live: reopen the stream with it.
  for (const sel of [cameraSel, qualitySel])
    sel?.addEventListener("change", () => {
      if (!stream && !starting) return;
      // Free the current camera first: some drivers refuse a second open of the same device.
      release();
      void start();
    });
  navigator.mediaDevices?.addEventListener?.("devicechange", () => {
    if (stream) void refreshCameras();
  });

  // Release the camera (and its light) when the tab is hidden or the page is left.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && stream) stop(labels.hidden);
  });
  onPageLeave(() => {
    if (stream || starting) stop();
  });

  if (checkEl && typeof IntersectionObserver !== "undefined")
    new IntersectionObserver(([entry]) => {
      const visible = entry.isIntersecting;
      if (visible && !inView) restartWatch();
      inView = visible;
    }).observe(video);

  applyMirror();
  applyGrid();
}
