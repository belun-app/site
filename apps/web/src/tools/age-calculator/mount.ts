import { calculateAge } from "@belun/tool-engines/math/age-calculator";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const birthdateInput = container.querySelector<HTMLInputElement>("[data-birthdate]");
  const asOfInput = container.querySelector<HTMLInputElement>("[data-as-of]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  if (!birthdateInput || !resultEl) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    years: get("data-years"),
    months: get("data-months"),
    days: get("data-days"),
    totalDays: get("data-total-days"),
    nextBirthday: get("data-next-birthday"),
    weekday: get("data-weekday"),
  };

  // Pre-fill as-of with today
  if (asOfInput && !asOfInput.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    asOfInput.value = `${yyyy}-${mm}-${dd}`;
  }

  function update() {
    const birthdate = birthdateInput?.value;
    if (!birthdate) {
      resultEl?.classList.add("hidden");
      return;
    }

    const asOf = asOfInput?.value || undefined;
    const result = calculateAge(birthdate, asOf);

    if (result.years === 0 && result.months === 0 && result.days === 0 && result.totalDays === 0) {
      resultEl?.classList.add("hidden");
      return;
    }

    resultEl?.classList.remove("hidden");

    if (els.years) els.years.textContent = String(result.years);
    if (els.months) els.months.textContent = String(result.months);
    if (els.days) els.days.textContent = String(result.days);
    if (els.totalDays) els.totalDays.textContent = formatInt(result.totalDays);
    if (els.nextBirthday) {
      els.nextBirthday.textContent =
        result.nextBirthdayDays === 0 ? "Today!" : `${result.nextBirthdayDays} days`;
    }
    if (els.weekday) els.weekday.textContent = result.weekdayBorn;
  }

  birthdateInput.addEventListener("change", update);
  if (asOfInput) asOfInput.addEventListener("change", update);
}
