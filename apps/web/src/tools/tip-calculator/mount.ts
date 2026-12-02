import { calculateTip } from "@belun/tool-engines/math/tip-calculator";
import { bindArrowStep, formatMoney, readNum } from "../../lib/num";

const ACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

export function mount(container: HTMLElement): void {
  const billEl = container.querySelector<HTMLInputElement>("[data-bill]");
  const tipEl = container.querySelector<HTMLInputElement>("[data-tip]");
  const peopleEl = container.querySelector<HTMLInputElement>("[data-people]");
  const currencyEl = container.querySelector<HTMLSelectElement>("[data-currency]");
  const presetBtns = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-tip-preset]"));

  const tipAmountEl = container.querySelector<HTMLElement>("[data-tip-amount]");
  const totalAmountEl = container.querySelector<HTMLElement>("[data-total-amount]");
  const tipPerPersonEl = container.querySelector<HTMLElement>("[data-tip-per-person]");
  const totalPerPersonEl = container.querySelector<HTMLElement>("[data-total-per-person]");
  const perPersonBlock = container.querySelector<HTMLElement>("[data-per-person-block]");

  function fmt(n: number): string {
    const symbol = currencyEl?.value ?? "$";
    return formatMoney(n, symbol);
  }

  function syncPresets() {
    const current = tipEl?.value ?? "";
    for (const btn of presetBtns) {
      const active = btn.dataset.tipPreset === current;
      btn.className = active ? ACTIVE_BTN : INACTIVE_BTN;
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function update() {
    const bill = readNum(billEl);
    const tip = readNum(tipEl);
    const people = readNum(peopleEl);

    const result = calculateTip(bill, tip, people);

    if (tipAmountEl) tipAmountEl.textContent = result.valid ? fmt(result.tipAmount) : "—";
    if (totalAmountEl) totalAmountEl.textContent = result.valid ? fmt(result.totalAmount) : "—";
    if (tipPerPersonEl) tipPerPersonEl.textContent = result.valid ? fmt(result.tipPerPerson) : "—";
    if (totalPerPersonEl)
      totalPerPersonEl.textContent = result.valid ? fmt(result.totalPerPerson) : "—";

    const split = Number.isFinite(people) && people > 1;
    if (perPersonBlock) perPersonBlock.classList.toggle("hidden", !split);

    syncPresets();
  }

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => {
      if (tipEl) tipEl.value = btn.dataset.tipPreset ?? "";
      update();
    });
  }

  for (const el of [billEl, tipEl, peopleEl]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(billEl, { min: 0 });
  bindArrowStep(tipEl, { min: 0 });
  bindArrowStep(peopleEl, { min: 1 });
  currencyEl?.addEventListener("change", update);

  update();
}
