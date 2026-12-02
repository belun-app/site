import { MAX_MONTHS, calculateRunway } from "@belun/tool-engines/math/burn-rate-calculator";
import { bindArrowStep, formatInt, formatMoney, formatNumber, parseNum } from "../../lib/num";
import { plural } from "../../lib/plural";

export function mount(container: HTMLElement): void {
  const cashEl = container.querySelector<HTMLInputElement>("[data-cash]");
  const revenueEl = container.querySelector<HTMLInputElement>("[data-revenue]");
  const spendEl = container.querySelector<HTMLInputElement>("[data-spend]");
  const revenueGrowthEl = container.querySelector<HTMLInputElement>("[data-revenue-growth]");
  const spendGrowthEl = container.querySelector<HTMLInputElement>("[data-spend-growth]");
  const currencyEl = container.querySelector<HTMLSelectElement>("[data-currency]");

  const runwayEl = container.querySelector<HTMLElement>("[data-runway]");
  const zeroDateEl = container.querySelector<HTMLElement>("[data-zero-date]");
  const netBurnEl = container.querySelector<HTMLElement>("[data-net-burn]");
  const grossBurnEl = container.querySelector<HTMLElement>("[data-gross-burn]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const scheduleHead = container.querySelector<HTMLElement>("[data-schedule-head]");
  const scheduleBody = container.querySelector<HTMLElement>("[data-schedule]");

  const locale = container.dataset.locale ?? "en-US";

  const labels = {
    month: container.dataset.labelMonth ?? "Month",
    revenue: container.dataset.labelRevenue ?? "Revenue",
    spend: container.dataset.labelSpend ?? "Spend",
    netBurn: container.dataset.labelNetBurn ?? "Net burn",
    cash: container.dataset.labelCash ?? "Cash left",
    months: container.dataset.labelMonths ?? "months",
    beyond: container.dataset.labelBeyond ?? `over ${MAX_MONTHS} months`,
    cashPositive: container.dataset.labelCashPositive ?? "Cash-flow positive — no burn",
    defaultAlive: container.dataset.labelDefaultAlive ?? "Default alive",
    defaultDead: container.dataset.labelDefaultDead ?? "Default dead",
    breakEven: container.dataset.labelBreakEven ?? "breaks even in month",
    noBreakEven:
      container.dataset.labelNoBreakEven ?? "revenue never covers spend at this growth rate",
    raiseSoon: container.dataset.labelRaiseSoon ?? "Time to raise or cut",
  };

  function symbol(): string {
    return currencyEl?.value ?? "$";
  }

  function fmt(n: number): string {
    return formatMoney(n, symbol(), { decimals: 0 });
  }

  function num(el: HTMLInputElement | null, fallback = Number.NaN): number {
    const raw = el?.value.trim() ?? "";
    if (raw === "") return fallback;
    return parseNum(raw);
  }

  /** Calendar month that is `offset` months after the current one. */
  function monthLabel(offset: number): string {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return d.toLocaleDateString(locale, { month: "short", year: "numeric" });
  }

  /** The day the balance hits zero, `months` (fractional) from today. */
  function zeroDate(months: number): string {
    const now = new Date();
    const whole = Math.floor(months);
    const d = new Date(now.getFullYear(), now.getMonth() + whole, now.getDate());
    d.setDate(d.getDate() + Math.round((months - whole) * 30));
    return d.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  }

  function setStatus(text: string, tone: "alive" | "dead" | "warn" | "none"): void {
    if (!statusEl) return;
    if (tone === "none") {
      statusEl.textContent = "";
      statusEl.className = "hidden";
      return;
    }
    const palette = {
      alive:
        "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
      warn: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
      dead: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900",
    };
    statusEl.textContent = text;
    statusEl.className = `inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${palette[tone]}`;
  }

  function update(): void {
    const result = calculateRunway(
      num(cashEl),
      num(revenueEl, 0),
      num(spendEl),
      num(revenueGrowthEl, 0),
      num(spendGrowthEl, 0),
    );

    const hasResult = result.months > 0;

    if (grossBurnEl) grossBurnEl.textContent = hasResult ? fmt(result.grossBurn) : "—";
    if (netBurnEl) {
      netBurnEl.textContent = hasResult
        ? result.netBurn > 0
          ? fmt(result.netBurn)
          : labels.cashPositive
        : "—";
    }

    if (runwayEl) {
      if (!hasResult) runwayEl.textContent = "—";
      else if (result.outOfCash)
        runwayEl.textContent = `${formatNumber(result.runwayMonths, { maxDecimals: 1 })} ${plural(result.runwayMonths, labels.months)}`;
      else runwayEl.textContent = labels.beyond;
    }

    if (zeroDateEl) {
      zeroDateEl.textContent = hasResult && result.outOfCash ? zeroDate(result.runwayMonths) : "—";
    }

    if (!hasResult) setStatus("", "none");
    else if (result.defaultAlive) {
      const when =
        result.breakEvenMonth === null
          ? ""
          : ` — ${labels.breakEven} ${formatInt(result.breakEvenMonth)} (${monthLabel(result.breakEvenMonth - 1)})`;
      setStatus(`${labels.defaultAlive}${when}`, "alive");
    } else if (result.outOfCash) {
      setStatus(`${labels.defaultDead} — ${labels.noBreakEven}`, "dead");
    } else {
      setStatus(labels.raiseSoon, "warn");
    }

    if (!scheduleBody || !scheduleHead) return;

    if (!hasResult) {
      scheduleHead.innerHTML = "";
      scheduleBody.innerHTML = "";
      return;
    }

    scheduleHead.innerHTML = `
      <tr class="text-left text-zinc-500 dark:text-zinc-400">
        <th class="py-2 pl-4 pr-4 font-medium">${labels.month}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.revenue}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.spend}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.netBurn}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.cash}</th>
      </tr>`;

    const labelCell = "py-1.5 pl-4 pr-4 tabular-nums text-zinc-500 dark:text-zinc-400";
    const numCell = "py-1.5 pr-4 tabular-nums text-right";
    const cashCell = "py-1.5 pr-4 tabular-nums text-right font-medium";

    scheduleBody.innerHTML = result.schedule
      .map(
        (r) => `<tr class="border-t border-zinc-100 dark:border-zinc-800">
            <td class="${labelCell}">${monthLabel(r.month - 1)}</td>
            <td class="${numCell}">${fmt(r.revenue)}</td>
            <td class="${numCell}">${fmt(r.spend)}</td>
            <td class="${numCell}">${fmt(r.netBurn)}</td>
            <td class="${cashCell}">${fmt(r.cash)}</td>
          </tr>`,
      )
      .join("");
  }

  for (const el of [cashEl, revenueEl, spendEl, revenueGrowthEl, spendGrowthEl]) {
    el?.addEventListener("input", update);
  }
  for (const el of [cashEl, revenueEl, spendEl]) bindArrowStep(el, { min: 0 });
  // Growth may be negative (shrinking revenue, cost cuts); the engine rejects <= -100 %.
  for (const el of [revenueGrowthEl, spendGrowthEl]) bindArrowStep(el, { min: -99 });
  currencyEl?.addEventListener("change", update);

  update();
}
