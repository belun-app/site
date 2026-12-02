import {
  type PayPeriod,
  type SalaryBreakdown,
  calculateSalary,
} from "@belun/tool-engines/math/salary-to-hourly-calculator";
import { bindArrowStep, readNum, readNumOr } from "../../lib/num";

const PERIODS: PayPeriod[] = [
  "hourly",
  "daily",
  "weekly",
  "biweekly",
  "semiMonthly",
  "monthly",
  "quarterly",
  "annual",
];

const isPeriod = (value: string): value is PayPeriod => (PERIODS as string[]).includes(value);

interface Labels {
  /** "{n} days off out of {total} scheduled" */
  timeOff: string;
  noTimeOff: string;
  /** "{n} more per hour than the headline rate" */
  paidLeaveGain: string;
  paidLeaveSame: string;
}

const DEFAULT_LABELS: Labels = {
  timeOff: "{off} days off, {worked} days and {hours} hours actually worked",
  noTimeOff: "No time off entered — worked hours equal scheduled hours.",
  paidLeaveGain: "{n} above the headline rate, because the time off is paid",
  paidLeaveSame: "Same as the headline rate while no time off is entered",
};

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const locale = container.dataset.locale ?? "en";
  const amountEl = get<HTMLInputElement>("data-amount");
  const periodEl = get<HTMLSelectElement>("data-period");
  const currencyEl = get<HTMLSelectElement>("data-currency");
  const hoursEl = get<HTMLInputElement>("data-hours-week");
  const daysEl = get<HTMLInputElement>("data-days-week");
  const holidaysEl = get<HTMLInputElement>("data-holidays");
  const vacationEl = get<HTMLInputElement>("data-vacation");

  const headlineEl = get("data-headline");
  const headlineHourlyEl = get("data-headline-hourly");
  const effectiveEl = get("data-effective-hourly");
  const effectiveNoteEl = get("data-effective-note");
  const workedNoteEl = get("data-worked-note");
  const dayValueEl = get("data-day-value");
  const workedHoursEl = get("data-worked-hours");
  const workedDaysEl = get("data-worked-days");

  // Each table row addresses its own cell, so a page can print any subset of the
  // eight pay periods without the mount knowing about the markup.
  const unadjustedCells = [...container.querySelectorAll<HTMLElement>("[data-unadjusted]")];
  const adjustedCells = [...container.querySelectorAll<HTMLElement>("[data-adjusted]")];

  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  let money = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });

  function rebuildMoney() {
    const currency = currencyEl?.value || "USD";
    try {
      money = new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
      });
    } catch {
      money = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });
    }
  }

  const num = (el: HTMLInputElement | null) => readNum(el);
  const optional = (el: HTMLInputElement | null) => readNumOr(el, 0);

  function writeCells(cells: HTMLElement[], attr: "unadjusted" | "adjusted", b: SalaryBreakdown) {
    for (const cell of cells) {
      const key = cell.dataset[attr] as keyof SalaryBreakdown | undefined;
      cell.textContent = key && key in b ? money.format(b[key]) : "—";
    }
  }

  function clear() {
    for (const cell of [...unadjustedCells, ...adjustedCells]) cell.textContent = "—";
    for (const el of [headlineEl, headlineHourlyEl, effectiveEl, dayValueEl]) {
      if (el) el.textContent = "—";
    }
    for (const el of [workedHoursEl, workedDaysEl]) if (el) el.textContent = "—";
    if (effectiveNoteEl) effectiveNoteEl.textContent = "";
    if (workedNoteEl) workedNoteEl.textContent = "";
  }

  function update() {
    rebuildMoney();

    const rawPeriod = periodEl?.value ?? "annual";
    const result = calculateSalary({
      amount: num(amountEl),
      period: isPeriod(rawPeriod) ? rawPeriod : "annual",
      hoursPerWeek: num(hoursEl),
      daysPerWeek: num(daysEl),
      holidaysPerYear: optional(holidaysEl),
      vacationDaysPerYear: optional(vacationEl),
    });

    if (!result.valid) {
      clear();
      return;
    }

    writeCells(unadjustedCells, "unadjusted", result.unadjusted);
    writeCells(adjustedCells, "adjusted", result.adjusted);

    if (headlineEl) headlineEl.textContent = money.format(result.unadjusted.annual);
    if (headlineHourlyEl) headlineHourlyEl.textContent = money.format(result.unadjusted.hourly);
    if (dayValueEl) dayValueEl.textContent = money.format(result.dayValue);
    if (workedHoursEl) workedHoursEl.textContent = decimal.format(result.workedHours);
    if (workedDaysEl) workedDaysEl.textContent = decimal.format(result.workedDays);

    if (effectiveEl) effectiveEl.textContent = money.format(result.effectiveHourlyPaidLeave);

    if (effectiveNoteEl) {
      const gap = result.effectiveHourlyPaidLeave - result.unadjusted.hourly;
      effectiveNoteEl.textContent =
        gap < 0.005 ? labels.paidLeaveSame : labels.paidLeaveGain.replace("{n}", money.format(gap));
    }

    if (workedNoteEl) {
      workedNoteEl.textContent =
        result.daysOff === 0
          ? labels.noTimeOff
          : labels.timeOff
              .replace("{off}", whole.format(result.daysOff))
              .replace("{worked}", whole.format(result.workedDays))
              .replace("{hours}", whole.format(result.workedHours));
    }
  }

  const inputs = [amountEl, hoursEl, daysEl, holidaysEl, vacationEl];
  for (const el of inputs) el?.addEventListener("input", update);
  bindArrowStep(amountEl, { min: 0 });
  bindArrowStep(hoursEl, { min: 1, max: 168 });
  bindArrowStep(daysEl, { min: 1, max: 7 });
  bindArrowStep(holidaysEl, { min: 0 });
  bindArrowStep(vacationEl, { min: 0 });
  periodEl?.addEventListener("change", update);
  currencyEl?.addEventListener("change", update);

  update();
}
