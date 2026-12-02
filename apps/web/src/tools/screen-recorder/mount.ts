import {
  type QualityPreset,
  buildDisplayConstraints,
  buildRecorderOptions,
  estimateSizeBytes,
  extensionForVideoMimeType,
  formatDuration,
  pickVideoMimeType,
  recordingFileName,
  summarizeRecording,
} from "@belun/tool-engines/media/screen-recorder";
import { formatBytes } from "../../lib/bytes";
import { formatNumber } from "../../lib/num";

const DEFAULT_LABELS = {
  unsupported:
    "This browser cannot capture the screen. Use the latest Chrome, Edge, Firefox, or Opera on a desktop computer.",
  idle: "Choose what to record, then press Start recording and pick a screen, window, or tab.",
  waiting: "Waiting for you to choose what to share…",
  cancelled: "Sharing was cancelled. Press Start recording to pick a source again.",
  blocked: "Screen capture was blocked. Allow it in the site permissions and try again.",
  failed:
    "Could not start the capture. Try a different source and check the browser is up to date.",
  micBlocked: "Recording started without the microphone — access to it was blocked.",
  recording: "Recording…",
  paused: "Paused — press Resume to continue the same file.",
  ready: "Recording finished. Play it back below, then download the file.",
  ended: "The source stopped sharing, so the recording was saved.",
  pause: "Pause",
  resume: "Resume",
  source: "Screen",
  perMinute: "per minute",
};

