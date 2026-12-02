import { type AmortizationEntry, calculateLoan } from "@belun/tool-engines/math/loan-calculator";
import { bindArrowStep, formatMoney, readNum } from "../../lib/num";

const ACTIVE_BTN = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

interface YearRow {
  year: number;
  principal: number;
  interest: number;
  balance: number;
}

function aggregateByYear(schedule: AmortizationEntry[]): YearRow[] {
  const rows: YearRow[] = [];
  for (let i = 0; i < schedule.length; i++) {
    const entry = schedule[i];
    const year = Math.floor(i / 12);
    let row = rows[year];
    if (!row) {
      row = { year: year + 1, principal: 0, interest: 0, balance: entry.balance };
      rows.push(row);
    }
    row.principal = Math.round((row.principal + entry.principal) * 100) / 100;
    row.interest = Math.round((row.interest + entry.interest) * 100) / 100;
    row.balance = entry.balance;
  }
  return rows;
}

export function mount(container: HTMLElement): void {
  const amountEl = container.querySelector<HTMLInputElement>("[data-amount]");
  const rateEl = container.querySelector<HTMLInputElement>("[data-rate]");
  const yearsEl = container.querySelector<HTMLInputElement>("[data-years]");
  const currencyEl = container.querySelector<HTMLSelectElement>("[data-currency]");
  const monthlyPaymentEl = container.querySelector<HTMLElement>("[data-monthly-payment]");
  const totalInterestEl = container.querySelector<HTMLElement>("[data-total-interest]");
  const totalPaymentEl = container.querySelector<HTMLElement>("[data-total-payment]");
  const scheduleBody = container.querySelector<HTMLElement>("[data-schedule]");
  const scheduleHead = container.querySelector<HTMLElement>("[data-schedule-head]");
  const btnMonthly = container.querySelector<HTMLButtonElement>("[data-btn-monthly]");
  const btnYearly = container.querySelector<HTMLButtonElement>("[data-btn-yearly]");

  let view: "monthly" | "yearly" = "yearly";

  const labels = {
    year: container.dataset.labelYear ?? "Year",
    month: container.dataset.labelMonth ?? "Month",
    principal: container.dataset.labelPrincipal ?? "Principal",
    interest: container.dataset.labelInterest ?? "Interest",
    balance: container.dataset.labelBalance ?? "Balance",
  };

  function symbol(): string {
    return currencyEl?.value ?? "$";
  }

  function fmt(n: number): string {
    return formatMoney(n, symbol());
  }

  function setBtn(btn: HTMLButtonElement | null, active: boolean) {
    if (!btn) return;
    btn.className = `px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${active ? ACTIVE_BTN : INACTIVE_BTN}`;
    btn.setAttribute("aria-pressed", String(active));
  }

  function renderSchedule(schedule: AmortizationEntry[]) {
    if (!scheduleBody || !scheduleHead) return;

    if (schedule.length === 0) {
      scheduleHead.innerHTML = "";
      scheduleBody.innerHTML = "";
      return;
    }

    const labelCol = view === "yearly" ? labels.year : labels.month;
    scheduleHead.innerHTML = `
      <tr class="text-left text-zinc-500 dark:text-zinc-400">
        <th class="py-2 pl-4 pr-4 font-medium">${labelCol}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.principal}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.interest}</th>
        <th class="py-2 pr-4 font-medium text-right">${labels.balance}</th>
      </tr>`;

    const labelCell = "py-1.5 pl-4 pr-4 tabular-nums text-zinc-500 dark:text-zinc-400";
    const numCell = "py-1.5 pr-4 tabular-nums text-right";
    const balCell = "py-1.5 pr-4 tabular-nums text-right font-medium";
    const rows =
      view === "yearly"
        ? aggregateByYear(schedule).map((r) => ({
            label: r.year,
            principal: r.principal,
            interest: r.interest,
            balance: r.balance,
          }))
        : schedule.map((e) => ({
            label: e.period,
            principal: e.principal,
            interest: e.interest,
            balance: e.balance,
          }));

    scheduleBody.innerHTML = rows
      .map(
        (r) => `<tr class="border-t border-zinc-100 dark:border-zinc-800">
            <td class="${labelCell}">${r.label}</td>
            <td class="${numCell}">${fmt(r.principal)}</td>
            <td class="${numCell}">${fmt(r.interest)}</td>
            <td class="${balCell}">${fmt(r.balance)}</td>
          </tr>`,
      )
      .join("");
  }

  function update() {
    const principal = readNum(amountEl);
    const rate = readNum(rateEl);
    const years = readNum(yearsEl);

    const result = calculateLoan(principal, rate, years);
    const hasResult = result.months > 0;

    if (monthlyPaymentEl)
      monthlyPaymentEl.textContent = hasResult ? fmt(result.monthlyPayment) : "—";
    if (totalInterestEl) totalInterestEl.textContent = hasResult ? fmt(result.totalInterest) : "—";
    if (totalPaymentEl) totalPaymentEl.textContent = hasResult ? fmt(result.totalPayment) : "—";

    renderSchedule(result.schedule);
  }

  function switchView(next: "monthly" | "yearly") {
    view = next;
    setBtn(btnYearly, next === "yearly");
    setBtn(btnMonthly, next === "monthly");
    update();
  }

  btnMonthly?.addEventListener("click", () => switchView("monthly"));
  btnYearly?.addEventListener("click", () => switchView("yearly"));

  for (const el of [amountEl, rateEl, yearsEl]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(amountEl, { min: 0 });
  bindArrowStep(rateEl, { step: 0.1, min: 0 });
  bindArrowStep(yearsEl, { min: 0 });
  currencyEl?.addEventListener("change", update);

  switchView("yearly");
}
