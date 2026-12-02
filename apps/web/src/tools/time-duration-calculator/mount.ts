import {
  type DurationSumItem,
  durationBetween,
  shiftTime,
  sumDurations,
} from "@belun/tool-engines/math/time-duration-calculator";
import { bindArrowStep, formatInt, formatNumber, readNumOr } from "../../lib/num";
import { countOf, plural } from "../../lib/plural";

export function mount(container: HTMLElement): void {
  const startInput = container.querySelector<HTMLInputElement>("[data-start]");
  const endInput = container.querySelector<HTMLInputElement>("[data-end]");
  const breakInput = container.querySelector<HTMLInputElement>("[data-break]");
  const shiftStartInput = container.querySelector<HTMLInputElement>("[data-shift-start]");
  const shiftDirSelect = container.querySelector<HTMLSelectElement>("[data-shift-dir]");
  const shiftHoursInput = container.querySelector<HTMLInputElement>("[data-shift-hours]");
  const shiftMinutesInput = container.querySelector<HTMLInputElement>("[data-shift-minutes]");
  if (
    !startInput ||
    !endInput ||
    !breakInput ||
    !shiftStartInput ||
    !shiftDirSelect ||
    !shiftHoursInput ||
    !shiftMinutesInput
  ) {
    return;
  }

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const outs = {
    durHm: get("data-dur-hm"),
    durDecimal: get("data-dur-decimal"),
    durMinutes: get("data-dur-minutes"),
    overnight: get("data-overnight"),
    shiftResult: get("data-shift-result"),
    shiftDayWrap: get("data-shift-day-wrap"),
    shiftDay: get("data-shift-day"),
    shiftDayUnit: get("data-shift-day-unit"),
  };

  const num = (input: HTMLInputElement): number => readNumOr(input, 0);

  function updateDuration() {
    const result = durationBetween(startInput.value, endInput.value, num(breakInput));
    if (outs.durHm) {
      const hm = `${result.hours}:${String(result.minutes).padStart(2, "0")}`;
      outs.durHm.textContent = result.valid ? hm : "—";
    }
    if (outs.durDecimal) {
      outs.durDecimal.textContent = result.valid ? formatNumber(result.decimalHours) : "—";
    }
    if (outs.durMinutes) {
      outs.durMinutes.textContent = result.valid ? formatInt(result.totalMinutes) : "—";
    }
    if (outs.overnight) outs.overnight.classList.toggle("hidden", !result.crossesMidnight);
  }

  function updateShift() {
    const direction = shiftDirSelect.value === "subtract" ? "subtract" : "add";
    const result = shiftTime(
      shiftStartInput.value,
      num(shiftHoursInput),
      num(shiftMinutesInput),
      direction,
    );
    if (outs.shiftResult) outs.shiftResult.textContent = result.valid ? result.time : "—";
    if (outs.shiftDayWrap) {
      outs.shiftDayWrap.classList.toggle("hidden", !result.valid || result.dayOffset === 0);
    }
    if (outs.shiftDay) {
      const offset = result.dayOffset;
      outs.shiftDay.textContent = offset > 0 ? `+${offset}` : String(offset);
    }
    if (outs.shiftDayUnit?.dataset.forms) {
      outs.shiftDayUnit.textContent = plural(
        Math.abs(result.dayOffset),
        outs.shiftDayUnit.dataset.forms,
      );
    }
  }

  for (const input of [startInput, endInput, breakInput]) {
    input.addEventListener("input", updateDuration);
    input.addEventListener("change", updateDuration);
  }
  for (const input of [shiftStartInput, shiftDirSelect, shiftHoursInput, shiftMinutesInput]) {
    input.addEventListener("input", updateShift);
    input.addEventListener("change", updateShift);
  }
  for (const input of [breakInput, shiftHoursInput, shiftMinutesInput]) {
    bindArrowStep(input, { min: 0 });
  }
  updateDuration();
  updateShift();
}

/**
 * "Add up times": rows of durations ("1:45", "2ч 30м", "90 мин") with + or −,
 * totalled with the 60-minute carry. Texts and plural forms come from the
 * container's data-* attributes, so the page language decides every word.
 */