type Labels = typeof DEFAULT_LABELS;

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const startBtn = get<HTMLButtonElement>("data-btn-start");
  const pauseBtn = get<HTMLButtonElement>("data-btn-pause");
  const stopBtn = get<HTMLButtonElement>("data-btn-stop");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");
  const downloadBtn = get<HTMLButtonElement>("data-btn-download");
  const qualitySelect = get<HTMLSelectElement>("data-quality");
  const micToggle = get<HTMLInputElement>("data-mic");
  const systemAudioToggle = get<HTMLInputElement>("data-system-audio");
  const statusEl = get("data-status");
  const timerEl = get("data-timer");
  const sourceEl = get("data-source");
  const estimateEl = get("data-estimate");
  const optionsPanel = get("data-options");
  const resultPanel = get("data-result");
  const previewWrap = get("data-preview-wrap");
  const preview = container.querySelector<HTMLVideoElement>("[data-preview]");
  const playback = container.querySelector<HTMLVideoElement>("[data-playback]");
  const stats = {
    duration: get("data-stat-duration"),
    size: get("data-stat-size"),
    format: get("data-stat-format"),
    resolution: get("data-stat-resolution"),
    bitrate: get("data-stat-bitrate"),
  };

  if (!startBtn || !stopBtn || !statusEl || !timerEl) return;

  const canRecord =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function" &&
    typeof MediaRecorder !== "undefined";

  const currentQuality = () => (qualitySelect?.value || "balanced") as QualityPreset;
  const wantsMic = () => micToggle?.checked === true;
  const wantsSystemAudio = () => systemAudioToggle?.checked === true;

  function refreshEstimate(): void {
    if (!estimateEl) return;
    const bytes = estimateSizeBytes(currentQuality(), 60, wantsMic() || wantsSystemAudio());
    estimateEl.textContent = `≈ ${formatBytes(bytes)} ${labels.perMinute}`;
  }

  if (!canRecord) {
    statusEl.textContent = labels.unsupported;
    startBtn.disabled = true;
    refreshEstimate();
    return;
  }

  let displayStream: MediaStream | null = null;
  let micStream: MediaStream | null = null;
  let mixedStream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let blob: Blob | null = null;
  let objectUrl = "";
  let startedAt = 0;
  let elapsedBeforePause = 0;
  let timerId = 0;
  let frameWidth = 0;
  let frameHeight = 0;

  const setStatus = (text: string) => {
    statusEl.textContent = text;
  };

  const elapsedMs = () =>
    recorder?.state === "recording"
      ? elapsedBeforePause + (performance.now() - startedAt)
      : elapsedBeforePause;

  function startTimer(): void {
    window.clearInterval(timerId);
    timerId = window.setInterval(() => {
      if (timerEl) timerEl.textContent = formatDuration(elapsedMs());
    }, 200);
  }

  function releaseStreams(): void {
    for (const track of displayStream?.getTracks() ?? []) track.stop();
    for (const track of micStream?.getTracks() ?? []) track.stop();
    displayStream = null;
    micStream = null;
    mixedStream = null;
    audioContext?.close();
    audioContext = null;
    if (preview) preview.srcObject = null;
    previewWrap?.classList.add("hidden");
  }

  /**
   * getDisplayMedia hands back at most one audio track (system audio), and the
   * microphone arrives on a separate stream. Web Audio is the only way to get
   * both into a single recorded track.
   */
  function combineStreams(display: MediaStream, mic: MediaStream | null): MediaStream {
    const videoTrack = display.getVideoTracks()[0];
    const displayAudio = display.getAudioTracks();
    const micAudio = mic?.getAudioTracks() ?? [];

    if (displayAudio.length === 0 && micAudio.length === 0) {
      return new MediaStream([videoTrack]);
    }
    if (displayAudio.length === 0) {
      return new MediaStream([videoTrack, ...micAudio]);
    }
    if (micAudio.length === 0) {
      return new MediaStream([videoTrack, ...displayAudio]);
    }

    try {
      audioContext = new AudioContext();
      const destination = audioContext.createMediaStreamDestination();
      audioContext.createMediaStreamSource(new MediaStream(displayAudio)).connect(destination);
      audioContext.createMediaStreamSource(new MediaStream(micAudio)).connect(destination);
      return new MediaStream([videoTrack, ...destination.stream.getAudioTracks()]);
    } catch {
      // No mixing available — the screen's own audio is the more useful of the two.
      return new MediaStream([videoTrack, ...displayAudio]);
    }
  }

  function showResult(): void {
    if (!blob) return;
    const summary = summarizeRecording({
      durationMs: elapsedBeforePause,
      sizeBytes: blob.size,
      mimeType: blob.type,
      width: frameWidth,
      height: frameHeight,
    });

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob);
    if (playback) playback.src = objectUrl;

    if (stats.duration) stats.duration.textContent = summary.durationLabel;
    if (stats.size) stats.size.textContent = formatBytes(summary.sizeBytes);
    if (stats.format) stats.format.textContent = summary.format;
    if (stats.resolution) stats.resolution.textContent = summary.resolutionLabel;
    if (stats.bitrate)
      stats.bitrate.textContent = `${formatNumber(summary.bitrateMbps, { maxDecimals: 1 })} Mbps`;

    resultPanel?.classList.remove("hidden");
  }

  async function start(): Promise<void> {
    startBtn.disabled = true;
    setStatus(labels.waiting);

    const constraints = buildDisplayConstraints({
      quality: currentQuality(),
      systemAudio: wantsSystemAudio(),
    });

    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia(
        constraints as unknown as DisplayMediaStreamOptions,
      );
    } catch (err) {
      startBtn.disabled = false;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError") setStatus(labels.cancelled);
      else if (name === "SecurityError") setStatus(labels.blocked);
      else setStatus(labels.failed);
      return;
    }

    let micFailed = false;
    if (wantsMic()) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch {
        micStream = null;
        micFailed = true;
      }
    }

    mixedStream = combineStreams(displayStream, micStream);
    const hasAudio = mixedStream.getAudioTracks().length > 0;

    const mimeType = pickVideoMimeType(
      typeof MediaRecorder.isTypeSupported === "function"
        ? (type) => MediaRecorder.isTypeSupported(type)
        : undefined,
    );

    try {
      recorder = new MediaRecorder(
        mixedStream,
        buildRecorderOptions(currentQuality(), mimeType, hasAudio) as MediaRecorderOptions,
      );
    } catch {
      recorder = new MediaRecorder(mixedStream);
    }

    chunks = [];
    blob = null;
    elapsedBeforePause = 0;
    resultPanel?.classList.add("hidden");

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      blob = new Blob(chunks, { type: recorder?.mimeType || "video/webm" });
      releaseStreams();
      showResult();
    };

    const videoTrack = displayStream.getVideoTracks()[0];
    const settings = videoTrack?.getSettings?.() ?? {};
    frameWidth = settings.width ?? 0;
    frameHeight = settings.height ?? 0;
    if (sourceEl) sourceEl.textContent = videoTrack?.label || labels.source;

    // The browser's own "Stop sharing" bar ends the track without touching our UI.
    if (videoTrack) {
      videoTrack.addEventListener("ended", () => {
        if (recorder && recorder.state !== "inactive") {
          stop();
          setStatus(labels.ended);
        }
      });
    }

    if (preview) {
      preview.srcObject = displayStream;
      preview.play().catch(() => {
        /* autoplay refusal only costs the live preview, not the recording */
      });
      previewWrap?.classList.remove("hidden");
    }

    recorder.start(1000);
    startedAt = performance.now();
    startTimer();

    startBtn.disabled = false;
    startBtn.classList.add("hidden");
    pauseBtn?.classList.remove("hidden");
    stopBtn.classList.remove("hidden");
    resetBtn?.classList.add("hidden");
    optionsPanel?.classList.add("opacity-50", "pointer-events-none");
    setStatus(micFailed ? labels.micBlocked : labels.recording);
  }

  function togglePause(): void {
    if (!recorder || !pauseBtn) return;
    if (recorder.state === "recording") {
      recorder.pause();
      elapsedBeforePause += performance.now() - startedAt;
      pauseBtn.textContent = labels.resume;
      setStatus(labels.paused);
    } else if (recorder.state === "paused") {
      recorder.resume();
      startedAt = performance.now();
      pauseBtn.textContent = labels.pause;
      setStatus(labels.recording);
    }
    if (timerEl) timerEl.textContent = formatDuration(elapsedMs());
  }

  function stop(): void {
    if (!recorder || recorder.state === "inactive") return;
    if (recorder.state === "recording") elapsedBeforePause += performance.now() - startedAt;
    recorder.stop();
    window.clearInterval(timerId);
    if (timerEl) timerEl.textContent = formatDuration(elapsedBeforePause);

    stopBtn.classList.add("hidden");
    pauseBtn?.classList.add("hidden");
    if (pauseBtn) pauseBtn.textContent = labels.pause;
    startBtn.classList.remove("hidden");
    resetBtn?.classList.remove("hidden");
    optionsPanel?.classList.remove("opacity-50", "pointer-events-none");
    setStatus(labels.ready);
  }

  function reset(): void {
    blob = null;
    chunks = [];
    elapsedBeforePause = 0;
    frameWidth = 0;
    frameHeight = 0;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = "";
    if (playback) playback.removeAttribute("src");
    if (timerEl) timerEl.textContent = "0:00";
    if (sourceEl) sourceEl.textContent = "—";
    resultPanel?.classList.add("hidden");
    resetBtn?.classList.add("hidden");
    setStatus(labels.idle);
  }

  function download(): void {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = recordingFileName(new Date(), extensionForVideoMimeType(blob.type));
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  startBtn.addEventListener("click", start);
  pauseBtn?.addEventListener("click", togglePause);
  stopBtn.addEventListener("click", stop);
  resetBtn?.addEventListener("click", reset);
  downloadBtn?.addEventListener("click", download);
  qualitySelect?.addEventListener("change", refreshEstimate);
  micToggle?.addEventListener("change", refreshEstimate);
  systemAudioToggle?.addEventListener("change", refreshEstimate);
  window.addEventListener("beforeunload", releaseStreams);

  refreshEstimate();
  setStatus(labels.idle);
}
