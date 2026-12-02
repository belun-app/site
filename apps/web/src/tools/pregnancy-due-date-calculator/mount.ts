import {
  type DueDateMethod,
  calculateDueDate,
} from "@belun/tool-engines/math/pregnancy-due-date-calculator";

/**
 * Every label lives in the Astro page — the milestone rows and trimester rows are rendered
 * server-side in the page language, and this module only fills in dates and toggles state.
 * That keeps the Russian and English pages from needing two copies of the logic.
 */
export function mount(container: HTMLElement): void {
  const methodSelect = container.querySelector<HTMLSelectElement>("[data-method]");
  const dateInput = container.querySelector<HTMLInputElement>("[data-date]");
  const cycleInput = container.querySelector<HTMLInputElement>("[data-cycle]");
  const scanWeeksInput = container.querySelector<HTMLInputElement>("[data-scan-weeks]");
  const scanDaysInput = container.querySelector<HTMLInputElement>("[data-scan-days]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const dateLabel = container.querySelector<HTMLElement>("[data-date-label]");
  if (!methodSelect || !dateInput || !resultEl) return;

  const locale = container.dataset.locale ?? "en";
  const longDate = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const shortDate = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const number = new Intl.NumberFormat(locale);

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    dueDate: get("data-due-date"),
    week: get("data-week"),
    dayOfWeek: get("data-day-of-week"),
    trimester: get("data-trimester-number"),
    trimesterName: get("data-trimester-name"),
    daysRemaining: get("data-days-remaining"),
    weeksRemaining: get("data-weeks-remaining"),
    daysOverdue: get("data-days-overdue"),
    progress: get("data-progress"),
    progressBar: get("data-progress-bar"),
    conception: get("data-conception"),
    lmp: get("data-lmp"),
    fullTerm: get("data-full-term"),
    viability: get("data-viability"),
    totalDays: get("data-total-days"),
  };

  const fields = {
    cycle: get("data-field-cycle"),
    scan: get("data-field-scan"),
  };

  const states = [...container.querySelectorAll<HTMLElement>("[data-state]")];
  const trimesterRows = [...container.querySelectorAll<HTMLElement>("[data-trimester]")];
  const milestoneRows = [...container.querySelectorAll<HTMLElement>("[data-milestone]")];

  /** Parse a local-midnight Date from an ISO string so Intl prints the intended day. */
  const fromISO = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };

  function syncFields() {
    const method = methodSelect?.value as DueDateMethod;
    fields.cycle?.classList.toggle("hidden", method !== "lmp");
    fields.scan?.classList.toggle("hidden", method !== "ultrasound");

    const option = methodSelect?.selectedOptions[0];
    const label = option?.dataset.label;
    if (dateLabel && label) dateLabel.textContent = label;
    if (dateInput && option?.dataset.hint) dateInput.title = option.dataset.hint;
  }

  function update() {
    if (!dateInput || !methodSelect) return;

    const method = methodSelect.value as DueDateMethod;
    const result = calculateDueDate({
      method,
      date: dateInput.value,
      cycleLength: cycleInput?.value ? Number(cycleInput.value) : undefined,
      scanWeeks: scanWeeksInput?.value ? Number(scanWeeksInput.value) : undefined,
      scanDays: scanDaysInput?.value ? Number(scanDaysInput.value) : undefined,
    });

    if (!result.valid) {
      resultEl?.classList.add("hidden");
      return;
    }
    resultEl?.classList.remove("hidden");

    if (els.dueDate) els.dueDate.textContent = longDate.format(fromISO(result.dueDate));
    if (els.week) els.week.textContent = String(result.weeks);
    if (els.dayOfWeek) els.dayOfWeek.textContent = String(result.days);
    if (els.trimester) els.trimester.textContent = String(result.trimester);
    if (els.daysRemaining) els.daysRemaining.textContent = number.format(result.daysRemaining);
    if (els.weeksRemaining) els.weeksRemaining.textContent = number.format(result.weeksRemaining);
    if (els.daysOverdue) els.daysOverdue.textContent = number.format(result.daysOverdue);
    if (els.progress) els.progress.textContent = number.format(result.progressPercent);
    if (els.progressBar) els.progressBar.style.width = `${result.progressPercent}%`;
    if (els.conception)
      els.conception.textContent = shortDate.format(fromISO(result.conceptionDate));
    if (els.lmp) els.lmp.textContent = shortDate.format(fromISO(result.lmpDate));
    if (els.fullTerm) els.fullTerm.textContent = shortDate.format(fromISO(result.fullTermDate));
    if (els.viability) els.viability.textContent = shortDate.format(fromISO(result.viabilityDate));
    if (els.totalDays) els.totalDays.textContent = number.format(result.totalDays);

    // One of three countdown sentences: still counting down, due today, or past the date.
    const state = result.overdue ? "overdue" : result.daysRemaining === 0 ? "today" : "remaining";
    for (const el of states) el.classList.toggle("hidden", el.dataset.state !== state);

    const current = result.trimesters.find((t) => t.current);
    if (els.trimesterName) {
      const row = trimesterRows.find((r) => r.dataset.trimester === current?.key);
      els.trimesterName.textContent = row?.dataset.name ?? "—";
    }

    for (const row of trimesterRows) {
      const data = result.trimesters.find((t) => t.key === row.dataset.trimester);
      if (!data) continue;
      const range = row.querySelector<HTMLElement>("[data-range]");
      if (range) {
        range.textContent = `${shortDate.format(fromISO(data.start))} – ${shortDate.format(fromISO(data.end))}`;
      }
      row.classList.toggle("font-semibold", data.current);
      row.classList.toggle("text-zinc-900", data.current);
      row.classList.toggle("dark:text-zinc-100", data.current);
    }

    for (const row of milestoneRows) {
      const data = result.milestones.find(
        (m) => m.key === row.dataset.milestone && String(m.week) === row.dataset.week,
      );
      if (!data) continue;
      const cell = row.querySelector<HTMLElement>("[data-milestone-date]");
      if (cell) cell.textContent = shortDate.format(fromISO(data.date));
      // Passed milestones fade out so the next appointment is the one that stands out.
      row.classList.toggle("opacity-50", data.past);
      const mark = row.querySelector<HTMLElement>("[data-milestone-mark]");
      if (mark) mark.textContent = data.past ? "✓" : "";
    }
  }

  methodSelect.addEventListener("change", () => {
    syncFields();
    update();
  });
  for (const input of [dateInput, cycleInput, scanWeeksInput, scanDaysInput]) {
    input?.addEventListener("input", update);
    input?.addEventListener("change", update);
  }

  syncFields();
  update();
}
