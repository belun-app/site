import { calculateBmi, feetInchesToCm, lbsToKg } from "@belun/tool-engines/math/bmi-calculator";
import { bindArrowStep, formatNumber, readNum, readNumOr } from "../../lib/num";

const CATEGORY_CLASS: Record<string, string> = {
  underweight: "text-blue-600 dark:text-blue-400",
  normal: "text-green-600 dark:text-green-400",
  overweight: "text-amber-600 dark:text-amber-400",
  obese: "text-red-600 dark:text-red-400",
};

const ACTIVE_BTN = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

export function mount(container: HTMLElement): void {
  const btnMetric = container.querySelector<HTMLButtonElement>("[data-btn-metric]");
  const btnImperial = container.querySelector<HTMLButtonElement>("[data-btn-imperial]");
  const metricInputs = container.querySelector<HTMLElement>("[data-metric-inputs]");
  const imperialInputs = container.querySelector<HTMLElement>("[data-imperial-inputs]");
  const heightCmEl = container.querySelector<HTMLInputElement>("[data-height-cm]");
  const weightKgEl = container.querySelector<HTMLInputElement>("[data-weight-kg]");
  const heightFtEl = container.querySelector<HTMLInputElement>("[data-height-ft]");
  const heightInEl = container.querySelector<HTMLInputElement>("[data-height-in]");
  const weightLbsEl = container.querySelector<HTMLInputElement>("[data-weight-lbs]");
  const bmiEl = container.querySelector<HTMLElement>("[data-bmi]");
  const categoryEl = container.querySelector<HTMLElement>("[data-category]");
  const healthyRangeEl = container.querySelector<HTMLElement>("[data-healthy-range]");

  let isMetric = true;

  // Texts come from the page (data-label-*), so the RU page stays Russian.
  const label = (key: string, fallback: string) => container.dataset[key] ?? fallback;
  const CATEGORY_LABEL: Record<string, string> = {
    underweight: label("labelUnderweight", "Underweight"),
    normal: label("labelNormal", "Normal weight"),
    overweight: label("labelOverweight", "Overweight"),
    obese: label("labelObese", "Obese"),
  };
  const HEALTHY = label("labelHealthyRange", "Healthy range: {min}–{max} {unit}");
  const healthy = (min: number, max: number, unit: string) =>
    HEALTHY.replace("{min}", formatNumber(min, { maxDecimals: 1 }))
      .replace("{max}", formatNumber(max, { maxDecimals: 1 }))
      .replace("{unit}", unit);

  function setBtn(btn: HTMLButtonElement | null, active: boolean) {
    if (!btn) return;
    btn.className = `px-4 py-1.5 text-sm font-medium rounded-lg transition-colors ${active ? ACTIVE_BTN : INACTIVE_BTN}`;
    btn.setAttribute("aria-pressed", String(active));
  }

  function update() {
    let weightKg: number;
    let heightCm: number;

    if (isMetric) {
      weightKg = readNum(weightKgEl);
      heightCm = readNum(heightCmEl);
    } else {
      const ft = readNum(heightFtEl);
      const inches = readNumOr(heightInEl, 0);
      const lbs = readNum(weightLbsEl);
      weightKg = lbsToKg(lbs);
      heightCm = feetInchesToCm(ft, inches);
    }

    const result = calculateBmi(weightKg, heightCm);

    if (bmiEl)
      bmiEl.textContent = result.bmi !== null ? formatNumber(result.bmi, { maxDecimals: 1 }) : "—";

    if (categoryEl) {
      const key = result.category ?? "";
      categoryEl.textContent = CATEGORY_LABEL[key] ?? "";
      categoryEl.className = `text-base font-semibold ${CATEGORY_CLASS[key] ?? ""}`;
    }

    if (healthyRangeEl) {
      if (result.minHealthyKg !== null && result.maxHealthyKg !== null) {
        if (isMetric) {
          healthyRangeEl.textContent = healthy(
            result.minHealthyKg,
            result.maxHealthyKg,
            label("unitKg", "kg"),
          );
        } else {
          const minLbs = Math.round(result.minHealthyKg / 0.45359237);
          const maxLbs = Math.round(result.maxHealthyKg / 0.45359237);
          healthyRangeEl.textContent = healthy(minLbs, maxLbs, label("unitLbs", "lbs"));
        }
      } else {
        healthyRangeEl.textContent = "";
      }
    }
  }

  function switchUnit(metric: boolean) {
    isMetric = metric;
    setBtn(btnMetric, metric);
    setBtn(btnImperial, !metric);
    metricInputs?.classList.toggle("hidden", !metric);
    imperialInputs?.classList.toggle("hidden", metric);
    update();
  }

  btnMetric?.addEventListener("click", () => switchUnit(true));
  btnImperial?.addEventListener("click", () => switchUnit(false));

  for (const el of [heightCmEl, weightKgEl, heightFtEl, heightInEl, weightLbsEl]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(heightCmEl, { min: 1, max: 300 });
  bindArrowStep(weightKgEl, { min: 1, max: 700 });
  bindArrowStep(heightFtEl, { min: 1, max: 9 });
  bindArrowStep(heightInEl, { min: 0, max: 11 });
  bindArrowStep(weightLbsEl, { min: 1, max: 1500 });

  switchUnit(true);
}
