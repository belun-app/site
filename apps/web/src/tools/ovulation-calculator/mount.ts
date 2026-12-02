import { calculateOvulation } from "@belun/tool-engines/math/ovulation-calculator";

/**
 * Labels live in the Astro page: the phase sentences and the table header are rendered
 * server-side in the page language, and this module only fills dates in and toggles state.
 * The Russian page reuses the same logic without a second copy of the strings.
 */
export function mount(container: HTMLElement): void {
  const periodInput = container.querySelector<HTMLInputElement>("[data-last-period]");
  const cycleInput = container.querySelector<HTMLInputElement>("[data-cycle]");
  const lutealInput = container.querySelector<HTMLInputElement>("[data-luteal]");
  const periodLengthInput = container.querySelector<HTMLInputElement>("[data-period-length]");
  const cyclesInput = container.querySelector<HTMLSelectElement>("[data-cycles]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const tbody = container.querySelector<HTMLElement>("[data-cycle-rows]");
  const rowTemplate = container.querySelector<HTMLTemplateElement>("[data-row-template]");
  if (!periodInput || !resultEl) return;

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
  const dayMonth = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
  const number = new Intl.NumberFormat(locale);

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  /**
   * The countdown and cycle-day numbers appear once inside each alternative sentence, so they
   * have to be filled everywhere rather than at the first match.
   */
  const setAll = (attr: string, text: string) => {
    for (const el of container.querySelectorAll<HTMLElement>(`[${attr}]`)) el.textContent = text;
  };

  const els = {
    ovulation: get("data-ovulation"),
    fertileWindow: get("data-fertile-window"),
    nextPeriod: get("data-next-period"),
    ovulationDay: get("data-ovulation-day"),
    testDate: get("data-test-date"),
    dueDate: get("data-due-date"),
    implantation: get("data-implantation"),
  };

  const phaseEls = [...container.querySelectorAll<HTMLElement>("[data-phase]")];
  const fertileStates = [...container.querySelectorAll<HTMLElement>("[data-fertile-state]")];

  /** Parse a local-midnight Date from an ISO string so Intl prints the intended day. */
  const fromISO = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const range = (from: string, to: string) =>
    `${dayMonth.format(fromISO(from))} – ${dayMonth.format(fromISO(to))}`;

  function update() {
    if (!periodInput) return;

    const result = calculateOvulation({
      lastPeriod: periodInput.value,
      cycleLength: cycleInput?.value ? Number(cycleInput.value) : undefined,
      lutealPhase: lutealInput?.value ? Number(lutealInput.value) : undefined,
      periodLength: periodLengthInput?.value ? Number(periodLengthInput.value) : undefined,
      cycles: cyclesInput?.value ? Number(cyclesInput.value) : undefined,
    });

    if (!result.valid) {
      resultEl?.classList.add("hidden");
      return;
    }
    resultEl?.classList.remove("hidden");

    const upcoming = result.cycles.find((c) => !c.past) ?? result.cycles[result.cycles.length - 1];

    if (els.ovulation) els.ovulation.textContent = longDate.format(fromISO(result.nextOvulation));
    setAll("data-days-to-ovulation", number.format(result.daysToOvulation));
    setAll("data-days-to-fertile", number.format(result.daysToFertileStart));
    setAll("data-days-to-period", number.format(result.daysToNextPeriod));
    setAll("data-cycle-day", number.format(result.cycleDay));
    if (els.fertileWindow)
      els.fertileWindow.textContent = range(result.nextFertileStart, result.nextFertileEnd);
    if (els.nextPeriod) els.nextPeriod.textContent = shortDate.format(fromISO(result.nextPeriod));
    if (els.ovulationDay)
      els.ovulationDay.textContent = number.format(result.cycleLength - result.lutealPhase);
    if (els.testDate) els.testDate.textContent = shortDate.format(fromISO(upcoming.testDate));
    if (els.dueDate) els.dueDate.textContent = shortDate.format(fromISO(upcoming.dueDate));
    if (els.implantation)
      els.implantation.textContent = range(upcoming.implantationStart, upcoming.implantationEnd);

    for (const el of phaseEls) el.classList.toggle("hidden", el.dataset.phase !== result.phase);

    // Three mutually exclusive banners: inside the window, counting down to it, or past it.
    const state = result.inFertileWindow
      ? "in"
      : result.daysToFertileStart > 0
        ? "before"
        : "after";
    for (const el of fertileStates)
      el.classList.toggle("hidden", el.dataset.fertileState !== state);

    if (tbody && rowTemplate) {
      tbody.replaceChildren();
      for (const cycle of result.cycles) {
        const fragment = rowTemplate.content.cloneNode(true) as DocumentFragment;
        const row = fragment.querySelector<HTMLElement>("tr");
        if (!row) continue;
        const cell = (attr: string) => row.querySelector<HTMLElement>(`[${attr}]`);
        const period = cell("data-cell-period");
        if (period) period.textContent = range(cycle.periodStart, cycle.periodEnd);
        const fertile = cell("data-cell-fertile");
        if (fertile) fertile.textContent = range(cycle.fertileStart, cycle.fertileEnd);
        const peak = cell("data-cell-peak");
        if (peak) peak.textContent = range(cycle.peakStart, cycle.ovulationDate);
        const ovulation = cell("data-cell-ovulation");
        if (ovulation) ovulation.textContent = shortDate.format(fromISO(cycle.ovulationDate));
        const test = cell("data-cell-test");
        if (test) test.textContent = shortDate.format(fromISO(cycle.testDate));
        const due = cell("data-cell-due");
        if (due) due.textContent = shortDate.format(fromISO(cycle.dueDate));
        // Cycles already behind us fade out so the next one is what the eye lands on.
        row.classList.toggle("opacity-50", cycle.past);
        if (cycle === upcoming) {
          row.classList.add("font-semibold", "text-zinc-900", "dark:text-zinc-100");
        }
        tbody.append(fragment);
      }
    }
  }

  for (const input of [periodInput, cycleInput, lutealInput, periodLengthInput, cyclesInput]) {
    input?.addEventListener("input", update);
    input?.addEventListener("change", update);
  }

  update();
}
