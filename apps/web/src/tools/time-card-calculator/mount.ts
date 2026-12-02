import {
  type TimeCardDay,
  type TimeCardResult,
  calculateTimeCard,
  formatDuration,
} from "@belun/tool-engines/math/time-card-calculator";
import { copyWithFeedback } from "../../lib/copy";
import { bindArrowStep, parseNum, readNum, readNumOr } from "../../lib/num";

const INVALID_CLASSES = ["ring-2", "ring-red-400"];

/** A believable week: a short Friday, a long Wednesday, and an unpaid lunch. */
const EXAMPLE = [
  { in1: "08:30", out1: "12:00", in2: "12:45", out2: "17:00", breakMinutes: "0" },
  { in1: "08:30", out1: "12:00", in2: "12:30", out2: "17:30", breakMinutes: "0" },
  { in1: "08:00", out1: "13:00", in2: "13:30", out2: "18:30", breakMinutes: "0" },
  { in1: "09:00", out1: "17:30", in2: "", out2: "", breakMinutes: "30" },
  { in1: "08:30", out1: "14:00", in2: "", out2: "", breakMinutes: "0" },
  { in1: "", out1: "", in2: "", out2: "", breakMinutes: "0" },
  { in1: "", out1: "", in2: "", out2: "", breakMinutes: "0" },
];

interface RowEls {
  root: HTMLElement;
  label: string;
  in1: HTMLInputElement | null;
  out1: HTMLInputElement | null;
  in2: HTMLInputElement | null;
  out2: HTMLInputElement | null;
  break: HTMLInputElement | null;
  total: HTMLElement | null;
  decimal: HTMLElement | null;
  pay: HTMLElement | null;
  note: HTMLElement | null;
}

const STORAGE_KEY = "belun:time-card";

