import {
  type Mp3Info,
  cutFileName,
  cutPcm,
  encodeWav,
  estimateWavBytes,
  formatTimecode,
  parseMp3,
  parseTimecode,
  sliceMp3,
  summarizeSource,
  waveformFromChannels,
} from "@belun/tool-engines/media/audio-trimmer";
import { formatBytes } from "../../lib/bytes";
import { bindArrowStep, formatNumber, readNumOr } from "../../lib/num";

const DEFAULT_LABELS = {
  unsupported: "This browser cannot decode audio. Try the latest Chrome, Edge, Firefox, or Safari.",
  idle: "Drop an MP3, WAV, M4A, OGG, or FLAC file to get started.",
  reading: "Reading the file…",
  decoding: "Decoding audio…",
  notAudio: "That does not look like an audio file. Choose an MP3, WAV, M4A, OGG, or FLAC.",
  decodeFailed: "This browser could not decode the file. Try converting it to MP3 or WAV first.",
  empty: "The file contains no audio.",
  ready: "Drag the handles on the waveform, or type exact timecodes below.",
  losslessReady: "MP3 detected — the lossless cut copies the original frames without re-encoding.",
  noLossless: "Lossless MP3 copy is unavailable for this format. The WAV export works on any file.",
  fadeNote: "The lossless MP3 copy cannot apply fades — download WAV to keep them.",
  encoding: "Building the file…",
  exportFailed: "Export failed. Try a shorter selection.",
  snapped: "Snapped to the nearest MP3 frame:",
  play: "Play selection",
  stop: "Stop",
  mono: "Mono",
  stereo: "Stereo",
  khz: "kHz",
  kbps: "kbps",
};

type Labels = typeof DEFAULT_LABELS;

