import {
  type AudioLevelResult,
  type MicCheckResult,
  analyzeAudioLevel,
  checkMicrophone,
  classifyAudioLevel,
  classifyNoise,
  classifySnr,
  micFrame,
  summarizeMicSession,
} from "@belun/tool-engines/system/microphone-test";
import {
  browserFamily,
  classifyCameraError,
  refineMediaError,
} from "@belun/tool-engines/system/webcam-test";
import { bindCopy } from "../../lib/copy";
import {
  countDevices,
  createAudioContext,
  listDevices,
  onPageLeave,
  stopStream,
  unlockAudio,
} from "../../lib/media";
import { formatNumber, formatPercent, readNum } from "../../lib/num";
import { type CheckRun, type Session, runCheck } from "./check-run";
import { createClipList } from "./clips";
import { type Monitor, monitorLatencyMs, speakerTest, startMonitor } from "./monitor";
import { type LevelId, type Strings, fill } from "./strings";

/** Each of the two clips of "Compare with and without filters". */
const COMPARE_SECONDS = 5;
/** Silent this long after Start (or after the last sound): show what to check. */
const SILENT_HINT_MS = 4000;
const PEAK_HOLD_MS = 1500;
const ZOOMS = [8, 4, 2, 1];

type Busy = "" | "check" | "record" | "compare" | "speaker";

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);
  const all = (attr: string) => [...container.querySelectorAll<HTMLElement>(`[${attr}]`)];

  let labels: Strings;
  try {
    labels = JSON.parse(container.dataset.labels ?? "") as Strings;
  } catch {
    return;
  }

  const startBtn = get<HTMLButtonElement>("data-btn-start");
  const stopBtn = get<HTMLButtonElement>("data-btn-stop");
  const recordBtn = get<HTMLButtonElement>("data-btn-record");
  const compareBtn = get<HTMLButtonElement>("data-btn-compare");
  const checkBtn = get<HTMLButtonElement>("data-btn-check");
  const hearBtn = get<HTMLButtonElement>("data-btn-hear");
  const reportBtn = get<HTMLButtonElement>("data-btn-report");
  const lengthSel = get<HTMLSelectElement>("data-length");
  const autoplayBox = get<HTMLInputElement>("data-autoplay");
  const statusEl = get("data-status");
  const helpEl = get("data-help");
  const panel = get("data-panel");
  const meter = get("data-meter");
  const meterBox = get("data-meter-box");
  const holdEl = get("data-hold");
  const dbEl = get("data-db");
  const peakEl = get("data-peak");
  const topEl = get("data-top");
  const clipsCountEl = get("data-clips-count");
  const verdictEl = get("data-verdict");
  const hintEl = get("data-hint");
  const deviceEl = get("data-device");
  const settingsEl = get("data-settings");
  const zoomEl = get("data-zoom");
  const micWrap = get("data-mic-wrap");
  const micSel = get<HTMLSelectElement>("data-mic");
  const ecBox = get<HTMLInputElement>("data-ec");
  const nsBox = get<HTMLInputElement>("data-ns");
  const agcBox = get<HTMLInputElement>("data-agc");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-waveform]");
  const checkCard = get("data-check");
  const checkTitle = get("data-check-title");
  const checkList = get("data-check-list");
  const checkTimer = get("data-check-timer");
  const checkBar = get("data-check-bar");
  const checkNumbers = get("data-check-numbers");
  const volumeInput = get<HTMLInputElement>("data-volume");
  const delaySel = get<HTMLSelectElement>("data-delay");
  const hearText = get("data-hear-text");
  const speakerText = get("data-speaker-text");
  const clipList = get("data-clips");
  if (!startBtn || !stopBtn || !statusEl || !panel || !meter || !canvas || !clipList) return;

  const clips = createClipList(clipList, clipList.dataset.buttonClass ?? "", labels);

  const levelLabels: Record<LevelId, string> = {
    clipping: labels.levelClipping,
    silent: labels.levelSilent,
    "very-quiet": labels.levelVeryQuiet,
    quiet: labels.levelQuiet,
    good: labels.levelGood,
    loud: labels.levelLoud,
  };

  let session: Session | null = null;
  let samples: Float32Array<ArrayBuffer> | null = null;
  let rafId = 0;
  let recorder: MediaRecorder | null = null;
  let countdownId = 0;
  /** Settles the pending recordClip() with "cancelled". */
  let cancelRecording: (() => void) | null = null;
  let readings: AudioLevelResult[] = [];
  let checkRun: CheckRun | null = null;
  let monitor: Monitor | null = null;
  let report = "";
  let busy: Busy = "";
  /** The compare sequence reopens the mic itself; its own restarts must not cancel it. */
  let comparing = false;
  /**
   * Bumped by every start() and stop(): a getUserMedia that resolves after Stop (or
   * after a newer request) belongs to an old request, so its stream is stopped at once.
   */
  let requestId = 0;
  /** A getUserMedia request is pending (first start or a restart with new settings). */
  let starting = false;

  let lastSoundAt = 0;
  let allZeroSince = 0;
  let hold = 0;
  let holdAt = 0;
  let topPeak = 0;
  let clipEvents = 0;
  let wasClipping = false;
  let recentPeak = 0;
  let ariaAt = 0;

  const db = (n: number) => (n <= -100 ? "−∞" : formatNumber(n, { decimals: 1 }).replace("-", "−"));
  const khz = (hz: number) => formatNumber(hz / 1000, { maxDecimals: 1 });

  /** `problem`: the test did not start or broke off, shown as a warning. */
  const setStatus = (text: string, problem = false) => {
    statusEl.textContent = text;
    statusEl.toggleAttribute("data-problem", problem);
  };

  function setBusy(next: Busy): void {
    busy = next;
    for (const b of [checkBtn, recordBtn, compareBtn, ...all("data-speaker")])
      if (b) (b as HTMLButtonElement).disabled = next !== "";
  }

  function showHelp(code: string | null): void {
    if (!helpEl) return;
    const family = browserFamily(navigator.userAgent, navigator.maxTouchPoints);
    let any = false;
    for (const block of all("data-help-code")) {
      const codes = (block.dataset.helpCode ?? "").split(" ");
      block.hidden = !code || !codes.includes(code);
      if (!block.hidden) any = true;
    }
    for (const line of all("data-help-browser"))
      line.hidden = !(line.dataset.helpBrowser ?? "").split(" ").includes(family);
    helpEl.hidden = !any;
  }

  function showHint(kind: "muted" | "faint" | null): void {
    if (!hintEl) return;
    hintEl.hidden = kind === null;
    for (const line of all("data-hint-kind")) line.hidden = line.dataset.hintKind !== kind;
  }

  function drawWaveform(data: Float32Array): void {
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

    // A quiet voice is a flat line at true scale: zoom in, and say by how much.
    const zoom = ZOOMS.find((z) => recentPeak * z <= 0.9) ?? 1;
    const label = zoom > 1 ? fill(labels.zoom, { n: String(zoom) }) : "";
    if (zoomEl && zoomEl.textContent !== label) zoomEl.textContent = label;

    const dark = document.documentElement.classList.contains("dark");
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = dark ? "#a1a1aa" : "#3f3f46";
    ctx.beginPath();
    const step = width / data.length;
    for (let i = 0; i < data.length; i++) {
      const y = height / 2 + (data[i] * zoom * height) / 2;
      if (i === 0) ctx.moveTo(0, y);
      else ctx.lineTo(i * step, y);
    }
    ctx.stroke();
  }

  function tick(): void {
    if (!session || !samples || !meter) return;
    session.analyser.getFloatTimeDomainData(samples);
    const result = analyzeAudioLevel(samples);
    const now = performance.now();
    readings.push(result);
    if (readings.length > 3600) readings = readings.slice(-1800);

    const level = classifyAudioLevel(result);
    meter.style.width = `${result.percent}%`;
    meter.classList.toggle("bg-red-500", result.clipping);
    meter.classList.toggle("bg-emerald-500", !result.clipping);
    if (result.percent >= hold || now - holdAt > PEAK_HOLD_MS) {
      hold = result.percent;
      holdAt = now;
    }
    if (holdEl) holdEl.style.left = `${Math.min(99, hold)}%`;
    if (dbEl) dbEl.textContent = db(result.db);
    if (peakEl) peakEl.textContent = `${Math.round(result.peak * 100)}%`;
    topPeak = Math.max(topPeak, result.peak);
    if (topEl) topEl.textContent = topPeak > 0 ? db(20 * Math.log10(topPeak)) : "−∞";
    if (result.clipping && !wasClipping) clipEvents++;
    wasClipping = result.clipping;
    if (clipsCountEl) clipsCountEl.textContent = String(clipEvents);
    if (verdictEl && verdictEl.textContent !== levelLabels[level])
      verdictEl.textContent = levelLabels[level];
    if (meterBox && now - ariaAt > 500) {
      ariaAt = now;
      meterBox.setAttribute("aria-valuenow", String(result.percent));
      meterBox.setAttribute("aria-valuetext", levelLabels[level]);
    }
    recentPeak = Math.max(result.peak, recentPeak * 0.99);
    drawWaveform(samples);

    if (result.active) lastSoundAt = now;
    if (result.peak > 0 || !micFrame(samples).zero) allZeroSince = now;
    const silent = now - lastSoundAt > SILENT_HINT_MS && busy !== "check";
    const muted = session.track.muted || now - allZeroSince > SILENT_HINT_MS;
    showHint(silent ? (muted ? "muted" : "faint") : null);

    rafId = requestAnimationFrame(tick);
  }

  /** Echo cancellation / noise suppression / auto gain as the browser actually applied them. */
  function settingsLine(track: MediaStreamTrack): string {
    const s = track.getSettings?.() ?? {};
    const flag = (v: unknown) => (v === undefined ? "—" : v === false ? labels.off : labels.on);
    const parts: string[] = [];
    const rate = s.sampleRate ?? session?.ctx.sampleRate;
    if (rate) parts.push(`${formatNumber(rate)} ${labels.hz}`);
    if (s.channelCount) parts.push(`${labels.channels}: ${s.channelCount}`);
    parts.push(`${labels.settingsEc}: ${flag(s.echoCancellation)}`);
    parts.push(`${labels.settingsNs}: ${flag(s.noiseSuppression)}`);
    parts.push(`${labels.settingsAgc}: ${flag(s.autoGainControl)}`);
    return parts.join(" · ");
  }

  async function refreshMics(): Promise<void> {
    if (!micSel) return;
    const mics = await listDevices("audioinput");
    const current = session?.track.getSettings?.().deviceId ?? micSel.value;
    micSel.replaceChildren(
      ...mics.map((m, i) => {
        const opt = document.createElement("option");
        opt.value = m.deviceId;
        opt.textContent = m.label || `${labels.device} ${i + 1}`;
        return opt;
      }),
    );
    if (current && mics.some((m) => m.deviceId === current)) micSel.value = current;
    if (micWrap) micWrap.hidden = mics.length < 2;
  }

  function constraints(): MediaStreamConstraints {
    const audio: MediaTrackConstraints = {
      echoCancellation: ecBox?.checked ?? true,
      noiseSuppression: nsBox?.checked ?? true,
      autoGainControl: agcBox?.checked ?? true,
    };
    if (micSel?.value && micWrap && !micWrap.hidden) audio.deviceId = { exact: micSel.value };
    return { audio };
  }

  // ── Recording ──────────────────────────────────────────────────────────────

  function endRecording(): void {
    window.clearInterval(countdownId);
    countdownId = 0;
    if (recorder) {
      // A clip cut short by Stop is thrown away, so it never replaces the verdict.
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder = null;
      // No "Recording… 3s" left on the button once the clip is gone.
      if (recordBtn)
        recordBtn.textContent = clips.size > 0 ? labels.recordAgain : labels.recordIdle;
    }
    cancelRecording?.();
    cancelRecording = null;
  }

  /** Record a clip into the list. False when it was cancelled or cannot be recorded. */
  function recordClip(seconds: number, autoplay: boolean): Promise<boolean> {
    return new Promise((resolve) => {
      if (!session || !recordBtn) return resolve(false);
      if (typeof MediaRecorder === "undefined") {
        setStatus(labels.recordUnsupported);
        return resolve(false);
      }
      endRecording();

      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(session.stream);
      } catch {
        setStatus(labels.recordUnsupported);
        return resolve(false);
      }
      recorder = rec;
      cancelRecording = () => resolve(false);
      const settings = {
        ec: ecBox?.checked ?? true,
        ns: nsBox?.checked ?? true,
        agc: agcBox?.checked ?? true,
      };
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        window.clearInterval(countdownId);
        // The recorder's own type: WebM in Chrome and Firefox, MP4 in Safari.
        const type = rec.mimeType || chunks[0]?.type || "audio/webm";
        if (recorder === rec) recorder = null;
        cancelRecording = null;
        recordBtn.textContent = labels.recordAgain;
        clips.add(new Blob(chunks, { type }), type, settings, autoplay);
        resolve(true);
      };

      clips.pause();
      // The clip ends `seconds` after it began on the monotonic clock; the interval
      // only redraws the countdown (it may be throttled in a background tab).
      const endsAt = performance.now() + seconds * 1000;
      recordBtn.textContent = `${labels.recording} ${seconds}${labels.seconds}`;
      countdownId = window.setInterval(() => {
        const left = Math.ceil((endsAt - performance.now()) / 1000);
        if (left <= 0) {
          window.clearInterval(countdownId);
          countdownId = 0;
          if (rec.state !== "inactive") rec.stop();
        } else {
          recordBtn.textContent = `${labels.recording} ${left}${labels.seconds}`;
        }
      }, 250);
      rec.start();
    });
  }

  async function record(): Promise<void> {
    if (!session || busy) return;
    setBusy("record");
    const seconds = Number(lengthSel?.value) || 5;
    const done = await recordClip(seconds, autoplayBox?.checked ?? false);
    // A cancelled clip: release() has already freed the buttons, maybe for a newer task.
    if (done) {
      setStatus(labels.recordReady);
      setBusy("");
    } else if (busy === "record" && !recorder) setBusy("");
  }

  /** Two clips of the same mic: with the call filters, then raw. */
  async function compare(): Promise<void> {
    if (!session || busy || !ecBox || !nsBox || !agcBox) return;
    const boxes = [ecBox, nsBox, agcBox];
    const kept = boxes.map((b) => b.checked);
    comparing = true;
    const startedAs = requestId;
    /** Reopen with all three filters on or off; false when stopped meanwhile. */
    const reopen = async (on: boolean) => {
      for (const b of boxes) b.checked = on;
      release();
      const opened = await start();
      if (opened) setBusy("compare");
      return opened;
    };
    const recordPart = async (n: number) => {
      setStatus(fill(labels.comparing, { n: String(n) }));
      return recordClip(COMPARE_SECONDS, false);
    };
    let ok = false;
    try {
      ok =
        (await reopen(true)) &&
        (await recordPart(1)) &&
        (await reopen(false)) &&
        (await recordPart(2));
    } finally {
      comparing = false;
    }
    const alive = session !== null;
    boxes.forEach((b, i) => {
      b.checked = kept[i];
    });
    if (alive) {
      release();
      await start();
    }
    if (ok && session && requestId > startedAs) setStatus(labels.compareReady);
    if (busy === "compare") setBusy("");
  }

  // ── The 10-second check ────────────────────────────────────────────────────

  function cancelCheck(): void {
    checkRun?.cancel();
    checkRun = null;
  }

  function showCheckIdle(): void {
    if (!checkCard || checkCard.dataset.state !== "run") return;
    checkCard.dataset.state = "wait";
    if (checkTitle) checkTitle.textContent = labels.checkStopped;
    if (checkTimer) checkTimer.textContent = "";
    if (checkBar) checkBar.style.width = "0";
  }

  async function check(): Promise<void> {
    if (!session || busy || !checkCard || !checkTitle || !checkList || !checkNumbers) return;
    stopMonitor();
    clips.pause();
    setBusy("check");
    showHint(null);
    const { track } = session;
    const settings = settingsLine(track);
    checkCard.hidden = false;
    checkCard.dataset.state = "run";
    checkList.replaceChildren();
    checkNumbers.hidden = true;
    if (reportBtn) reportBtn.hidden = true;
    checkTitle.textContent = labels.checkQuiet;
    checkCard.scrollIntoView({ block: "nearest" });

    const run = runCheck(session, (phase, left, share) => {
      const text = phase === "quiet" ? labels.checkQuiet : labels.checkSpeak;
      if (checkTitle.textContent !== text) checkTitle.textContent = text;
      if (checkTimer) checkTimer.textContent = fill(labels.checkLeft, { n: String(left) });
      if (checkBar) checkBar.style.width = `${Math.round(share * 100)}%`;
    });
    checkRun = run;
    const input = await run.done;
    if (checkRun !== run) return; // Cancelled by Stop or a settings change.
    checkRun = null;
    if (busy === "check") setBusy("");
    if (!input) return;
    showCheck(checkMicrophone(input), track, settings);
    lastSoundAt = performance.now();
  }

  function showCheck(r: MicCheckResult, track: MediaStreamTrack, settings: string): void {
    if (!checkCard || !checkTitle || !checkList || !checkNumbers) return;
    const values: Record<string, string> = {
      speech: db(r.speechDb ?? -100),
      snr: formatNumber(r.snr ?? 0, { maxDecimals: 0 }),
      clipped: formatPercent(Math.max(1, r.clippedShare * 100), { maxDecimals: 0 }),
      hz: String(r.hum?.hz ?? 50),
      hum: db(r.hum?.db ?? -100),
      khz: khz(r.cutoffHz ?? 0),
    };
    const title =
      r.status === "ok"
        ? labels.checkOk
        : r.status === "warn"
          ? labels.checkWarn
          : labels.checkFail;
    const lines = r.issues.map((issue) => fill(labels.issues[issue], values));
    const none = labels.notMeasured;
    const numbers: Record<string, string> = {
      noise:
        r.noiseDb === null
          ? none
          : `${db(r.noiseDb)} dBFS, ${labels.noise[classifyNoise(r.noiseDb)]}`,
      speech: r.speechDb === null ? none : `${db(r.speechDb)} dBFS`,
      peak: `${db(r.peakDb)} dBFS`,
      snr:
        r.snr === null
          ? none
          : `${formatNumber(r.snr, { maxDecimals: 0 })} ${checkNumbers.dataset.db ?? "dB"}, ${labels.snr[classifySnr(r.snr)]}`,
      reach:
        r.speechDb === null
          ? none
          : r.cutoffHz === null
            ? labels.reachTop
            : fill(labels.reachCut, { khz: khz(r.cutoffHz) }),
    };

    checkCard.dataset.state = r.status;
    checkCard.dataset.issues = r.issues.join(" ");
    checkTitle.textContent = title;
    if (checkTimer) checkTimer.textContent = "";
    if (checkBar) checkBar.style.width = "0";
    checkList.replaceChildren(
      ...lines.map((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        return li;
      }),
    );
    for (const [key, value] of Object.entries(numbers)) {
      const el = checkNumbers.querySelector<HTMLElement>(`[data-number="${key}"]`);
      if (el) el.textContent = value;
    }
    checkNumbers.hidden = false;

    const rl = labels.report;
    report = [
      `${rl.title}, ${new Date().toLocaleString(document.documentElement.lang)}`,
      `${rl.mic}: ${track.label || labels.device}`,
      `${rl.processing}: ${settings}`,
      `${rl.verdict}: ${title}`,
      ...lines.map((l) => `- ${l}`),
      `${rl.noise}: ${numbers.noise}`,
      `${rl.speech}: ${numbers.speech}`,
      `${rl.snr}: ${numbers.snr}`,
      `${rl.peak}: ${numbers.peak}`,
      `${rl.reach}: ${numbers.reach}`,
      location.origin + location.pathname,
    ].join("\n");
    if (reportBtn) reportBtn.hidden = false;
  }

  // ── Hear yourself, speakers ────────────────────────────────────────────────

  function stopMonitor(message = ""): void {
    monitor?.stop();
    monitor = null;
    if (hearBtn) {
      hearBtn.textContent = labels.hearOn;
      hearBtn.setAttribute("aria-pressed", "false");
    }
    if (hearText) hearText.textContent = message;
  }

  const volume = () => Math.max(0, Math.min(2, (volumeInput ? readNum(volumeInput) : 100) / 100));
  const delay = () => Number(delaySel?.value) || 0;

  function hearMessage(): string {
    if (!session) return "";
    const seconds = delay();
    const parts = [
      seconds > 0
        ? fill(labels.hearDelayed, { n: formatNumber(seconds, { maxDecimals: 1 }) })
        : labels.hearLive,
    ];
    const ms = monitorLatencyMs(session);
    if (ms !== null) parts.push(fill(labels.hearLatency, { ms: formatNumber(ms) }));
    return parts.join(" ");
  }

  function toggleHear(): void {
    if (monitor) {
      stopMonitor();
      return;
    }
    if (!session) return;
    unlockAudio(session.ctx);
    clips.pause();
    monitor = startMonitor(session, {
      volume: volume(),
      delay: delay(),
      onHowl: () => stopMonitor(labels.hearHowl),
    });
    if (hearBtn) {
      hearBtn.textContent = labels.hearOff;
      hearBtn.setAttribute("aria-pressed", "true");
    }
    if (hearText) hearText.textContent = hearMessage();
  }

  async function testSpeaker(side: "left" | "right"): Promise<void> {
    if (!session || busy) return;
    stopMonitor();
    clips.pause();
    setBusy("speaker");
    const used = session;
    if (speakerText) speakerText.textContent = labels.speakerPlaying;
    try {
      const leak = await speakerTest(used, side);
      if (session !== used) return;
      if (speakerText)
        speakerText.textContent = leak.heard
          ? fill(labels.speakerHeard, { db: formatNumber(leak.rise, { maxDecimals: 0 }) })
          : labels.speakerNotHeard;
    } finally {
      if (session === used && busy === "speaker") setBusy("");
    }
  }

  // ── Start, stop ────────────────────────────────────────────────────────────

  /** Stop the microphone, the audio graph and everything that uses them. */
  function release(): void {
    cancelAnimationFrame(rafId);
    endRecording();
    cancelCheck();
    showCheckIdle();
    stopMonitor();
    showHint(null);
    if (speakerText) speakerText.textContent = "";
    setBusy("");
    stopStream(session?.stream);
    void session?.ctx.close().catch(() => {});
    session = null;
  }

  function showStopped(message: string, problem = false): void {
    const hadFocus = container.contains(document.activeElement);
    stopBtn?.classList.add("hidden");
    startBtn?.classList.remove("hidden");
    panel?.classList.add("hidden");
    setStatus(message, problem);
    // The focused Stop button just disappeared; keep keyboard users on the tool.
    if (hadFocus || document.activeElement === document.body) startBtn?.focus();
  }

  /** Open the microphone with the current settings. False when it did not open. */
  async function start(): Promise<boolean> {
    if (!startBtn || !stopBtn || !panel) return false;
    if (!navigator.mediaDevices?.getUserMedia) {
      const insecure = window.isSecureContext === false;
      setStatus(insecure ? labels.insecure : labels.unsupported, true);
      showHelp(insecure ? null : "unsupported");
      return false;
    }
    const id = ++requestId;
    starting = true;
    startBtn.disabled = true;
    showHelp(null);
    setStatus(labels.waiting);

    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia(constraints());
    } catch (err) {
      if (id !== requestId) return false; // Stopped or superseded meanwhile.
      // OverconstrainedError is not a DOMException everywhere, so the name is read from any object.
      const { name = "", message = "" } = (err ?? {}) as { name?: string; message?: string };
      let code = classifyCameraError(name, message);
      if (code === "failed") {
        code = refineMediaError(code, await countDevices("audioinput"));
        if (id !== requestId) return false;
      }
      starting = false;
      startBtn.disabled = false;
      // A failed restart (another mic, other settings) must not leave the live view up.
      release();
      showStopped(labels[code], true);
      showHelp(code);
      return false;
    }
    if (id !== requestId) {
      // Stop was pressed (or a newer request made) while the browser was asking.
      stopStream(next);
      return false;
    }
    starting = false;

    release();
    // Old Safari has only webkitAudioContext; without any, give the mic back at once.
    const ctx = createAudioContext();
    const track = next.getAudioTracks()[0];
    try {
      if (!ctx) throw new Error("no AudioContext");
      unlockAudio(ctx);
      const source = ctx.createMediaStreamSource(next);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      samples = new Float32Array(analyser.fftSize);
      session = { stream: next, track, ctx, source, analyser };
    } catch {
      stopStream(next);
      void ctx?.close().catch(() => {});
      release();
      startBtn.disabled = false;
      showStopped(labels.unsupported, true);
      showHelp("unsupported");
      return false;
    }
    readings = [];
    lastSoundAt = performance.now();
    allZeroSince = lastSoundAt;
    hold = 0;
    topPeak = 0;
    clipEvents = 0;
    wasClipping = false;
    recentPeak = 0;

    if (deviceEl) deviceEl.textContent = track?.label || labels.device;
    if (settingsEl && track) settingsEl.textContent = settingsLine(track);
    // Unplugged, Bluetooth dropped, or the system took the mic back mid-test.
    track?.addEventListener("ended", () => {
      if (session?.track !== track) return;
      release();
      showStopped(labels.disconnected, true);
    });

    const hadFocus =
      document.activeElement === startBtn || document.activeElement === document.body;
    panel.classList.remove("hidden");
    startBtn.classList.add("hidden");
    stopBtn.classList.remove("hidden");
    startBtn.disabled = false;
    setStatus(labels.live);
    // Start just disappeared under the keyboard focus: move it to Stop.
    if (hadFocus) stopBtn.focus();
    rafId = requestAnimationFrame(tick);
    void refreshMics();
    return true;
  }

  function stop(): void {
    requestId++;
    starting = false;
    if (startBtn) startBtn.disabled = false;
    release();
    const summary = summarizeMicSession(readings);
    const verdictText: Record<typeof summary.verdict, string> = {
      "no-signal": labels.stoppedNoSignal,
      "too-quiet": labels.stoppedQuiet,
      good: labels.stoppedGood,
      clipping: labels.stoppedClipping,
    };
    showStopped(verdictText[summary.verdict]);
  }

  startBtn.addEventListener("click", () => void start());
  stopBtn.addEventListener("click", stop);
  recordBtn?.addEventListener("click", () => void record());
  compareBtn?.addEventListener("click", () => void compare());
  checkBtn?.addEventListener("click", () => void check());
  hearBtn?.addEventListener("click", toggleHear);
  volumeInput?.addEventListener("input", () => monitor?.setVolume(volume()));
  delaySel?.addEventListener("change", () => {
    monitor?.setDelay(delay());
    if (monitor && hearText) hearText.textContent = hearMessage();
  });
  for (const btn of all("data-speaker"))
    btn.addEventListener(
      "click",
      () => void testSpeaker(btn.dataset.speaker === "right" ? "right" : "left"),
    );
  bindCopy(reportBtn, () => report);

  // Another microphone or processing setting while live: reopen the mic with it.
  for (const el of [micSel, ecBox, nsBox, agcBox])
    el?.addEventListener("change", () => {
      if (comparing || (!session && !starting)) return;
      release();
      void start();
    });
  navigator.mediaDevices?.addEventListener?.("devicechange", () => {
    if (session) void refreshMics();
  });

  // Leaving the page (or bfcache) must switch the microphone off.
  onPageLeave(() => {
    if (session || starting) stop();
  });
}
