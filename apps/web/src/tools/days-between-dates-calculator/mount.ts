import { daysBetweenDates } from "@belun/tool-engines/math/days-between-dates-calculator";
import { formatInt } from "../../lib/num";

function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function mount(container: HTMLElement): void {
  const startInput = container.querySelector<HTMLInputElement>("[data-start]");
  const endInput = container.querySelector<HTMLInputElement>("[data-end]");
  const includeEnd = container.querySelector<HTMLInputElement>("[data-include-end]");
  const swapBtn = container.querySelector<HTMLButtonElement>("[data-swap]");
  if (!startInput || !endInput) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    totalDays: get("data-total-days"),
    fullWeeks: get("data-full-weeks"),
    weekRemainder: get("data-week-remainder"),
    totalMonths: get("data-total-months"),
    years: get("data-years"),
    months: get("data-months"),
    days: get("data-days"),
    weekdays: get("data-weekdays"),
    weekendDays: get("data-weekend-days"),
  };

  const todayIso = toIsoDate(new Date());
  if (!startInput.value) startInput.value = todayIso;
  if (!endInput.value) endInput.value = todayIso;

  function update() {
    const result = daysBetweenDates(
      startInput?.value ?? "",
      endInput?.value ?? "",
      includeEnd?.checked ?? false,
    );

    if (els.totalDays) els.totalDays.textContent = formatInt(result.totalDays);
    if (els.fullWeeks) els.fullWeeks.textContent = formatInt(result.fullWeeks);
    if (els.weekRemainder) els.weekRemainder.textContent = String(result.weekRemainderDays);
    if (els.totalMonths) els.totalMonths.textContent = formatInt(result.totalMonths);
    if (els.years) els.years.textContent = String(result.years);
    if (els.months) els.months.textContent = String(result.months);
    if (els.days) els.days.textContent = String(result.days);
    if (els.weekdays) els.weekdays.textContent = formatInt(result.weekdays);
    if (els.weekendDays) els.weekendDays.textContent = formatInt(result.weekendDays);
  }

  startInput.addEventListener("input", update);
  startInput.addEventListener("change", update);
  endInput.addEventListener("input", update);
  endInput.addEventListener("change", update);
  includeEnd?.addEventListener("change", update);

  swapBtn?.addEventListener("click", () => {
    const start = startInput.value;
    startInput.value = endInput.value;
    endInput.value = start;
    update();
  });

  update();
}
