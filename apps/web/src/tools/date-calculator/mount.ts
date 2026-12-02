import { type DateDirection, calculateDate } from "@belun/tool-engines/math/date-calculator";
import { bindCopy } from "../../lib/copy";

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function mount(container: HTMLElement): void {
  const startInput = container.querySelector<HTMLInputElement>("[data-start]");
  if (!startInput) return;

  const locale = container.dataset.locale ?? "en";
  const number = new Intl.NumberFormat(locale);
  const longDate = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const weekdayName = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });

  const field = (attr: string) => container.querySelector<HTMLInputElement>(`[${attr}]`);
  const out = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const inputs = {
    years: field("data-years-input"),
    months: field("data-months-input"),
    weeks: field("data-weeks-input"),
    days: field("data-days-input"),
    business: field("data-business"),
  };

  const direction = [...container.querySelectorAll<HTMLInputElement>("[data-direction]")];
  const els = {
    date: out("data-result-date"),
    iso: out("data-result-iso"),
    weekday: out("data-result-weekday"),
    offset: out("data-total-offset"),
    dayOfYear: out("data-day-of-year"),
    isoWeek: out("data-iso-week"),
    daysLeft: out("data-days-left"),
    skipped: out("data-weekend-skipped"),
    skippedRow: out("data-weekend-skipped-row"),
    leap: out("data-leap-year"),
  };

  const yesText = container.dataset.yes ?? "yes";
  const noText = container.dataset.no ?? "no";
  const placeholder = container.dataset.placeholder ?? "—";

  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");

  if (!startInput.value) startInput.value = todayIso();

  const read = (el: HTMLInputElement | null): number => {
    const value = Number(el?.value ?? 0);
    return Number.isFinite(value) ? value : 0;
  };

  function update() {
    const chosen = direction.find((radio) => radio.checked)?.value;
    const result = calculateDate(
      startInput?.value ?? "",
      {
        years: read(inputs.years),
        months: read(inputs.months),
        weeks: read(inputs.weeks),
        days: read(inputs.days),
      },
      (chosen === "subtract" ? "subtract" : "add") as DateDirection,
      inputs.business?.checked ?? false,
    );

    if (!result.isValid) {
      if (els.date) els.date.textContent = placeholder;
      if (els.iso) els.iso.textContent = placeholder;
      if (els.weekday) els.weekday.textContent = placeholder;
      for (const el of [els.offset, els.dayOfYear, els.isoWeek, els.daysLeft, els.skipped]) {
        if (el) el.textContent = "0";
      }
      if (els.leap) els.leap.textContent = noText;
      if (els.skippedRow) els.skippedRow.hidden = true;
      return;
    }

    const utcNoon = new Date(`${result.date}T00:00:00Z`);

    if (els.date) els.date.textContent = longDate.format(utcNoon);
    if (els.iso) els.iso.textContent = result.date;
    if (els.weekday) els.weekday.textContent = weekdayName.format(utcNoon);
    if (els.offset) {
      const sign = result.totalDaysOffset > 0 ? "+" : "";
      els.offset.textContent = sign + number.format(result.totalDaysOffset);
    }
    if (els.dayOfYear) els.dayOfYear.textContent = number.format(result.dayOfYear);
    if (els.isoWeek) els.isoWeek.textContent = String(result.isoWeek);
    if (els.daysLeft) els.daysLeft.textContent = number.format(result.daysLeftInYear);
    if (els.skipped) els.skipped.textContent = number.format(result.weekendDaysSkipped);
    if (els.leap) els.leap.textContent = result.isLeapYear ? yesText : noText;
    if (els.skippedRow) els.skippedRow.hidden = !(inputs.business?.checked ?? false);
  }

  const watched = [startInput, inputs.years, inputs.months, inputs.weeks, inputs.days];
  for (const el of watched) {
    el?.addEventListener("input", update);
    el?.addEventListener("change", update);
  }
  inputs.business?.addEventListener("change", update);
  for (const radio of direction) radio.addEventListener("change", update);

  container.querySelector<HTMLButtonElement>("[data-today]")?.addEventListener("click", () => {
    startInput.value = todayIso();
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-reset]")?.addEventListener("click", () => {
    startInput.value = todayIso();
    for (const el of [inputs.years, inputs.months, inputs.weeks, inputs.days]) {
      if (el) el.value = "0";
    }
    if (inputs.business) inputs.business.checked = false;
    const addRadio = direction.find((radio) => radio.value === "add");
    if (addRadio) addRadio.checked = true;
    update();
  });

  bindCopy(copyBtn, () => {
    const text = els.iso?.textContent ?? "";
    return text === placeholder ? "" : text;
  });

  update();
}
