import {
  type ActivityLevel,
  type Sex,
  calculateCalories,
} from "@belun/tool-engines/math/calorie-calculator";
import { bindArrowStep, formatInt, readNum } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const ageInput = container.querySelector<HTMLInputElement>("[data-age]");
  const sexSelect = container.querySelector<HTMLSelectElement>("[data-sex]");
  const heightInput = container.querySelector<HTMLInputElement>("[data-height]");
  const weightInput = container.querySelector<HTMLInputElement>("[data-weight]");
  const activitySelect = container.querySelector<HTMLSelectElement>("[data-activity]");
  if (!ageInput || !sexSelect || !heightInput || !weightInput || !activitySelect) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    bmr: get("data-bmr"),
    tdee: get("data-tdee"),
    mildLoss: get("data-mild-loss"),
    loss: get("data-loss"),
    mildGain: get("data-mild-gain"),
    gain: get("data-gain"),
  };

  function update() {
    const result = calculateCalories(
      readNum(ageInput),
      (sexSelect?.value === "female" ? "female" : "male") as Sex,
      readNum(heightInput),
      readNum(weightInput),
      (activitySelect?.value ?? "sedentary") as ActivityLevel,
    );
    const fmt = (n: number) => formatInt(n);
    if (els.bmr) els.bmr.textContent = fmt(result.bmr);
    if (els.tdee) els.tdee.textContent = fmt(result.tdee);
    if (els.mildLoss) els.mildLoss.textContent = fmt(result.mildLoss);
    if (els.loss) els.loss.textContent = fmt(result.loss);
    if (els.mildGain) els.mildGain.textContent = fmt(result.mildGain);
    if (els.gain) els.gain.textContent = fmt(result.gain);
  }

  for (const el of [ageInput, heightInput, weightInput]) {
    el.addEventListener("input", update);
  }
  bindArrowStep(ageInput, { min: 1, max: 130 });
  bindArrowStep(heightInput, { min: 1 });
  bindArrowStep(weightInput, { min: 1 });
  sexSelect.addEventListener("change", update);
  activitySelect.addEventListener("change", update);
  update();
}