export function mount(container: HTMLElement): void {
  const rowsEl = container.querySelector<HTMLElement>("[data-rows]");
  if (!rowsEl) return;

  const locale = container.dataset.locale ?? "en";
  const currency = container.dataset.currency ?? "USD";
  // Optional per-page settings; the defaults are what every page used before.
  const storageKey = container.dataset.storageKey ?? STORAGE_KEY;
  const exampleRate = container.dataset.exampleRate ?? "22";
  const otLabel = container.dataset.otLabel ?? "OT";

  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const payRateEl = container.querySelector<HTMLInputElement>("[data-pay-rate]");
  const multiplierEl = container.querySelector<HTMLInputElement>("[data-ot-multiplier]");
  const dailyOtEl = container.querySelector<HTMLInputElement>("[data-daily-ot]");
  const weeklyOtEl = container.querySelector<HTMLInputElement>("[data-weekly-ot]");
  const roundToEl = container.querySelector<HTMLSelectElement>("[data-round-to]");
  /** Second overtime step (e.g. Russian Labour Code art. 152). Absent → single rate. */
  const tierHoursEl = container.querySelector<HTMLInputElement>("[data-ot-tier-hours]");
  const tierMultiplierEl = container.querySelector<HTMLInputElement>("[data-ot-tier-multiplier]");

  const out = (name: string) => container.querySelector<HTMLElement>(`[data-${name}]`);
  const totalClockEl = out("total-clock");
  const totalDecimalEl = out("total-decimal");
  const regularHoursEl = out("regular-hours");
  const overtimeHoursEl = out("overtime-hours");
  const totalBreakEl = out("total-break");
  const daysWorkedEl = out("days-worked");
  const averageDayEl = out("average-day");
  const longestDayEl = out("longest-day");
  const regularPayEl = out("regular-pay");
  const overtimePayEl = out("overtime-pay");
  const totalPayEl = out("total-pay");
  const effectiveRateEl = out("effective-rate");
  const weeklyOtHoursEl = out("weekly-ot-hours");
  const overtimeHighEl = out("overtime-high-hours");

  const payBlocks = [...container.querySelectorAll<HTMLElement>("[data-pay-block]")];
  const invalidNote = out("invalid-note");
  const midnightNote = out("midnight-note");
  const weeklyOtNote = out("weekly-ot-note");

  function rows(): RowEls[] {
    return [...rowsEl.querySelectorAll<HTMLElement>("[data-day]")].map((root) => ({
      root,
      label: root.dataset.day ?? "",
      in1: root.querySelector<HTMLInputElement>("[data-in1]"),
      out1: root.querySelector<HTMLInputElement>("[data-out1]"),
      in2: root.querySelector<HTMLInputElement>("[data-in2]"),
      out2: root.querySelector<HTMLInputElement>("[data-out2]"),
      break: root.querySelector<HTMLInputElement>("[data-break]"),
      total: root.querySelector<HTMLElement>("[data-day-total]"),
      decimal: root.querySelector<HTMLElement>("[data-day-decimal]"),
      pay: root.querySelector<HTMLElement>("[data-day-pay]"),
      note: root.querySelector<HTMLElement>("[data-day-note]"),
    }));
  }

  function readRow(row: RowEls): TimeCardDay {
    return {
      in1: row.in1?.value ?? "",
      out1: row.out1?.value ?? "",
      in2: row.in2?.value ?? "",
      out2: row.out2?.value ?? "",
      breakMinutes: row.break?.value ?? "",
    };
  }

  function writeRow(row: RowEls, day: TimeCardDay) {
    if (row.in1) row.in1.value = day.in1;
    if (row.out1) row.out1.value = day.out1;
    if (row.in2) row.in2.value = day.in2;
    if (row.out2) row.out2.value = day.out2;
    if (row.break) row.break.value = String(day.breakMinutes ?? "");
  }

  let last: TimeCardResult | null = null;

  function update() {
    const all = rows();
    const input = all.map(readRow);
    const rate = readNumOr(payRateEl, 0);

    // Numbers are parsed here, in the page language ("1,5" on RU, "1,000" on EN);
    // the engine's own string fallback cannot tell the two apart. NaN = blank.
    const result = calculateTimeCard(
      input.map((day) => ({ ...day, breakMinutes: parseNum(String(day.breakMinutes)) })),
      {
        payRate: rate,
        overtimeMultiplier: readNum(multiplierEl),
        dailyOvertimeAfter: readNum(dailyOtEl),
        weeklyOvertimeAfter: readNum(weeklyOtEl),
        roundTo: roundToEl?.value ?? "0",
        overtimeTierHours: tierHoursEl ? readNum(tierHoursEl) : undefined,
        overtimeTierMultiplier: tierMultiplierEl ? readNum(tierMultiplierEl) : undefined,
      },
    );
    last = result;

    result.days.forEach((day, i) => {
      const row = all[i];
      if (!row) return;

      for (const field of [row.in1, row.out1, row.in2, row.out2]) {
        if (!field) continue;
        const bad = day.invalid && field.value.trim().length > 0;
        field.classList.toggle(INVALID_CLASSES[0], bad);
        field.classList.toggle(INVALID_CLASSES[1], bad);
      }

      const show = day.used && !day.invalid;
      if (row.total) row.total.textContent = show ? day.clock : "—";
      if (row.decimal) row.decimal.textContent = show ? decimal.format(day.decimalHours) : "—";
      if (row.pay) {
        const high = day.overtimeHighMinutes;
        const dayPay =
          day.regularMinutes / 60 +
          ((day.overtimeMinutes - high) / 60) * otMultiplier() +
          (high / 60) * tierMultiplier();
        row.pay.textContent = show && rate > 0 ? money.format(dayPay * rate) : "—";
      }
      row.note?.classList.toggle("hidden", !(show && day.crossesMidnight));
    });

    if (totalClockEl) totalClockEl.textContent = result.totalClock;
    if (totalDecimalEl) totalDecimalEl.textContent = decimal.format(result.totalDecimalHours);
    if (regularHoursEl) regularHoursEl.textContent = formatDuration(result.regularMinutes);
    if (overtimeHoursEl) overtimeHoursEl.textContent = formatDuration(result.overtimeMinutes);
    if (overtimeHighEl) overtimeHighEl.textContent = formatDuration(result.overtimeHighMinutes);
    if (totalBreakEl) totalBreakEl.textContent = formatDuration(result.totalBreakMinutes);
    if (daysWorkedEl) daysWorkedEl.textContent = String(result.daysWorked);
    if (averageDayEl) averageDayEl.textContent = formatDuration(result.averageDailyMinutes);
    if (longestDayEl) longestDayEl.textContent = formatDuration(result.longestDayMinutes);

    if (regularPayEl) regularPayEl.textContent = money.format(result.regularPay);
    if (overtimePayEl) overtimePayEl.textContent = money.format(result.overtimePay);
    if (totalPayEl) totalPayEl.textContent = money.format(result.totalPay);
    if (effectiveRateEl) effectiveRateEl.textContent = money.format(result.effectiveRate);

    for (const block of payBlocks) block.classList.toggle("hidden", rate <= 0);
    invalidNote?.classList.toggle("hidden", !result.hasInvalid);
    midnightNote?.classList.toggle("hidden", !result.anyCrossesMidnight);
    weeklyOtNote?.classList.toggle("hidden", result.weeklyOvertimeMinutes <= 0);
    if (weeklyOtHoursEl) {
      weeklyOtHoursEl.textContent = formatDuration(result.weeklyOvertimeMinutes);
    }

    save(input);
  }

  function otMultiplier(): number {
    const parsed = readNum(multiplierEl);
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1.5;
  }

  function tierMultiplier(): number {
    const parsed = readNum(tierMultiplierEl);
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : otMultiplier();
  }

  /** The card is typed over a whole week, so it survives a refresh — locally. */
  function save(days: TimeCardDay[]) {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          days,
          payRate: payRateEl?.value ?? "",
          multiplier: multiplierEl?.value ?? "",
          dailyOt: dailyOtEl?.value ?? "",
          weeklyOt: weeklyOtEl?.value ?? "",
          roundTo: roundToEl?.value ?? "",
          ...(tierHoursEl ? { tierHours: tierHoursEl.value } : {}),
          ...(tierMultiplierEl ? { tierMultiplier: tierMultiplierEl.value } : {}),
        }),
      );
    } catch {
      // Private mode or a full quota — the calculator works without saving.
    }
  }

  function restore() {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(storageKey);
    } catch {
      return;
    }
    if (!stored) return;

    try {
      const parsed = JSON.parse(stored) as {
        days?: TimeCardDay[];
        payRate?: string;
        multiplier?: string;
        dailyOt?: string;
        weeklyOt?: string;
        roundTo?: string;
        tierHours?: string;
        tierMultiplier?: string;
      };
      const all = rows();
      parsed.days?.forEach((day, i) => {
        if (all[i] && day) writeRow(all[i], day);
      });
      if (payRateEl && parsed.payRate !== undefined) payRateEl.value = parsed.payRate;
      if (multiplierEl && parsed.multiplier) multiplierEl.value = parsed.multiplier;
      if (dailyOtEl && parsed.dailyOt !== undefined) dailyOtEl.value = parsed.dailyOt;
      if (weeklyOtEl && parsed.weeklyOt !== undefined) weeklyOtEl.value = parsed.weeklyOt;
      if (roundToEl && parsed.roundTo) roundToEl.value = parsed.roundTo;
      if (tierHoursEl && parsed.tierHours !== undefined) tierHoursEl.value = parsed.tierHours;
      if (tierMultiplierEl && parsed.tierMultiplier) {
        tierMultiplierEl.value = parsed.tierMultiplier;
      }
    } catch {
      // Stale or hand-edited payload: ignore it and start from a blank card.
    }
  }

  function summary(): string {
    const all = rows();
    const result = last;
    if (!result) return "";

    const lines: string[] = [];
    result.days.forEach((day, i) => {
      const row = all[i];
      if (!row || !day.used || day.invalid || day.totalMinutes === 0) return;
      const punches = [
        [row.in1?.value, row.out1?.value],
        [row.in2?.value, row.out2?.value],
      ]
        .filter(([a, b]) => a && b)
        .map(([a, b]) => `${a}-${b}`)
        .join(", ");
      lines.push(
        `${row.label}\t${punches}\t${day.clock}\t${decimal.format(day.decimalHours)}`.trim(),
      );
    });

    const rate = readNumOr(payRateEl, 0);
    lines.push("");
    lines.push(`${result.totalClock} (${decimal.format(result.totalDecimalHours)})`);
    if (result.overtimeMinutes > 0) {
      lines.push(
        `${formatDuration(result.regularMinutes)} + ${formatDuration(result.overtimeMinutes)} ${otLabel}`,
      );
    }
    if (rate > 0) lines.push(money.format(result.totalPay));

    return lines.join("\n");
  }

  rowsEl.addEventListener("input", update);
  rowsEl.addEventListener("change", update);

  for (const el of [
    payRateEl,
    multiplierEl,
    dailyOtEl,
    weeklyOtEl,
    tierHoursEl,
    tierMultiplierEl,
  ]) {
    el?.addEventListener("input", update);
  }
  roundToEl?.addEventListener("change", update);

  // ArrowUp/ArrowDown stepping that the old type="number" boxes had.
  for (const row of rows()) bindArrowStep(row.break, { step: 5, min: 0, max: 480 });
  bindArrowStep(payRateEl, { step: 0.25, min: 0 });
  bindArrowStep(multiplierEl, { step: 0.1, min: 1, max: 3 });
  bindArrowStep(tierMultiplierEl, { step: 0.1, min: 1, max: 3 });
  bindArrowStep(dailyOtEl, { step: 0.5, min: 0, max: 24 });
  bindArrowStep(weeklyOtEl, { min: 0, max: 100 });
  bindArrowStep(tierHoursEl, { step: 0.5, min: 0, max: 24 });

  container.querySelector<HTMLButtonElement>("[data-example]")?.addEventListener("click", () => {
    const all = rows();
    EXAMPLE.forEach((day, i) => {
      if (all[i]) writeRow(all[i], day);
    });
    if (payRateEl && !payRateEl.value) payRateEl.value = exampleRate;
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-reset]")?.addEventListener("click", () => {
    for (const row of rows()) {
      writeRow(row, { in1: "", out1: "", in2: "", out2: "", breakMinutes: "" });
    }
    update();
  });

  container.querySelector<HTMLButtonElement>("[data-copy]")?.addEventListener("click", (event) => {
    const btn = event.currentTarget as HTMLButtonElement;
    const text = summary();
    if (!text) return;
    void copyWithFeedback(btn, text);
  });

  container.querySelector<HTMLButtonElement>("[data-print]")?.addEventListener("click", () => {
    window.print();
  });

  restore();
  update();
}
