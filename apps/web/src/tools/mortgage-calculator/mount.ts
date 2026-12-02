import {
  type MortgageAmortizationEntry,
  calculateMortgage,
} from "@belun/tool-engines/math/mortgage-calculator";
import {
  bindArrowStep,
  formatMoney,
  formatPercent,
  readNum,
  readNumOr,
  writeNum,
} from "../../lib/num";

const ACTIVE_BTN = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

interface YearRow {
  year: number;
  principal: number;
  interest: number;
  balance: number;
}

function aggregateByYear(schedule: MortgageAmortizationEntry[]): YearRow[] {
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
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);

  const homePriceEl = $<HTMLInputElement>("[data-home-price]");
  const downPaymentEl = $<HTMLInputElement>("[data-down-payment]");
  const downPctButtons = container.querySelectorAll<HTMLButtonElement>("[data-down-pct-btn]");
  const rateEl = $<HTMLInputElement>("[data-rate]");
  const yearsEl = $<HTMLInputElement>("[data-years]");
  const taxEl = $<HTMLInputElement>("[data-tax]");
  const insuranceEl = $<HTMLInputElement>("[data-insurance]");
  const hoaEl = $<HTMLInputElement>("[data-hoa]");
  const pmiRateEl = $<HTMLInputElement>("[data-pmi-rate]");
  const currencyEl = $<HTMLSelectElement>("[data-currency]");

  const loanAmountEl = $("[data-loan-amount]");
  const downPctEl = $("[data-down-pct]");
  const monthlyPiEl = $("[data-monthly-pi]");
  const monthlyTaxEl = $("[data-monthly-tax]");
  const monthlyInsuranceEl = $("[data-monthly-insurance]");
  const monthlyPmiEl = $("[data-monthly-pmi]");
  const monthlyPmiRow = $("[data-monthly-pmi-row]");
  const pmiEndsEl = $("[data-pmi-ends]");
  const totalAfterPmiEl = $("[data-total-after-pmi]");
  const monthlyHoaEl = $("[data-monthly-hoa]");
  const monthlyTotalEl = $("[data-monthly-total]");
  const totalInterestEl = $("[data-total-interest]");

  const scheduleBody = $("[data-schedule]");
  const scheduleHead = $("[data-schedule-head]");
  const btnMonthly = $<HTMLButtonElement>("[data-btn-monthly]");
  const btnYearly = $<HTMLButtonElement>("[data-btn-yearly]");

  let view: "monthly" | "yearly" = "yearly";

  const labels = {
    year: container.dataset.labelYear ?? "Year",
    month: container.dataset.labelMonth ?? "Month",
    principal: container.dataset.labelPrincipal ?? "Principal",
    interest: container.dataset.labelInterest ?? "Interest",
    balance: container.dataset.labelBalance ?? "Balance",
    /** "{n}" payments, ending in year "{y}". */
    pmiLtv: container.dataset.labelPmiLtv ?? "",
    pmiMidpoint: container.dataset.labelPmiMidpoint ?? "",
    /** "{amount}" a month once PMI has ended. */
    afterPmi: container.dataset.labelAfterPmi ?? "",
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

  function renderSchedule(schedule: MortgageAmortizationEntry[]) {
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
    const homePrice = readNum(homePriceEl);
    const downPayment = readNum(downPaymentEl);
    const annualRatePct = readNum(rateEl);
    const years = readNum(yearsEl);
    const annualPropertyTax = readNumOr(taxEl, 0);
    const annualHomeInsurance = readNumOr(insuranceEl, 0);
    const monthlyHoa = readNumOr(hoaEl, 0);
    const pmiAnnualRatePct = readNumOr(pmiRateEl, 0);

    const result = calculateMortgage({
      homePrice,
      downPayment,
      annualRatePct,
      years,
      annualPropertyTax,
      annualHomeInsurance,
      monthlyHoa,
      pmiAnnualRatePct,
    });
    const hasResult = result.months > 0;

    if (loanAmountEl) loanAmountEl.textContent = hasResult ? fmt(result.loanAmount) : "—";
    if (downPctEl)
      downPctEl.textContent = hasResult
        ? formatPercent(result.downPaymentPercent, { maxDecimals: 2 })
        : "—";
    if (monthlyPiEl)
      monthlyPiEl.textContent = hasResult ? fmt(result.monthlyPrincipalInterest) : "—";
    if (monthlyTaxEl) monthlyTaxEl.textContent = hasResult ? fmt(result.monthlyPropertyTax) : "—";
    if (monthlyInsuranceEl)
      monthlyInsuranceEl.textContent = hasResult ? fmt(result.monthlyHomeInsurance) : "—";
    if (monthlyHoaEl) monthlyHoaEl.textContent = hasResult ? fmt(result.monthlyHoa) : "—";
    if (monthlyTotalEl) monthlyTotalEl.textContent = hasResult ? fmt(result.monthlyTotal) : "—";
    if (totalInterestEl) totalInterestEl.textContent = hasResult ? fmt(result.totalInterest) : "—";

    if (monthlyPmiRow)
      monthlyPmiRow.classList.toggle("hidden", !hasResult || result.monthlyPmi <= 0);
    if (monthlyPmiEl) monthlyPmiEl.textContent = hasResult ? fmt(result.monthlyPmi) : "—";
    const pmiTemplate =
      result.pmiEnd === "ltv78"
        ? labels.pmiLtv
        : result.pmiEnd === "midpoint"
          ? labels.pmiMidpoint
          : "";
    if (pmiEndsEl)
      pmiEndsEl.textContent = pmiTemplate
        .replace("{n}", String(result.pmiMonths))
        .replace("{y}", String(Math.ceil(result.pmiMonths / 12)));
    if (totalAfterPmiEl) {
      const show = hasResult && result.pmiMonths > 0 && labels.afterPmi !== "";
      totalAfterPmiEl.classList.toggle("hidden", !show);
      totalAfterPmiEl.textContent = show
        ? labels.afterPmi.replace("{amount}", fmt(result.monthlyTotalAfterPmi))
        : "";
    }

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

  for (const el of [
    homePriceEl,
    downPaymentEl,
    rateEl,
    yearsEl,
    taxEl,
    insuranceEl,
    hoaEl,
    pmiRateEl,
  ]) {
    el?.addEventListener("input", update);
  }
  for (const el of [homePriceEl, downPaymentEl, yearsEl, taxEl, insuranceEl, hoaEl]) {
    bindArrowStep(el, { min: 0 });
  }
  for (const el of [rateEl, pmiRateEl]) bindArrowStep(el, { step: 0.1, min: 0 });
  currencyEl?.addEventListener("change", update);

  for (const btn of downPctButtons) {
    btn.addEventListener("click", () => {
      const pct = Number.parseFloat(btn.dataset.downPctBtn ?? "");
      const homePrice = readNum(homePriceEl);
      if (!Number.isFinite(pct) || !Number.isFinite(homePrice) || !downPaymentEl) return;
      writeNum(downPaymentEl, Math.round(homePrice * (pct / 100) * 100) / 100, 2);
      update();
    });
  }

  switchView("yearly");
}
