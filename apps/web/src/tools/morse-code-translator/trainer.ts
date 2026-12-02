import {
  LATIN_TRAINER_LEVELS,
  TRAINER_LEVELS,
  nextTrainerChar,
  textToMorse,
  trainerOptions,
  trainerSet,
} from "@belun/tool-engines/convert/morse-code-translator";
import { type PlaySettings, createMorsePlayer } from "./audio";

/** Remembered answers; enough to lower the weight of a character once it is recognised. */
type Misses = Record<string, number>;

/**
 * "Which character was that?" — plays one code and offers four answers. Characters that were
 * missed come back more often. Nothing is stored: a reload starts over.
 */
export function mountTrainer(root: HTMLElement): void {
  const level = root.querySelector<HTMLSelectElement>("[data-trainer-level]");
  const speed = root.querySelector<HTMLInputElement>("[data-trainer-wpm]");
  const speedValue = root.querySelector<HTMLElement>("[data-trainer-wpm-value]");
  const main = root.querySelector<HTMLButtonElement>("[data-trainer-main]");
  const repeat = root.querySelector<HTMLButtonElement>("[data-trainer-repeat]");
  const options = root.querySelector<HTMLElement>("[data-trainer-options]");
  const feedback = root.querySelector<HTMLElement>("[data-trainer-feedback]");
  const score = root.querySelector<HTMLElement>("[data-trainer-score]");
  if (!level || !main || !repeat || !options || !feedback || !score) return;

  const label = (key: string) => root.dataset[key] ?? "";
  const player = createMorsePlayer();
  const buttons = [...options.querySelectorAll<HTMLButtonElement>("[data-trainer-option]")];

  const levels = root.dataset.alphabet === "latin" ? LATIN_TRAINER_LEVELS : TRAINER_LEVELS;

  let napev: Record<string, string> = {};
  try {
    napev = JSON.parse(root.dataset.napev ?? "{}");
  } catch {
    // Without the mnemonics the trainer still works; the feedback just shows the code.
  }

  let answer = "";
  let answered = true;
  let misses: Misses = {};
  let right = 0;
  let total = 0;

  const code = (char: string) => textToMorse(char, "cyrillic").output;
  const settings = (): PlaySettings => {
    const wpm = Number(speed?.value ?? 12) || 12;
    return { wpm, spacingWpm: wpm, toneHz: 600 };
  };

  function playAnswer() {
    if (!answer) return;
    if (player.play(code(answer), settings()) === "unavailable" && feedback) {
      feedback.textContent = label("labelNoAudio");
    }
  }

  function showScore() {
    if (score) score.textContent = total > 0 ? `${right} / ${total}` : "";
  }

  function ask() {
    if (!level || !feedback || !main || !repeat || !options) return;
    const set = trainerSet(Number(level.value), levels);
    answer = nextTrainerChar(set, misses, answer);
    answered = false;
    const choices = trainerOptions(answer, set, buttons.length);
    buttons.forEach((button, i) => {
      button.textContent = choices[i] ?? "";
      button.disabled = !choices[i];
      delete button.dataset.state;
    });
    feedback.textContent = "";
    options.classList.remove("hidden");
    main.textContent = label("labelNext");
    main.disabled = true;
    repeat.disabled = false;
    playAnswer();
  }

  function choose(button: HTMLButtonElement) {
    const picked = button.textContent ?? "";
    if (answered || !picked || !feedback || !main) return;
    answered = true;
    total++;
    const ok = picked === answer;
    if (ok) {
      right++;
      misses[answer] = Math.max(0, (misses[answer] ?? 0) - 1);
    } else {
      misses[answer] = (misses[answer] ?? 0) + 1;
      misses[picked] = (misses[picked] ?? 0) + 1;
    }
    for (const b of buttons) {
      if (b.textContent === answer) b.dataset.state = "right";
      else if (b === button) b.dataset.state = "wrong";
    }
    const hint = napev[answer] ? ` — «${napev[answer]}»` : "";
    // A full stop after the code would read as one more dot.
    const verdict = ok ? label("labelRight") : `${label("labelWrong")} ${picked} ${code(picked)};`;
    feedback.textContent = `${verdict} ${answer} ${code(answer)}${hint}`;
    showScore();
    main.disabled = false;
    main.focus();
  }

  main.addEventListener("click", ask);
  repeat.addEventListener("click", playAnswer);
  for (const button of buttons) button.addEventListener("click", () => choose(button));

  level.addEventListener("change", () => {
    // A new set of characters: the old score would not mean anything.
    player.stop();
    misses = {};
    right = 0;
    total = 0;
    answer = "";
    answered = true;
    showScore();
    feedback.textContent = "";
    options.classList.add("hidden");
    main.textContent = label("labelStart");
    main.disabled = false;
    repeat.disabled = true;
  });

  speed?.addEventListener("input", () => {
    if (speedValue) speedValue.textContent = speed.value;
  });
}
