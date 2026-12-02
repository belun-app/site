import {
  computeWaveformPeaks,
  encodeWav,
  extensionForMimeType,
  formatDuration,
  pickAudioMimeType,
  recordingFileName,
  summarizeRecording,
} from "@belun/tool-engines/media/voice-recorder";
import { formatBytes } from "../../lib/bytes";
import { formatInt } from "../../lib/num";

const DEFAULT_LABELS = {
  unsupported: "This browser cannot record audio. Try the latest Chrome, Edge, Firefox, or Safari.",
  idle: "Press Record and allow microphone access when your browser asks.",
  waiting: "Waiting for microphone permission…",
  blocked: "Microphone access was blocked. Allow it in the site permissions and try again.",
  notFound: "No microphone was found. Plug one in or check that it is enabled.",
  busy: "The microphone is busy in another app. Close it and try again.",
  failed: "Could not start recording. Check your microphone and try again.",
  recording: "Recording…",
  paused: "Paused — press Resume to continue the same file.",
  ready: "Recording finished. Play it back below, then download WebM or WAV.",
  encoding: "Converting to WAV…",
  encodeFailed: "WAV conversion failed in this browser. The original file still downloads fine.",
  pause: "Pause",
  resume: "Resume",
  device: "Microphone",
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

  const recordBtn = get<HTMLButtonElement>("data-btn-record");
  const pauseBtn = get<HTMLButtonElement>("data-btn-pause");
  const stopBtn = get<HTMLButtonElement>("data-btn-stop");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");
  const webmBtn = get<HTMLButtonElement>("data-btn-webm");
  const wavBtn = get<HTMLButtonElement>("data-btn-wav");
  const statusEl = get("data-status");
  const timerEl = get("data-timer");
  const deviceEl = get("data-device");
  const resultPanel = get("data-result");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-waveform]");
  const playback = container.querySelector<HTMLAudioElement>("[data-playback]");
  const stats = {
    duration: get("data-stat-duration"),
    size: get("data-stat-size"),
    format: get("data-stat-format"),
    bitrate: get("data-stat-bitrate"),
  };

  if (!recordBtn || !stopBtn || !statusEl || !timerEl) return;

  const canRecord =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined";

  if (!canRecord) {
    statusEl.textContent = labels.unsupported;
    recordBtn.disabled = true;
    return;
  }

  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let frame: Float32Array | null = null;
  let rafId = 0;
  let chunks: Blob[] = [];
  let history: number[] = [];
  let blob: Blob | null = null;
  let objectUrl = "";
  let startedAt = 0;
  let elapsedBeforePause = 0;
  let timerId = 0;

  const setStatus = (text: string) => {
    statusEl.textContent = text;
  };

  const elapsedMs = () =>
    recorder?.state === "recording"
      ? elapsedBeforePause + (performance.now() - startedAt)
      : elapsedBeforePause;

  function paintWaveform(): void {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const dark = document.documentElement.classList.contains("dark");
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = dark ? "#a1a1aa" : "#3f3f46";

    const barWidth = Math.max(2 * dpr, width / 160);
    const gap = Math.max(dpr, barWidth * 0.35);
    const slots = Math.max(1, Math.floor(width / (barWidth + gap)));
    const visible = history.slice(-slots);
    const middle = height / 2;

    for (let i = 0; i < visible.length; i++) {
      const amplitude = Math.max(0.02, visible[i]);
      const barHeight = amplitude * height * 0.9;
      ctx.fillRect(i * (barWidth + gap), middle - barHeight / 2, barWidth, barHeight);
    }
  }

  function tick(): void {
    if (analyser && frame && recorder?.state === "recording") {
      analyser.getFloatTimeDomainData(frame);
      const [peak] = computeWaveformPeaks(frame, 1);
      history.push(peak);
      if (history.length > 4000) history = history.slice(-2000);
    }
    paintWaveform();
    rafId = requestAnimationFrame(tick);
  }

  function startTimer(): void {
    window.clearInterval(timerId);
    timerId = window.setInterval(() => {
      if (timerEl) timerEl.textContent = formatDuration(elapsedMs());
    }, 200);
  }

  function releaseStream(): void {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    audioContext?.close();
    audioContext = null;
    analyser = null;
    frame = null;
  }

  function showResult(): void {
    if (!blob) return;
    const summary = summarizeRecording({
      durationMs: elapsedBeforePause,
      sizeBytes: blob.size,
      mimeType: blob.type,
    });

    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob);
    if (playback) playback.src = objectUrl;

    if (stats.duration) stats.duration.textContent = summary.durationLabel;
    if (stats.size) stats.size.textContent = formatBytes(summary.sizeBytes);
    if (stats.format) stats.format.textContent = summary.format;
    if (stats.bitrate) stats.bitrate.textContent = `${formatInt(summary.bitrateKbps)} kbps`;

    resultPanel?.classList.remove("hidden");
    setStatus(labels.ready);
  }

  async function start(): Promise<void> {
    recordBtn.disabled = true;
    setStatus(labels.waiting);

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      recordBtn.disabled = false;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setStatus(labels.blocked);
      else if (name === "NotFoundError" || name === "OverconstrainedError")
        setStatus(labels.notFound);
      else if (name === "NotReadableError") setStatus(labels.busy);
      else setStatus(labels.failed);
      return;
    }

    const mimeType = pickAudioMimeType(
      typeof MediaRecorder.isTypeSupported === "function"
        ? (type) => MediaRecorder.isTypeSupported(type)
        : undefined,
    );

    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    chunks = [];
    history = [];
    blob = null;
    elapsedBeforePause = 0;
    resultPanel?.classList.add("hidden");

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
      releaseStream();
      showResult();
    };

    audioContext = new AudioContext();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.2;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    frame = new Float32Array(analyser.fftSize);

    const track = stream.getAudioTracks()[0];
    if (deviceEl) deviceEl.textContent = track?.label || labels.device;

    recorder.start(250);
    startedAt = performance.now();
    startTimer();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);

    recordBtn.disabled = false;
    recordBtn.classList.add("hidden");
    pauseBtn?.classList.remove("hidden");
    stopBtn.classList.remove("hidden");
    resetBtn?.classList.add("hidden");
    setStatus(labels.recording);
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
    cancelAnimationFrame(rafId);
    if (timerEl) timerEl.textContent = formatDuration(elapsedBeforePause);

    stopBtn.classList.add("hidden");
    pauseBtn?.classList.add("hidden");
    if (pauseBtn) pauseBtn.textContent = labels.pause;
    recordBtn.classList.remove("hidden");
    resetBtn?.classList.remove("hidden");
  }

  function reset(): void {
    blob = null;
    chunks = [];
    history = [];
    elapsedBeforePause = 0;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = "";
    if (playback) playback.removeAttribute("src");
    if (timerEl) timerEl.textContent = "0:00";
    resultPanel?.classList.add("hidden");
    resetBtn?.classList.add("hidden");
    paintWaveform();
    setStatus(labels.idle);
  }

  function download(data: Blob, extension: string): void {
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = recordingFileName(new Date(), extension);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadWav(): Promise<void> {
    if (!blob || !wavBtn) return;
    wavBtn.disabled = true;
    setStatus(labels.encoding);
    try {
      const buffer = await blob.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buffer);
      const channels: Float32Array[] = [];
      for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i));
      const wav = encodeWav(channels, decoded.sampleRate);
      await ctx.close();
      download(new Blob([wav], { type: "audio/wav" }), "wav");
      setStatus(labels.ready);
    } catch {
      setStatus(labels.encodeFailed);
    } finally {
      wavBtn.disabled = false;
    }
  }

  recordBtn.addEventListener("click", start);
  pauseBtn?.addEventListener("click", togglePause);
  stopBtn.addEventListener("click", stop);
  resetBtn?.addEventListener("click", reset);
  webmBtn?.addEventListener("click", () => {
    if (blob) download(blob, extensionForMimeType(blob.type));
  });
  wavBtn?.addEventListener("click", downloadWav);
  window.addEventListener("beforeunload", releaseStream);

  setStatus(labels.idle);
  paintWaveform();
}
