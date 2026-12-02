import {
  analyzeSpeech,
  chunkText,
  clampPitch,
  clampRate,
  clampVolume,
  formatClock,
  pickDefaultVoice,
  sortVoices,
  voiceLabel,
} from "@belun/tool-engines/utility/text-to-speech";
import { formatInt, formatNumber } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-text]");
  const voiceSelect = container.querySelector<HTMLSelectElement>("[data-voice]");
  const rateInput = container.querySelector<HTMLInputElement>("[data-rate]");
  const pitchInput = container.querySelector<HTMLInputElement>("[data-pitch]");
  const volumeInput = container.querySelector<HTMLInputElement>("[data-volume]");
  const rateVal = container.querySelector<HTMLElement>("[data-rate-val]");
  const pitchVal = container.querySelector<HTMLElement>("[data-pitch-val]");
  const volumeVal = container.querySelector<HTMLElement>("[data-volume-val]");
  const speakBtn = container.querySelector<HTMLButtonElement>("[data-speak]");
  const pauseBtn = container.querySelector<HTMLButtonElement>("[data-pause]");
  const stopBtn = container.querySelector<HTMLButtonElement>("[data-stop]");
  const wordsEl = container.querySelector<HTMLElement>("[data-words]");
  const charsEl = container.querySelector<HTMLElement>("[data-characters]");
  const durationEl = container.querySelector<HTMLElement>("[data-duration]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const controls = container.querySelector<HTMLElement>("[data-controls]");
  const unsupported = container.querySelector<HTMLElement>("[data-unsupported]");

  if (!textarea) return;

  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    controls?.classList.add("hidden");
    unsupported?.classList.remove("hidden");
    return;
  }

  const pauseLabel = pauseBtn?.dataset.pauseLabel ?? "Pause";
  const resumeLabel = pauseBtn?.dataset.resumeLabel ?? "Resume";
  // Status texts come from the page (EN defaults).
  const d = container.dataset;
  const msg = {
    empty: d.msgEmpty ?? "Type or paste some text to read aloud.",
    speaking: d.msgSpeaking ?? "Speaking…",
    finished: d.msgFinished ?? "Finished.",
    interrupted: d.msgInterrupted ?? "Playback stopped.",
    paused: d.msgPaused ?? "Paused.",
    stopped: d.msgStopped ?? "Stopped.",
  };

  let voices: SpeechSynthesisVoice[] = [];

  function populateVoices() {
    if (!voiceSelect) return;
    voices = sortVoices(synth?.getVoices() ?? []);
    if (voices.length === 0) return;
    const previous = voiceSelect.value;
    voiceSelect.innerHTML = "";
    for (const [i, voice] of voices.entries()) {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = voiceLabel(voice);
      voiceSelect.appendChild(option);
    }
    if (previous && voices[Number(previous)]) {
      voiceSelect.value = previous;
    } else {
      const preferred = pickDefaultVoice(voices, document.documentElement.lang || "en");
      const idx = preferred ? voices.indexOf(preferred) : 0;
      voiceSelect.value = String(Math.max(0, idx));
    }
  }

  function updateStats() {
    const rate = clampRate(Number(rateInput?.value ?? 1));
    const stats = analyzeSpeech(textarea.value, rate);
    if (wordsEl) wordsEl.textContent = formatInt(stats.words);
    if (charsEl) charsEl.textContent = formatInt(stats.characters);
    if (durationEl) durationEl.textContent = formatClock(stats.estimatedSeconds);
  }

  function setStatus(text: string) {
    if (statusEl) statusEl.textContent = text;
  }

  function setPlayingUi(playing: boolean) {
    if (speakBtn) speakBtn.disabled = playing;
    if (pauseBtn) pauseBtn.disabled = !playing;
    if (stopBtn) stopBtn.disabled = !playing;
  }

  function resetPauseButton() {
    if (pauseBtn) pauseBtn.textContent = pauseLabel;
  }

  function speak() {
    const text = textarea.value.trim();
    if (!text) {
      setStatus(msg.empty);
      textarea.focus();
      return;
    }
    synth?.cancel();

    const rate = clampRate(Number(rateInput?.value ?? 1));
    const pitch = clampPitch(Number(pitchInput?.value ?? 1));
    const volume = clampVolume(Number(volumeInput?.value ?? 1));
    const voice = voices[Number(voiceSelect?.value ?? -1)] ?? null;

    // Feed the text in sentence-sized chunks so long passages don't cut off.
    const chunks = chunkText(text, 200);
    let spoken = 0;

    for (const [i, chunk] of chunks.entries()) {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = volume;
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      }
      if (i === 0) {
        utterance.onstart = () => {
          setPlayingUi(true);
          resetPauseButton();
          setStatus(msg.speaking);
        };
      }
      utterance.onend = () => {
        spoken += 1;
        if (spoken >= chunks.length) {
          setPlayingUi(false);
          resetPauseButton();
          setStatus(msg.finished);
        }
      };
      utterance.onerror = () => {
        setPlayingUi(false);
        resetPauseButton();
        setStatus(msg.interrupted);
      };
      synth?.speak(utterance);
    }
  }

  function togglePause() {
    if (!synth) return;
    if (synth.paused) {
      synth.resume();
      resetPauseButton();
      setStatus(msg.speaking);
    } else if (synth.speaking) {
      synth.pause();
      if (pauseBtn) pauseBtn.textContent = resumeLabel;
      setStatus(msg.paused);
    }
  }

  function stop() {
    synth?.cancel();
    setPlayingUi(false);
    resetPauseButton();
    setStatus(msg.stopped);
  }

  rateInput?.addEventListener("input", () => {
    if (rateVal)
      rateVal.textContent = `${formatNumber(clampRate(Number(rateInput.value)), { decimals: 1 })}×`;
    updateStats();
  });
  pitchInput?.addEventListener("input", () => {
    if (pitchVal)
      pitchVal.textContent = formatNumber(clampPitch(Number(pitchInput.value)), { decimals: 1 });
  });
  volumeInput?.addEventListener("input", () => {
    if (volumeVal)
      volumeVal.textContent = `${Math.round(clampVolume(Number(volumeInput.value)) * 100)}%`;
  });

  textarea.addEventListener("input", updateStats);
  speakBtn?.addEventListener("click", speak);
  pauseBtn?.addEventListener("click", togglePause);
  stopBtn?.addEventListener("click", stop);

  // Some browsers only stop speech on navigation, not on unload — cancel to be safe.
  window.addEventListener("beforeunload", () => synth?.cancel());

  populateVoices();
  if (synth.onvoiceschanged !== undefined) {
    synth.onvoiceschanged = populateVoices;
  }
  setPlayingUi(false);
  updateStats();
  if (rateVal)
    rateVal.textContent = `${formatNumber(clampRate(Number(rateInput?.value ?? 1)), { decimals: 1 })}×`;
  if (pitchVal)
    pitchVal.textContent = formatNumber(clampPitch(Number(pitchInput?.value ?? 1)), {
      decimals: 1,
    });
  if (volumeVal)
    volumeVal.textContent = `${Math.round(clampVolume(Number(volumeInput?.value ?? 1)) * 100)}%`;
}