export function mountSum(container: HTMLElement): void {
  const rowsEl = container.querySelector<HTMLElement>("[data-sum-rows]");
  const template = container.querySelector<HTMLTemplateElement>("[data-sum-template]");
  if (!rowsEl || !template) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const totalEl = get("data-sum-total");
  const decimalEl = get("data-sum-decimal");
  const minutesEl = get("data-sum-minutes");
  const wordsEl = get("data-sum-words");
  const errorEl = get("data-sum-error");
  const d = container.dataset;

  function addRow(value = "", sign: "1" | "-1" = "1") {
    const fragment = template.content.cloneNode(true) as DocumentFragment;
    const row = fragment.querySelector<HTMLElement>("[data-sum-row]");
    if (!row) return;
    const input = row.querySelector<HTMLInputElement>("[data-sum-value]");
    const select = row.querySelector<HTMLSelectElement>("[data-sum-sign]");
    if (input) input.value = value;
    if (select) select.value = sign;
    rowsEl.appendChild(fragment);
  }

  function rows() {
    return Array.from(rowsEl.querySelectorAll<HTMLElement>("[data-sum-row]"));
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  function update() {
    const all = rows();
    const items: DurationSumItem[] = all.map((row) => ({
      sign: row.querySelector<HTMLSelectElement>("[data-sum-sign]")?.value === "-1" ? -1 : 1,
      text: row.querySelector<HTMLInputElement>("[data-sum-value]")?.value ?? "",
    }));
    const r = sumDurations(items);

    all.forEach((row, i) => {
      const input = row.querySelector<HTMLInputElement>("[data-sum-value]");
      const bad = r.invalid.includes(i);
      input?.classList.toggle("ring-2", bad);
      input?.classList.toggle("ring-red-400", bad);
      input?.setAttribute("aria-invalid", String(bad));
    });

    const ok = r.counted > 0;
    const minus = r.negative ? "−" : "";
    const clock = r.hasSeconds
      ? `${r.hours}:${pad(r.minutes)}:${pad(r.seconds)}`
      : `${r.hours}:${pad(r.minutes)}`;
    if (totalEl) totalEl.textContent = ok ? `${minus}${clock}` : "—";
    if (decimalEl) decimalEl.textContent = ok ? formatNumber(r.decimalHours) : "—";
    if (minutesEl) minutesEl.textContent = ok ? formatNumber(r.totalMinutes) : "—";
    if (wordsEl) {
      const parts = [
        r.hours ? countOf(r.hours, d.formsHour) : "",
        r.minutes ? countOf(r.minutes, d.formsMinute) : "",
        r.seconds ? countOf(r.seconds, d.formsSecond) : "",
      ].filter(Boolean);
      const words = parts.length ? parts.join(" ") : countOf(0, d.formsMinute);
      wordsEl.textContent = ok ? `${r.negative ? `${d.labelMinus ?? "minus"} ` : ""}${words}` : "";
    }
    if (errorEl) {
      errorEl.textContent = r.invalid.length
        ? (d.msgInvalid ?? "Row {n} could not be read.").replace(
            "{n}",
            r.invalid.map((i) => String(i + 1)).join(", "),
          )
        : "";
      errorEl.classList.toggle("hidden", r.invalid.length === 0);
    }
  }

  rowsEl.addEventListener("input", update);
  rowsEl.addEventListener("change", update);
  rowsEl.addEventListener("click", (event) => {
    const btn = (event.target as HTMLElement).closest("[data-sum-remove]");
    const row = btn?.closest<HTMLElement>("[data-sum-row]");
    if (!row) return;
    if (rows().length > 1) row.remove();
    else {
      const input = row.querySelector<HTMLInputElement>("[data-sum-value]");
      if (input) input.value = "";
    }
    update();
  });
  get("data-sum-add")?.addEventListener("click", () => {
    addRow();
    update();
    const inputs = rowsEl.querySelectorAll<HTMLInputElement>("[data-sum-value]");
    inputs[inputs.length - 1]?.focus();
  });
  get("data-sum-clear")?.addEventListener("click", () => {
    rowsEl.replaceChildren();
    for (let i = 0; i < 3; i++) addRow();
    update();
  });

  // The FAQ example: 2:45 + 1:30 = 4:15.
  for (const value of (d.sumExample ?? "2:45|1:30|").split("|")) addRow(value);
  update();
}