const AUDIO_EXTENSIONS = /\.(mp3|wav|wave|m4a|mp4|aac|ogg|oga|opus|flac|weba|webm)$/i;
const WAVEFORM_BUCKETS = 900;
const HANDLE_GRAB_PX = 12;

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const fileInput = get<HTMLInputElement>("data-file-input");
  const dropZone = get("data-drop-zone");
  const editor = get("data-editor");
  const statusEl = get("data-status");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-waveform]");
  const startInput = get<HTMLInputElement>("data-start-input");
  const endInput = get<HTMLInputElement>("data-end-input");
  const fadeInInput = get<HTMLInputElement>("data-fade-in");
  const fadeOutInput = get<HTMLInputElement>("data-fade-out");
  const playBtn = get<HTMLButtonElement>("data-btn-play");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");
  const clearBtn = get<HTMLButtonElement>("data-btn-clear");
  const mp3Btn = get<HTMLButtonElement>("data-btn-mp3");
  const wavBtn = get<HTMLButtonElement>("data-btn-wav");
  const noteEl = get("data-note");

  const info = {
    name: get("data-info-name"),
    format: get("data-info-format"),
    duration: get("data-info-duration"),
    sampleRate: get("data-info-samplerate"),
    channels: get("data-info-channels"),
    bitrate: get("data-info-bitrate"),
  };
  const out = {
    start: get("data-out-start"),
    end: get("data-out-end"),
    length: get("data-out-length"),
    size: get("data-out-size"),
  };

  if (!fileInput || !canvas) return;

  const AudioCtor: typeof AudioContext | undefined =
    typeof AudioContext !== "undefined"
      ? AudioContext
      : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtor) {
    setStatus(labels.unsupported, "error");
    fileInput.disabled = true;
    return;
  }

  let audioCtx: AudioContext | null = null;
  let decoded: AudioBuffer | null = null;
  let channels: Float32Array[] = [];
  let peaks: number[] = [];
  let sourceBytes: Uint8Array | null = null;
  let mp3Info: Mp3Info | null = null;
  let fileName = "";
  let totalSec = 0;
  let startSec = 0;
  let endSec = 0;
  let dragging: "start" | "end" | "new" | null = null;
  let playNode: AudioBufferSourceNode | null = null;
  let playStartedAt = 0;
  let playOffset = 0;
  let rafId = 0;
  let busy = false;

  function setStatus(message: string, tone: "info" | "error" | "ok" = "info"): void {
    if (!statusEl) return;
    statusEl.textContent = message;
    const colour =
      tone === "error"
        ? "text-red-600 dark:text-red-400"
        : tone === "ok"
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-zinc-500 dark:text-zinc-400";
    statusEl.className = `text-sm ${colour}`;
  }

  function setNote(message: string): void {
    if (!noteEl) return;
    noteEl.textContent = message;
    noteEl.classList.toggle("hidden", message === "");
  }

  function ctx(): AudioContext {
    if (!audioCtx) audioCtx = new (AudioCtor as typeof AudioContext)();
    return audioCtx;
  }

  const fadeIn = () => Math.min(30, Math.max(0, readNumOr(fadeInInput, 0)));
  const fadeOut = () => Math.min(30, Math.max(0, readNumOr(fadeOutInput, 0)));

  /* ---------------- waveform ---------------- */

  function timeAt(clientX: number): number {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return 0;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.min(Math.max(ratio, 0), 1) * totalSec;
  }

  function paint(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const c = canvas.getContext("2d");
    if (!c) return;
    const dark = document.documentElement.classList.contains("dark");
    c.clearRect(0, 0, width, height);

    if (peaks.length === 0 || totalSec === 0) return;

    const middle = height / 2;
    const toX = (seconds: number) => (seconds / totalSec) * width;
    const selFrom = toX(startSec);
    const selTo = toX(endSec);

    // Kept region gets a tinted backdrop so the selection reads at a glance.
    c.fillStyle = dark ? "rgba(161,161,170,0.14)" : "rgba(24,24,27,0.07)";
    c.fillRect(selFrom, 0, Math.max(1, selTo - selFrom), height);

    const barWidth = width / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const x = i * barWidth;
      const inside = x + barWidth / 2 >= selFrom && x + barWidth / 2 <= selTo;
      c.fillStyle = inside ? (dark ? "#e4e4e7" : "#18181b") : dark ? "#3f3f46" : "#d4d4d8";
      const bar = Math.max(1, peaks[i] * height * 0.92);
      c.fillRect(x, middle - bar / 2, Math.max(1, barWidth * 0.8), bar);
    }

    // Handles.
    c.fillStyle = dark ? "#fafafa" : "#18181b";
    const handleWidth = Math.max(2, 2 * dpr);
    c.fillRect(selFrom - handleWidth / 2, 0, handleWidth, height);
    c.fillRect(selTo - handleWidth / 2, 0, handleWidth, height);

    // Playhead.
    const playhead = currentPlayheadSec();
    if (playhead !== null) {
      c.fillStyle = dark ? "#34d399" : "#059669";
      c.fillRect(toX(playhead) - handleWidth / 2, 0, handleWidth, height);
    }
  }

  function currentPlayheadSec(): number | null {
    if (!playNode || !audioCtx) return null;
    const elapsed = audioCtx.currentTime - playStartedAt;
    const at = playOffset + elapsed;
    return at >= endSec ? null : at;
  }

  /* ---------------- selection ---------------- */

  function syncInputs(): void {
    if (startInput && document.activeElement !== startInput) {
      startInput.value = formatTimecode(startSec);
    }
    if (endInput && document.activeElement !== endInput) {
      endInput.value = formatTimecode(endSec);
    }
  }

  function syncOutputs(): void {
    const duration = Math.max(0, endSec - startSec);
    if (out.start) out.start.textContent = formatTimecode(startSec);
    if (out.end) out.end.textContent = formatTimecode(endSec);
    if (out.length) out.length.textContent = formatTimecode(duration);
    if (out.size) {
      const rate = decoded?.sampleRate ?? 44100;
      const count = decoded?.numberOfChannels ?? 2;
      out.size.textContent = formatBytes(estimateWavBytes(duration, rate, count));
    }
  }

  function setSelection(nextStart: number, nextEnd: number): void {
    const minimum = Math.min(0.02, totalSec);
    let a = Math.min(Math.max(nextStart, 0), totalSec);
    let b = Math.min(Math.max(nextEnd, 0), totalSec);
    if (b < a) {
      const swap = a;
      a = b;
      b = swap;
    }
    if (b - a < minimum) {
      if (a + minimum <= totalSec) b = a + minimum;
      else a = Math.max(0, totalSec - minimum);
    }
    startSec = a;
    endSec = b;
    syncInputs();
    syncOutputs();
    paint();
  }

  /* ---------------- playback ---------------- */

  function stopPlayback(): void {
    if (playNode) {
      try {
        playNode.onended = null;
        playNode.stop();
      } catch {
        // Already finished — nothing to stop.
      }
      playNode = null;
    }
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (playBtn) playBtn.textContent = labels.play;
    paint();
  }

  function tick(): void {
    paint();
    if (playNode) rafId = requestAnimationFrame(tick);
  }

  function playSelection(): void {
    if (!decoded) return;
    if (playNode) {
      stopPlayback();
      return;
    }

    const audio = ctx();
    void audio.resume();

    const node = audio.createBufferSource();
    node.buffer = decoded;

    const gain = audio.createGain();
    const duration = Math.max(0.02, endSec - startSec);
    const rampIn = Math.min(fadeIn(), duration / 2);
    const rampOut = Math.min(fadeOut(), duration / 2);
    const now = audio.currentTime;

    gain.gain.setValueAtTime(rampIn > 0 ? 0.0001 : 1, now);
    if (rampIn > 0) gain.gain.exponentialRampToValueAtTime(1, now + rampIn);
    if (rampOut > 0) {
      gain.gain.setValueAtTime(1, now + duration - rampOut);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    }

    node.connect(gain).connect(audio.destination);
    node.onended = () => {
      if (playNode === node) stopPlayback();
    };
    node.start(now, startSec, duration);

    playNode = node;
    playStartedAt = now;
    playOffset = startSec;
    if (playBtn) playBtn.textContent = labels.stop;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  /* ---------------- loading ---------------- */

  async function load(file: File): Promise<void> {
    if (busy) return;
    if (!AUDIO_EXTENSIONS.test(file.name) && !file.type.startsWith("audio/")) {
      setStatus(labels.notAudio, "error");
      return;
    }

    busy = true;
    stopPlayback();
    setStatus(labels.reading);
    setNote("");

    let buffer: ArrayBuffer;
    try {
      buffer = await file.arrayBuffer();
    } catch {
      busy = false;
      setStatus(labels.decodeFailed, "error");
      return;
    }

    sourceBytes = new Uint8Array(buffer);
    mp3Info = parseMp3(sourceBytes);

    setStatus(labels.decoding);
    try {
      // decodeAudioData detaches the buffer it is handed, so it gets a copy and
      // the original bytes stay available for the lossless frame copy.
      decoded = await ctx().decodeAudioData(sourceBytes.slice().buffer);
    } catch {
      busy = false;
      decoded = null;
      setStatus(labels.decodeFailed, "error");
      return;
    }

    if (!decoded || decoded.length === 0) {
      busy = false;
      setStatus(labels.empty, "error");
      return;
    }

    channels = [];
    for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i));
    peaks = waveformFromChannels(channels, WAVEFORM_BUCKETS);

    fileName = file.name;
    // The frame table is the more trustworthy duration for a VBR MP3, but the
    // decoded buffer is what playback and the WAV export actually use.
    totalSec = decoded.duration;

    const summary = summarizeSource({
      name: file.name,
      sizeBytes: file.size,
      durationSec: totalSec,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      mp3: mp3Info,
    });

    if (info.name) info.name.textContent = summary.name;
    if (info.format) info.format.textContent = summary.format;
    if (info.duration) info.duration.textContent = summary.durationLabel;
    if (info.sampleRate) {
      info.sampleRate.textContent =
        decoded.sampleRate > 0
          ? `${formatNumber(decoded.sampleRate / 1000, { decimals: 1 })} ${labels.khz}`
          : "—";
    }
    if (info.channels) {
      info.channels.textContent = decoded.numberOfChannels === 1 ? labels.mono : labels.stereo;
    }
    if (info.bitrate)
      info.bitrate.textContent = summary.bitrateKbps
        ? [formatNumber(summary.bitrateKbps), labels.kbps, summary.bitrateMode]
            .filter(Boolean)
            .join(" ")
        : "—";

    if (mp3Btn) mp3Btn.classList.toggle("hidden", !summary.losslessAvailable);

    editor?.classList.remove("hidden");
    clearBtn?.classList.remove("hidden");
    setSelection(0, totalSec);
    setStatus(summary.losslessAvailable ? labels.losslessReady : labels.noLossless, "ok");
    updateFadeNote();
    busy = false;
  }

  function updateFadeNote(): void {
    const hasFade = fadeIn() > 0 || fadeOut() > 0;
    setNote(hasFade && mp3Info ? labels.fadeNote : "");
  }

  /* ---------------- export ---------------- */

  function download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadWav(): void {
    if (!decoded || busy) return;
    busy = true;
    setStatus(labels.encoding);
    try {
      const cut = cutPcm(channels, decoded.sampleRate, startSec, endSec, fadeIn(), fadeOut());
      const wav = encodeWav(cut.channels, cut.sampleRate);
      download(new Blob([wav], { type: "audio/wav" }), cutFileName(fileName, "wav"));
      setStatus(`${formatTimecode(cut.durationSec)} · ${formatBytes(wav.length)}`, "ok");
    } catch {
      setStatus(labels.exportFailed, "error");
    } finally {
      busy = false;
    }
  }

  function downloadMp3(): void {
    if (!sourceBytes || !mp3Info || busy) return;
    busy = true;
    setStatus(labels.encoding);
    try {
      const slice = sliceMp3(sourceBytes, mp3Info, startSec, endSec);
      if (slice.bytes.length === 0) {
        setStatus(labels.exportFailed, "error");
        return;
      }
      download(new Blob([slice.bytes], { type: "audio/mpeg" }), cutFileName(fileName, "mp3"));
      const snap =
        slice.snapSec >= 0.001
          ? ` · ${labels.snapped} ${formatTimecode(slice.startSec)} – ${formatTimecode(slice.endSec)}`
          : "";
      setStatus(
        `${formatTimecode(slice.durationSec)} · ${formatBytes(slice.bytes.length)}${snap}`,
        "ok",
      );
    } catch {
      setStatus(labels.exportFailed, "error");
    } finally {
      busy = false;
    }
  }

  function clearAll(): void {
    stopPlayback();
    decoded = null;
    channels = [];
    peaks = [];
    sourceBytes = null;
    mp3Info = null;
    fileName = "";
    totalSec = 0;
    startSec = 0;
    endSec = 0;
    fileInput.value = "";
    editor?.classList.add("hidden");
    clearBtn?.classList.add("hidden");
    setNote("");
    setStatus(labels.idle);
    paint();
  }

  /* ---------------- events ---------------- */

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void load(file);
  });

  if (dropZone) {
    const highlight = (on: boolean) => {
      dropZone.classList.toggle("border-zinc-900", on);
      dropZone.classList.toggle("dark:border-zinc-100", on);
    };
    dropZone.addEventListener("dragover", (event) => {
      event.preventDefault();
      highlight(true);
    });
    dropZone.addEventListener("dragleave", () => highlight(false));
    dropZone.addEventListener("drop", (event) => {
      event.preventDefault();
      highlight(false);
      const file = event.dataTransfer?.files?.[0];
      if (file) void load(file);
    });
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (totalSec === 0) return;
    canvas.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    const perSecond = rect.width / totalSec;
    const at = timeAt(event.clientX);
    const nearStart = Math.abs((at - startSec) * perSecond) <= HANDLE_GRAB_PX;
    const nearEnd = Math.abs((at - endSec) * perSecond) <= HANDLE_GRAB_PX;

    if (nearStart && (!nearEnd || at <= startSec)) dragging = "start";
    else if (nearEnd) dragging = "end";
    else {
      dragging = "new";
      setSelection(at, at);
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (totalSec === 0) return;
    const at = timeAt(event.clientX);
    if (!dragging) {
      const rect = canvas.getBoundingClientRect();
      const perSecond = rect.width / totalSec;
      const near =
        Math.abs((at - startSec) * perSecond) <= HANDLE_GRAB_PX ||
        Math.abs((at - endSec) * perSecond) <= HANDLE_GRAB_PX;
      canvas.style.cursor = near ? "ew-resize" : "crosshair";
      return;
    }
    if (dragging === "start") setSelection(at, endSec);
    else if (dragging === "end") setSelection(startSec, at);
    else setSelection(startSec, at);
  });

  const endDrag = () => {
    dragging = null;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  startInput?.addEventListener("change", () => {
    const value = parseTimecode(startInput.value);
    if (value === null) syncInputs();
    else setSelection(value, endSec);
  });
  endInput?.addEventListener("change", () => {
    const value = parseTimecode(endInput.value);
    if (value === null) syncInputs();
    else setSelection(startSec, value);
  });

  bindArrowStep(fadeInInput, { step: 0.1, min: 0, max: 30 });
  bindArrowStep(fadeOutInput, { step: 0.1, min: 0, max: 30 });
  fadeInInput?.addEventListener("input", updateFadeNote);
  fadeOutInput?.addEventListener("input", updateFadeNote);

  playBtn?.addEventListener("click", playSelection);
  resetBtn?.addEventListener("click", () => {
    stopPlayback();
    setSelection(0, totalSec);
  });
  clearBtn?.addEventListener("click", clearAll);
  wavBtn?.addEventListener("click", downloadWav);
  mp3Btn?.addEventListener("click", downloadMp3);
  window.addEventListener("resize", paint);

  setStatus(labels.idle);
  paint();
}
