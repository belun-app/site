/**
 * How long a synthetic voice takes over the script: the six English voices of Windows from
 * the measured model, and any voice of this browser, timed once on a short passage.
 */
import {
  type ParsedScript,
  type SpeechVoice,
  type SpeedScale,
  VOICE_TEST,
  WINDOWS_VOICES,
  clockOf,
  measuredVoice,
  voiceFactor,
  voicePace,
  voiceSeconds,
} from "@belun/tool-engines/text/words-to-minutes-calculator";

export interface VoiceHost {
  script(): ParsedScript;
  words(): number;
  useWpm(wpm: number): void;
}

/** A voice that has not started by then is not going to. */
const START_TIMEOUT = 6000;
/** The passage takes about 25 s; three times that is a hung engine. */
const TOTAL_TIMEOUT = 90000;

export function mountVoices(container: HTMLElement, host: VoiceHost): { refresh(): void } {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const box = $<HTMLDetailsElement>("[data-voices]");
  const rateSelect = $<HTMLSelectElement>("[data-voice-rate]");
  const scaleSelect = $<HTMLSelectElement>("[data-voice-scale]");
  const body = $("[data-voices-body]");
  const voiceSelect = $<HTMLSelectElement>("[data-voice-select]");
  const testBtn = $<HTMLButtonElement>("[data-voice-test]");
  const status = $("[data-voice-status]");
  const mute = $<HTMLInputElement>("[data-voice-mute]");
  const online = $("[data-voice-online]");
  const testRow = $("[data-voice-test-row]");
  if (!box || !rateSelect || !body || !voiceSelect || !testBtn || !status) return { refresh() {} };

  /** Voices timed here. Each is right for the speed it was timed at and no other. */
  const own: { voice: SpeechVoice; rate: number }[] = [];
  let available: SpeechSynthesisVoice[] = [];
  let testing = false;

  const rate = () => Number(rateSelect.value) || 1;
  const scale = (): SpeedScale => (scaleSelect?.value === "exact" ? "exact" : "chromium");

  function seconds(voice: SpeechVoice, isOwn: boolean): number {
    const script = host.script();
    const at = isOwn ? 1 : rate();
    return script.words > 0
      ? voiceSeconds(script, voice, at, scale())
      : voicePace(host.words(), voice, at, scale());
  }

  function refresh() {
    if (!box?.open || !body) return;
    const words = host.words();
    const here = own.filter((o) => o.rate === rate()).map((o) => o.voice);
    const rows = [...here, ...WINDOWS_VOICES].map((voice) => {
      const tr = document.createElement("tr");
      tr.className = "border-t border-zinc-200 dark:border-zinc-800";
      const isOwn = here.includes(voice);
      const total = seconds(voice, isOwn);
      const wpm = total > 0 ? Math.round((words / total) * 60) : 0;
      const cell = (text: string, cls: string) => {
        const td = document.createElement("td");
        td.className = cls;
        td.textContent = text;
        tr.append(td);
        return td;
      };
      cell(isOwn ? voice.name : `${voice.name} (${voice.accent})`, "py-1.5 pr-4");
      cell(total > 0 ? clockOf(total) : "—", "py-1.5 pr-4 tabular-nums text-right font-semibold");
      const last = cell("", "py-1.5 tabular-nums text-right");
      if (wpm >= 50 && wpm <= 400) {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "underline decoration-dotted hover:decoration-solid min-h-11 sm:min-h-0 px-1";
        button.textContent = `${wpm} wpm`;
        button.setAttribute("aria-label", `Use ${wpm} words per minute as the pace`);
        button.addEventListener("click", () => host.useWpm(wpm));
        last.append(button);
      } else last.textContent = wpm > 0 ? `${wpm} wpm` : "—";
      return tr;
    });
    body.replaceChildren(...rows);
  }

  const synth = typeof speechSynthesis === "undefined" ? undefined : speechSynthesis;

  function list() {
    if (!synth || !voiceSelect || !testBtn || testing) return;
    available = synth.getVoices().filter((v) => /^en\b/i.test(v.lang));
    const keep = voiceSelect.value;
    voiceSelect.replaceChildren(
      ...available.map((v, i) => {
        const option = document.createElement("option");
        option.value = v.voiceURI || String(i);
        option.textContent = `${v.name}${v.localService ? "" : " (online)"}`;
        return option;
      }),
    );
    if (available.some((v) => v.voiceURI === keep)) voiceSelect.value = keep;
    else {
      const local = available.find((v) => v.localService);
      if (local) voiceSelect.value = local.voiceURI;
    }
    testBtn.disabled = available.length === 0;
    warn();
  }

  const chosen = () =>
    available.find((v) => v.voiceURI === voiceSelect.value) ?? available[voiceSelect.selectedIndex];

  function warn() {
    if (online) online.hidden = chosen()?.localService !== false;
  }

  function test() {
    const voice = chosen();
    if (!synth || !voice || !testBtn || !status) return;
    if (testing) {
      finish("Stopped.");
      return;
    }
    const at = rate();
    testing = true;
    testBtn.textContent = testBtn.dataset.stop ?? "Stop";
    status.textContent = `Reading the test passage with ${voice.name}…`;
    synth.cancel();
    let started = 0;
    let ended = 0;
    // Sentence by sentence: online voices stop after about 15 seconds of one utterance.
    const parts = VOICE_TEST.match(/[^.]+\./g)?.map((s) => s.trim()) ?? [VOICE_TEST];
    const startTimer = setTimeout(() => {
      if (!started) finish("This voice did not start. Pick another one.");
    }, START_TIMEOUT);
    const totalTimer = setTimeout(() => finish("The voice did not finish in time."), TOTAL_TIMEOUT);
    stopTimers = () => {
      clearTimeout(startTimer);
      clearTimeout(totalTimer);
    };
    const run = ++turn;
    for (const part of parts) {
      const u = new SpeechSynthesisUtterance(part);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = at;
      u.volume = mute?.checked ? 0 : 1;
      u.onstart = () => {
        if (run === turn && !started) started = performance.now();
      };
      u.onerror = (e) => {
        if (run === turn && e.error !== "canceled" && e.error !== "interrupted") {
          finish("The browser could not read with this voice.");
        }
      };
      u.onend = () => {
        if (run !== turn || !testing) return;
        ended++;
        if (ended < parts.length) return;
        const took = started ? (performance.now() - started) / 1000 : 0;
        if (took < 3) {
          finish("The voice skipped the passage, so there is nothing to measure.");
          return;
        }
        const name = voice.name;
        const before = own.findIndex((o) => o.voice.name === name && o.rate === at);
        if (before >= 0) own.splice(before, 1);
        own.unshift({ voice: measuredVoice(name, voiceFactor(took)), rate: at });
        finish(
          `${name} read the passage in ${took.toFixed(1)} s at speed ${at}. It is first in the table now.`,
        );
        refresh();
      };
      synth.speak(u);
    }
  }

  let turn = 0;
  let stopTimers = () => {};

  function finish(message: string) {
    stopTimers();
    turn++;
    testing = false;
    synth?.cancel();
    if (testBtn) testBtn.textContent = testBtn.dataset.start ?? "Test this voice";
    if (status) status.textContent = message;
  }

  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    if (testRow) testRow.hidden = true;
  } else {
    synth.addEventListener?.("voiceschanged", list);
    testBtn.addEventListener("click", test);
    voiceSelect.addEventListener("change", warn);
    window.addEventListener("pagehide", () => synth.cancel());
  }
  rateSelect.addEventListener("change", refresh);
  scaleSelect?.addEventListener("change", refresh);
  box.addEventListener("toggle", () => {
    if (box.open) {
      list();
      refresh();
    } else if (testing) finish("");
  });

  return { refresh };
}
