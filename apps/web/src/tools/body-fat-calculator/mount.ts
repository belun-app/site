import {
  type BodyFatCategory,
  type Sex,
  calculateBodyFat,
  feetInchesToCm,
  inchesToCm,
  lbsToKg,
} from "@belun/tool-engines/math/body-fat-calculator";
import { bindArrowStep, readNum, readNumOr } from "../../lib/num";

interface Labels {
  essential: string;
  athletes: string;
  fitness: string;
  average: string;
  obese: string;
  kg: string;
  lbs: string;
  /** "Need waist, neck and height to run the tape formula" */
  needTape: string;
}

const DEFAULT_LABELS: Labels = {
  essential: "Essential fat",
  athletes: "Athletic",
  fitness: "Fitness",
  average: "Average",
  obese: "Obese",
  kg: "kg",
  lbs: "lbs",
  needTape: "Enter neck and waist to get the tape-measure estimate.",
};

const CATEGORY_CLASS: Record<Exclude<BodyFatCategory, "">, string> = {
  essential: "text-blue-600 dark:text-blue-400",
  athletes: "text-green-600 dark:text-green-400",
  fitness: "text-green-600 dark:text-green-400",
  average: "text-amber-600 dark:text-amber-400",
  obese: "text-red-600 dark:text-red-400",
};

const ACTIVE_BTN = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const locale = container.dataset.locale ?? "en";
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const btnMetric = get<HTMLButtonElement>("data-btn-metric");
  const btnImperial = get<HTMLButtonElement>("data-btn-imperial");
  const sexSelect = get<HTMLSelectElement>("data-sex");
  const ageEl = get<HTMLInputElement>("data-age");

  const metricWrap = get("data-metric-inputs");
  const imperialWrap = get("data-imperial-inputs");
  const heightCmEl = get<HTMLInputElement>("data-height-cm");
  const weightKgEl = get<HTMLInputElement>("data-weight-kg");
  const neckCmEl = get<HTMLInputElement>("data-neck-cm");
  const waistCmEl = get<HTMLInputElement>("data-waist-cm");
  const hipCmEl = get<HTMLInputElement>("data-hip-cm");

  const heightFtEl = get<HTMLInputElement>("data-height-ft");
  const heightInEl = get<HTMLInputElement>("data-height-in");
  const weightLbsEl = get<HTMLInputElement>("data-weight-lbs");
  const neckInEl = get<HTMLInputElement>("data-neck-in");
  const waistInEl = get<HTMLInputElement>("data-waist-in");
  const hipInEl = get<HTMLInputElement>("data-hip-in");

  // Hip girth only enters the women's formula, so both unit panels hide their hip
  // field for men instead of asking for a measurement that changes nothing.
  const hipFields = [...container.querySelectorAll<HTMLElement>("[data-hip-field]")];

  const navyEl = get("data-navy");
  const categoryEl = get("data-category");
  const bmiMethodEl = get("data-bmi-method");
  const bmiEl = get("data-bmi");
  const fatMassEl = get("data-fat-mass");
  const leanMassEl = get("data-lean-mass");
  const noteEl = get("data-note");

  let isMetric = true;

  const num = (el: HTMLInputElement | null) => readNum(el);
  /** Optional fields read as 0, which the engine treats as "not measured". */
  const optional = (el: HTMLInputElement | null) => readNumOr(el, 0);

  function setBtn(btn: HTMLButtonElement | null, active: boolean) {
    if (!btn) return;
    btn.className = `px-4 py-1.5 text-sm font-medium rounded-lg transition-colors ${active ? ACTIVE_BTN : INACTIVE_BTN}`;
    btn.setAttribute("aria-pressed", String(active));
  }

  function readMeasurements() {
    const sex: Sex = sexSelect?.value === "female" ? "female" : "male";
    const age = num(ageEl);

    if (isMetric) {
      return {
        sex,
        age,
        heightCm: optional(heightCmEl),
        weightKg: optional(weightKgEl),
        neckCm: optional(neckCmEl),
        waistCm: optional(waistCmEl),
        hipCm: optional(hipCmEl),
      };
    }

    const ft = optional(heightFtEl);
    const inch = optional(heightInEl);
    return {
      sex,
      age,
      heightCm: feetInchesToCm(ft, inch),
      weightKg: lbsToKg(optional(weightLbsEl)),
      neckCm: inchesToCm(optional(neckInEl)),
      waistCm: inchesToCm(optional(waistInEl)),
      hipCm: inchesToCm(optional(hipInEl)),
    };
  }

  /** Results are computed in kg and displayed back in whichever unit is selected. */
  const toDisplayWeight = (kg: number) => (isMetric ? kg : kg / 0.45359237);
  const weightUnit = () => (isMetric ? labels.kg : labels.lbs);

  const pct = (n: number) => `${decimal.format(n)}%`;
  const mass = (kg: number) => `${decimal.format(toDisplayWeight(kg))} ${weightUnit()}`;

  function update() {
    const input = readMeasurements();
    const result = calculateBodyFat(input);

    if (navyEl) navyEl.textContent = result.navyPercent !== null ? pct(result.navyPercent) : "—";

    if (categoryEl) {
      const key = result.category;
      categoryEl.textContent = key ? labels[key] : "";
      categoryEl.className = `text-sm font-semibold ${key ? CATEGORY_CLASS[key] : ""}`;
    }

    if (bmiMethodEl) {
      bmiMethodEl.textContent = result.bmiPercent !== null ? pct(result.bmiPercent) : "—";
    }
    if (bmiEl) bmiEl.textContent = result.bmi !== null ? decimal.format(result.bmi) : "—";
    if (fatMassEl) fatMassEl.textContent = result.fatMassKg !== null ? mass(result.fatMassKg) : "—";
    if (leanMassEl) {
      leanMassEl.textContent = result.leanMassKg !== null ? mass(result.leanMassKg) : "—";
    }
    if (noteEl) {
      // The BMI estimate needs only height and weight, so it appears first; the note
      // explains why the headline figure is still blank.
      noteEl.textContent =
        result.navyPercent === null && result.bmi !== null ? labels.needTape : "";
    }
  }

  function applySex() {
    const isFemale = sexSelect?.value === "female";
    for (const field of hipFields) field.classList.toggle("hidden", !isFemale);
    update();
  }

  function switchUnit(metric: boolean) {
    isMetric = metric;
    setBtn(btnMetric, metric);
    setBtn(btnImperial, !metric);
    metricWrap?.classList.toggle("hidden", !metric);
    imperialWrap?.classList.toggle("hidden", metric);
    update();
  }

  const inputs = [
    ageEl,
    heightCmEl,
    weightKgEl,
    neckCmEl,
    waistCmEl,
    hipCmEl,
    heightFtEl,
    heightInEl,
    weightLbsEl,
    neckInEl,
    waistInEl,
    hipInEl,
  ];
  for (const el of inputs) el?.addEventListener("input", update);
  bindArrowStep(ageEl, { min: 18, max: 110 });
  for (const el of [heightFtEl, heightInEl]) bindArrowStep(el, { min: 0 });
  for (const el of [
    heightCmEl,
    weightKgEl,
    neckCmEl,
    waistCmEl,
    hipCmEl,
    weightLbsEl,
    neckInEl,
    waistInEl,
    hipInEl,
  ]) {
    bindArrowStep(el, { min: 1 });
  }

  sexSelect?.addEventListener("change", applySex);
  btnMetric?.addEventListener("click", () => switchUnit(true));
  btnImperial?.addEventListener("click", () => switchUnit(false));

  setBtn(btnMetric, true);
  setBtn(btnImperial, false);
  applySex();
}
