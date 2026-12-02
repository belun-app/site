import {
  type MorseAlphabet,
  type MorsePunctuation,
  type MorseResult,
  detectAlphabet,
  isPlausibleMorse,
  looksLikeMorse,
  morseToText,
  morseToTimeline,
  renderMorseWav,
  textToMorse,
  timelineDuration,
} from "@belun/tool-engines/convert/morse-code-translator";
import { type PlaySettings, createMorsePlayer } from "./audio";

type Direction = "encode" | "decode";

const TONE_HZ = 600;
/** A WAV of this length is about 26 MB; longer texts are asked to be split. */
const MAX_WAV_MS = 10 * 60 * 1000;

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const directionSelect = container.querySelector<HTMLSelectElement>("[data-direction]");
  const alphabetSelect = container.querySelector<HTMLSelectElement>("[data-alphabet]");
  const wpmInput = container.querySelector<HTMLInputElement>("[data-wpm]");
  const wpmValue = container.querySelector<HTMLElement>("[data-wpm-value]");
  const warning = container.querySelector<HTMLElement>("[data-warning]");
  const notice = container.querySelector<HTMLElement>("[data-notice]");
  const playBtn = container.querySelector<HTMLButtonElement>("[data-play]");
  const stopBtn = container.querySelector<HTMLButtonElement>("[data-stop]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const swapBtn = container.querySelector<HTMLButtonElement>("[data-swap]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");

  // Everything below is optional: a page without the control keeps the default behaviour.
  const toneInput = container.querySelector<HTMLInputElement>("[data-tone]");
  const toneValue = container.querySelector<HTMLElement>("[data-tone-value]");
  const spacingInput = container.querySelector<HTMLInputElement>("[data-spacing]");
  const spacingValue = container.querySelector<HTMLElement>("[data-spacing-value]");
  const punctuationSelect = container.querySelector<HTMLSelectElement>("[data-punctuation]");
  const wavBtn = container.querySelector<HTMLButtonElement>("[data-wav]");
  const lampRow = container.querySelector<HTMLElement>("[data-lamp-row]");
  const lamp = container.querySelector<HTMLElement>("[data-lamp]");
  const lampLetter = container.querySelector<HTMLElement>("[data-lamp-letter]");
  const alternative = container.querySelector<HTMLElement>("[data-alternative]");
  const signalsNote = container.querySelector<HTMLElement>("[data-signals]");
  const punctuationNote = container.querySelector<HTMLElement>("[data-punctuation-note]");

  const player = createMorsePlayer();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const copyLabel = copyBtn?.textContent ?? "";
  let copyTimer: number | null = null;

  const direction = (): Direction => (directionSelect?.value as Direction) ?? "encode";
  const alphabet = (): MorseAlphabet => (alphabetSelect?.value as MorseAlphabet) ?? "latin";
  const wpm = (): number => Number(wpmInput?.value ?? 15) || 15;
  const toneHz = (): number => Number(toneInput?.value ?? TONE_HZ) || TONE_HZ;
  const spacing = (): number => Math.min(wpm(), Number(spacingInput?.value ?? wpm()) || wpm());
  const punctuation = (): MorsePunctuation =>
    (punctuationSelect?.value as MorsePunctuation | undefined) ?? "international";
  const settings = (): PlaySettings => ({
    wpm: wpm(),
    spacingWpm: spacing(),
    toneHz: toneHz(),
  });

  /** Whichever side currently holds Morse is the side we can play. */
  const morseText = (): string => (direction() === "encode" ? output.value : input.value);

  function showNotice(text: string) {
    if (!notice) return;
    notice.textContent = text;
    notice.classList.toggle("hidden", !text);
  }

  function setText(el: HTMLElement | null, text: string) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle("hidden", !text);
  }

  function playStopped() {
    // Keep keyboard focus on the visible toggle instead of dropping it to <body>.
    const hadFocus = document.activeElement === stopBtn;
    stopBtn?.classList.add("hidden");
    playBtn?.classList.remove("hidden");
    lampRow?.classList.add("hidden");
    if (hadFocus && playBtn && !playBtn.disabled) playBtn.focus();
  }

  const stopAudio = () => player.stop();

  function start(morse: string, hooks: Parameters<typeof player.play>[2]): boolean {
    const result = player.play(morse, settings(), hooks);
    if (result === "unavailable") {
      showNotice(notice?.dataset.labelNoAudio ?? "Sound is not available in this browser.");
    }
    return result === "ok";
  }

  function play() {
    let shown = "";
    const letters = alphabet();
    const signs = punctuation();
    const started = start(morseText(), {
      onEnd: playStopped,
      onFrame: lampRow
        ? (toneOn, letter) => {
            if (!calm) lamp?.toggleAttribute("data-on", toneOn);
            const code = letter?.code ?? "";
            if (code === shown || !lampLetter) return;
            shown = code;
            const char = morseToText(code, letters, signs).output;
            lampLetter.textContent = `${char === "?" ? "" : char}  ${code}`.trim();
          }
        : undefined,
    });
    if (!started) return;

    const hadFocus = document.activeElement === playBtn;
    playBtn?.classList.add("hidden");
    stopBtn?.classList.remove("hidden");
    if (lampRow) {
      lamp?.toggleAttribute("data-on", calm);
      if (lampLetter) lampLetter.textContent = "";
      lampRow.classList.remove("hidden");
    }
    if (hadFocus) stopBtn?.focus();
  }

  /** Buttons in the page's reference tables: hear one letter or one word. */
  function playFromTable(button: HTMLElement) {
    const morse = button.dataset.morsePlay ?? "";
    if (button.hasAttribute("data-playing")) {
      stopAudio();
      return;
    }
    if (start(morse, { onEnd: () => button.removeAttribute("data-playing") })) {
      button.setAttribute("data-playing", "");
    }
  }

  function downloadWav() {
    const timeline = morseToTimeline(morseText(), wpm(), spacing());
    if (timeline.length === 0 || !wavBtn) return;
    if (timelineDuration(timeline) > MAX_WAV_MS) {
      showNotice(wavBtn.dataset.labelTooLong ?? "");
      return;
    }
    const bytes = renderMorseWav(timeline, { toneHz: toneHz() });
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "audio/wav" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = wavBtn.dataset.fileName ?? "morse.wav";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** The visitor chose the direction (select or Swap): never switch it for them. */
  let manualDirection = false;
  /** The tool switched to decoding on its own, so it may switch back. */
  let autoDecoded = false;

  /** "Ukrainian" was picked in the select, not detected from the text. */
  let manualUkrainian = false;

  function setDirection(next: Direction) {
    if (!directionSelect) return;
    directionSelect.value = next;
    applyPlaceholders();
    stopAudio();
  }

  /**
   * `typed` is the visitor's own input, `pasted` when it came from the clipboard. Morse
   * typed or pasted while the tool is set to encode would come out as "Morse of Morse":
   * switch to decoding and say so. A paste only has to look like Morse; typed text has to
   * be plausibly Morse (four symbols with a letter gap), so an ellipsis starting a
   * sentence does not flip the tool. Letters typed after an automatic switch switch it
   * back. A direction picked by hand is never overridden.
   */
  function update(typed = false, pasted = false) {
    if (typed && !manualDirection && directionSelect) {
      const text = input.value;
      if (direction() === "encode" && (pasted ? looksLikeMorse(text) : isPlausibleMorse(text))) {
        setDirection("decode");
        autoDecoded = true;
        showNotice(notice?.dataset.labelAutoDecode ?? "Looks like Morse code — decoding it.");
      } else if (direction() === "decode" && autoDecoded && /\p{L}/u.test(text)) {
        setDirection("encode");
        autoDecoded = false;
        showNotice("");
      }
    }
    if (direction() === "encode") {
      showNotice("");
      // Encoding uses both alphabets at once; keeping the select in step with the text
      // makes Swap decode the result back in the same alphabet.
      const detected = detectAlphabet(input.value);
      // Plain Cyrillic letters fit Ukrainian too, if that is what was chosen by hand.
      const keep = detected === "cyrillic" && alphabet() === "ukrainian" && manualUkrainian;
      if (detected && alphabetSelect && !keep) {
        const offered = [...alphabetSelect.options].some((o) => o.value === detected);
        alphabetSelect.value = offered ? detected : "cyrillic";
      }
    }

    const result =
      direction() === "encode"
        ? textToMorse(input.value, alphabet(), punctuation())
        : morseToText(input.value, alphabet(), punctuation());

    output.value = result.output;
    showReadings(result);

    if (warning) {
      if (result.unsupported.length > 0) {
        const label =
          direction() === "encode"
            ? (warning.dataset.labelSkipped ?? "Skipped characters")
            : (warning.dataset.labelUnknown ?? "Unknown codes");
        warning.textContent = `${label}: ${result.unsupported.join(" ")}`;
        warning.classList.remove("hidden");
      } else {
        warning.textContent = "";
        warning.classList.add("hidden");
      }
    }

    const nothing = morseText().trim().length === 0;
    if (playBtn) playBtn.disabled = nothing;
    if (wavBtn) wavBtn.disabled = nothing;
  }

  /** Notes under the result: the other alphabet's reading, service signals, punctuation. */
  function showReadings(result: MorseResult) {
    const decoding = direction() === "decode";

    if (alternative) {
      const other: MorseAlphabet = alphabet() === "latin" ? "cyrillic" : "latin";
      const second = decoding ? morseToText(input.value, other, punctuation()) : null;
      const label =
        other === "latin" ? alternative.dataset.labelLatin : alternative.dataset.labelCyrillic;
      const useful =
        second !== null && second.unsupported.length === 0 && second.output !== result.output;
      setText(alternative, useful && label ? `${label} ${second.output}` : "");
    }

    if (signalsNote) {
      const named = result.signals.map((code) => {
        const name = signalsNote.querySelector(`[data-signal="${code}"]`)?.textContent ?? "";
        return `${code} — ${name}`;
      });
      setText(signalsNote.querySelector("[data-signals-text]"), named.join("; "));
      signalsNote.classList.toggle("hidden", named.length === 0);
    }

    if (punctuationNote) {
      // Only worth a line when the two punctuation tables give different results.
      const run = decoding ? morseToText : textToMorse;
      const differs =
        (!decoding || alphabet() !== "latin") &&
        run(input.value, alphabet(), "russian").output !==
          run(input.value, alphabet(), "international").output;
      const d = punctuationNote.dataset;
      const russian = result.punctuation === "russian";
      const read = russian ? d.labelReadRussian : d.labelReadInternational;
      const sent = russian ? d.labelSentRussian : d.labelSentInternational;
      setText(punctuationNote, differs ? ((decoding ? read : sent) ?? "") : "");
    }
  }

  function applyPlaceholders() {
    const encoding = direction() === "encode";
    input.placeholder =
      (encoding ? input.dataset.placeholderEncode : input.dataset.placeholderDecode) ?? "";
    input.setAttribute(
      "aria-label",
      (encoding ? input.dataset.labelEncode : input.dataset.labelDecode) ?? "Input",
    );
  }

  function applyDirection() {
    applyPlaceholders();
    showNotice("");
    stopAudio();
    update();
  }

  input.addEventListener("input", (e) => {
    update(true, (e as InputEvent).inputType === "insertFromPaste");
  });
  alphabetSelect?.addEventListener("change", () => {
    manualUkrainian = alphabet() === "ukrainian";
    update();
  });
  directionSelect?.addEventListener("change", () => {
    manualDirection = true;
    autoDecoded = false;
    applyDirection();
  });

  /** The overall speed follows the main slider until it is set by hand. */
  let spacingTouched = false;
  function showSpeeds() {
    if (wpmValue) wpmValue.textContent = String(wpm());
    if (spacingInput) {
      if (!spacingTouched || Number(spacingInput.value) > wpm()) spacingInput.value = String(wpm());
      if (spacingValue) spacingValue.textContent = String(spacing());
    }
    if (toneValue) toneValue.textContent = String(toneHz());
  }

  wpmInput?.addEventListener("input", showSpeeds);
  spacingInput?.addEventListener("input", () => {
    // Moved up to the main speed means "ordinary gaps" again.
    spacingTouched = Number(spacingInput.value) < wpm();
    showSpeeds();
  });
  toneInput?.addEventListener("input", showSpeeds);
  punctuationSelect?.addEventListener("change", () => update());
  wavBtn?.addEventListener("click", downloadWav);
  document.addEventListener("click", (e) => {
    const button = (e.target as Element | null)?.closest<HTMLElement>("[data-morse-play]");
    if (button) playFromTable(button);
  });

  swapBtn?.addEventListener("click", () => {
    if (!directionSelect) return;
    const swapped = output.value;
    directionSelect.value = direction() === "encode" ? "decode" : "encode";
    manualDirection = true;
    autoDecoded = false;
    input.value = swapped;
    applyDirection();
  });

  playBtn?.addEventListener("click", play);
  stopBtn?.addEventListener("click", stopAudio);

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    autoDecoded = false;
    stopAudio();
    showNotice("");
    update();
    input.focus();
  });

  function flashCopy(text: string) {
    if (!copyBtn) return;
    if (copyTimer !== null) window.clearTimeout(copyTimer);
    copyBtn.textContent = text;
    copyTimer = window.setTimeout(() => {
      copyBtn.textContent = copyLabel;
      copyTimer = null;
    }, 1500);
  }

  function copyFallback() {
    // No clipboard access (old browser, iframe, permission denied): select the result so a
    // Ctrl+C / long-press copy works, and say so.
    output.focus();
    output.select();
    flashCopy(copyBtn?.dataset.copyFailedLabel ?? "Press Ctrl+C");
  }

  copyBtn?.addEventListener("click", () => {
    if (!output.value) return;
    const clip = navigator.clipboard;
    if (!clip?.writeText) {
      copyFallback();
      return;
    }
    clip
      .writeText(output.value)
      .then(() => flashCopy(copyBtn.dataset.copiedLabel ?? "Copied!"))
      .catch(copyFallback);
  });

  showSpeeds();
  applyDirection();
}
