import {
  LANGUAGES,
  analyzeTranscript,
  appendChunk,
  confidencePercent,
  defaultLanguage,
  formatClock,
  isRightToLeft,
  transcriptFilename,
} from "@belun/tool-engines/utility/speech-to-text";
import { announce, copyText } from "../../lib/copy";

/**
 * SpeechRecognition is not in the TypeScript DOM lib, and the two vendor names
 * differ, so the pieces this mount touches are declared by hand.
 */
interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface RecognitionResult {
  readonly length: number;
  isFinal: boolean;
  [index: number]: RecognitionAlternative;
}

interface RecognitionEventLike extends Event {
  resultIndex: number;
  results: { readonly length: number; [index: number]: RecognitionResult };
}

interface RecognitionErrorEventLike extends Event {
  error: string;
}

interface RecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: RecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type RecognitionCtor = new () => RecognitionLike;

function getRecognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-transcript]");
  if (!textarea) return;

  const langSelect = container.querySelector<HTMLSelectElement>("[data-language]");
  const interimEl = container.querySelector<HTMLElement>("[data-interim]");
  const startBtn = container.querySelector<HTMLButtonElement>("[data-start]");
  const stopBtn = container.querySelector<HTMLButtonElement>("[data-stop]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const punctuationBox = container.querySelector<HTMLInputElement>("[data-punctuation]");
  const capitalizeBox = container.querySelector<HTMLInputElement>("[data-capitalize]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const indicator = container.querySelector<HTMLElement>("[data-indicator]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const unsupported = container.querySelector<HTMLElement>("[data-unsupported]");

  const wordsEl = container.querySelector<HTMLElement>("[data-words]");
  const charsEl = container.querySelector<HTMLElement>("[data-characters]");
  const linesEl = container.querySelector<HTMLElement>("[data-lines]");
  const timeEl = container.querySelector<HTMLElement>("[data-time]");
  const wpmEl = container.querySelector<HTMLElement>("[data-wpm]");
  const confidenceEl = container.querySelector<HTMLElement>("[data-confidence]");

  const locale = container.dataset.locale ?? "en";
  const ru = locale.startsWith("ru");
  const number = new Intl.NumberFormat(locale);

  const T = ru
    ? {
        idle: "Готово к записи.",
        listening: "Слушаю… говорите в микрофон.",
        stopped: "Запись остановлена.",
        denied: "Доступ к микрофону запрещён. Разрешите его в настройках сайта и попробуйте снова.",
        noMic: "Микрофон не найден. Подключите его и обновите страницу.",
        noSpeech: "Речь не распознана. Говорите чуть громче или ближе к микрофону.",
        network: "Сервису распознавания не удалось ответить. Проверьте соединение.",
        error: "Распознавание прервалось. Нажмите «Начать запись», чтобы продолжить.",
        copied: "Текст скопирован в буфер обмена.",
        copyFailed: "Не удалось скопировать. Выделите текст и нажмите Ctrl+C.",
        nothing: "Пока нечего копировать — сначала продиктуйте текст.",
        cleared: "Текст очищен.",
      }
    : {
        idle: "Ready to record.",
        listening: "Listening… speak into your microphone.",
        stopped: "Recording stopped.",
        denied: "Microphone access was blocked. Allow it in your site settings and try again.",
        noMic: "No microphone found. Connect one and reload the page.",
        noSpeech: "No speech detected. Try speaking louder or closer to the mic.",
        network: "The recognition service did not respond. Check your connection.",
        error: "Recognition stopped unexpectedly. Press Start recording to continue.",
        copied: "Transcript copied to clipboard.",
        copyFailed: "Copy failed. Select the text and press Ctrl+C.",
        nothing: "Nothing to copy yet — dictate something first.",
        cleared: "Transcript cleared.",
      };

  function populateLanguages() {
    if (!langSelect) return;
    for (const lang of LANGUAGES) {
      const option = document.createElement("option");
      option.value = lang.code;
      option.textContent = ru ? lang.labelRu : lang.label;
      langSelect.appendChild(option);
    }
    langSelect.value = defaultLanguage(locale === "ru" ? "ru-RU" : "en-US");
    applyDirection();
  }

  function applyDirection() {
    const code = langSelect?.value ?? "en-US";
    textarea.dir = isRightToLeft(code) ? "rtl" : "ltr";
  }

  let elapsed = 0;
  let tickHandle: number | undefined;
  let lastConfidence = 0;

  function updateStats() {
    const stats = analyzeTranscript(textarea.value, elapsed);
    if (wordsEl) wordsEl.textContent = number.format(stats.words);
    if (charsEl) charsEl.textContent = number.format(stats.characters);
    if (linesEl) linesEl.textContent = number.format(stats.lines);
    if (timeEl) timeEl.textContent = formatClock(stats.seconds);
    if (wpmEl) wpmEl.textContent = number.format(stats.wordsPerMinute);
    if (confidenceEl) {
      const pct = confidencePercent(lastConfidence);
      confidenceEl.textContent = pct ? `${pct}%` : "—";
    }
  }

  function setStatus(text: string) {
    if (statusEl) statusEl.textContent = text;
  }

  const ctor = getRecognitionCtor();
  if (!ctor) {
    controls?.classList.add("hidden");
    unsupported?.classList.remove("hidden");
    return;
  }

  const recognition = new ctor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  // `listening` is what the person asked for; the engine itself stops on silence,
  // so `onend` restarts it while this stays true. Without that, Chrome quietly
  // gives up after a pause of a few seconds and dictation just dies mid-sentence.
  let listening = false;

  function setListeningUi(active: boolean) {
    if (startBtn) startBtn.disabled = active;
    if (stopBtn) stopBtn.disabled = !active;
    indicator?.classList.toggle("hidden", !active);
    if (!active && interimEl) interimEl.textContent = "";
  }

  function startClock() {
    if (tickHandle !== undefined) return;
    tickHandle = window.setInterval(() => {
      elapsed += 1;
      updateStats();
    }, 1000);
  }

  function stopClock() {
    if (tickHandle !== undefined) {
      window.clearInterval(tickHandle);
      tickHandle = undefined;
    }
  }

  function handleResult(event: RecognitionEventLike) {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const alternative = result[0];
      if (!alternative) continue;
      if (result.isFinal) {
        if (alternative.confidence > 0) lastConfidence = alternative.confidence;
        textarea.value = appendChunk(textarea.value, alternative.transcript, {
          spokenPunctuation: punctuationBox?.checked ?? false,
          autoCapitalize: capitalizeBox?.checked ?? false,
        });
        textarea.scrollTop = textarea.scrollHeight;
      } else {
        interim += alternative.transcript;
      }
    }
    if (interimEl) interimEl.textContent = interim.trim();
    updateStats();
  }

  function start() {
    if (listening) return;
    listening = true;
    recognition.lang = langSelect?.value ?? "en-US";
    try {
      recognition.start();
    } catch {
      // start() throws if the engine is still shutting down from a previous run;
      // onend will fire and restart it, so there is nothing to do here.
    }
    setListeningUi(true);
    setStatus(T.listening);
    startClock();
  }

  function stop() {
    listening = false;
    recognition.stop();
    setListeningUi(false);
    stopClock();
    setStatus(T.stopped);
    updateStats();
  }

  recognition.onresult = handleResult;

  recognition.onend = () => {
    if (!listening) return;
    // Silence ended the session, not the person — pick it straight back up.
    try {
      recognition.start();
    } catch {
      listening = false;
      setListeningUi(false);
      stopClock();
      setStatus(T.error);
    }
  };

  recognition.onerror = (event) => {
    if (event.error === "no-speech") {
      setStatus(T.noSpeech);
      return;
    }
    listening = false;
    setListeningUi(false);
    stopClock();
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setStatus(T.denied);
    } else if (event.error === "audio-capture") {
      setStatus(T.noMic);
    } else if (event.error === "network") {
      setStatus(T.network);
    } else if (event.error === "aborted") {
      setStatus(T.stopped);
    } else {
      setStatus(T.error);
    }
  };

  startBtn?.addEventListener("click", start);
  stopBtn?.addEventListener("click", stop);

  langSelect?.addEventListener("change", () => {
    applyDirection();
    if (listening) {
      // The language is read at start(), so a live session has to be cycled.
      recognition.stop();
      recognition.lang = langSelect.value;
    }
  });

  copyBtn?.addEventListener("click", async () => {
    const text = textarea.value.trim();
    if (!text) {
      setStatus(T.nothing);
      return;
    }
    if (await copyText(textarea.value)) {
      setStatus(T.copied);
      announce(T.copied);
    } else {
      textarea.select();
      setStatus(T.copyFailed);
      announce(T.copyFailed);
    }
  });

  downloadBtn?.addEventListener("click", () => {
    const text = textarea.value;
    if (!text.trim()) {
      setStatus(T.nothing);
      return;
    }
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = transcriptFilename();
    link.click();
    URL.revokeObjectURL(url);
  });

  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    elapsed = 0;
    lastConfidence = 0;
    if (interimEl) interimEl.textContent = "";
    setStatus(T.cleared);
    updateStats();
    textarea.focus();
  });

  textarea.addEventListener("input", updateStats);

  window.addEventListener("beforeunload", () => {
    listening = false;
    recognition.abort();
  });

  populateLanguages();
  setListeningUi(false);
  setStatus(T.idle);
  updateStats();
}
