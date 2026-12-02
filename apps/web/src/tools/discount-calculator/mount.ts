import {
  calculateDiscount,
  calculatePercentOff,
} from "@belun/tool-engines/math/discount-calculator";
import { bindArrowStep, formatMoney, formatPercent, readNum } from "../../lib/num";

const ACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";

export function mount(container: HTMLElement): void {
  const priceEl = container.querySelector<HTMLInputElement>("[data-price]");
  const percentEl = container.querySelector<HTMLInputElement>("[data-percent]");
  const extraEl = container.querySelector<HTMLInputElement>("[data-extra]");
  const currencyEl = container.querySelector<HTMLSelectElement>("[data-currency]");
  const presetBtns = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-preset]"));

  const finalPriceEl = container.querySelector<HTMLElement>("[data-final-price]");
  const savingsEl = container.querySelector<HTMLElement>("[data-savings]");
  const effectiveEl = container.querySelector<HTMLElement>("[data-effective]");
  const breakdownEl = container.querySelector<HTMLElement>("[data-breakdown]");
  const afterFirstEl = container.querySelector<HTMLElement>("[data-after-first]");
  const secondOffEl = container.querySelector<HTMLElement>("[data-second-off]");

  const revOriginalEl = container.querySelector<HTMLInputElement>("[data-rev-original]");
  const revSaleEl = container.querySelector<HTMLInputElement>("[data-rev-sale]");
  const revPercentEl = container.querySelector<HTMLElement>("[data-rev-percent]");
  const revSavingsEl = container.querySelector<HTMLElement>("[data-rev-savings]");

  function money(n: number): string {
    const symbol = currencyEl?.value ?? "$";
    return formatMoney(n, symbol);
  }

  function syncPresets() {
    const current = percentEl?.value ?? "";
    for (const btn of presetBtns) {
      const active = btn.dataset.preset === current;
      btn.className = active ? ACTIVE_BTN : INACTIVE_BTN;
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function update() {
    const price = readNum(priceEl);
    const percent = readNum(percentEl);
    const extra = readNum(extraEl);

    const result = calculateDiscount(price, percent, Number.isFinite(extra) ? extra : 0);

    if (finalPriceEl) finalPriceEl.textContent = result.valid ? money(result.finalPrice) : "—";
    if (savingsEl) savingsEl.textContent = result.valid ? money(result.savings) : "—";
    if (effectiveEl)
      effectiveEl.textContent = result.valid
        ? formatPercent(result.effectivePercent, { decimals: 1 })
        : "—";

    const stacked = result.valid && result.secondDiscountAmount > 0;
    if (breakdownEl) breakdownEl.classList.toggle("hidden", !stacked);
    if (afterFirstEl) afterFirstEl.textContent = money(result.priceAfterFirst);
    if (secondOffEl) secondOffEl.textContent = money(result.secondDiscountAmount);

    syncPresets();
  }

  function updateReverse() {
    const original = readNum(revOriginalEl);
    const sale = readNum(revSaleEl);
    const result = calculatePercentOff(original, sale);

    if (revPercentEl)
      revPercentEl.textContent = result.valid
        ? formatPercent(result.discountPercent, { decimals: 1 })
        : "—";
    if (revSavingsEl) revSavingsEl.textContent = result.valid ? money(result.savings) : "—";
  }

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => {
      if (percentEl) percentEl.value = btn.dataset.preset ?? "";
      update();
    });
  }

  for (const el of [priceEl, percentEl, extraEl]) {
    el?.addEventListener("input", update);
  }
  for (const el of [revOriginalEl, revSaleEl]) {
    el?.addEventListener("input", updateReverse);
  }
  for (const el of [priceEl, revOriginalEl, revSaleEl]) bindArrowStep(el, { min: 0 });
  for (const el of [percentEl, extraEl]) bindArrowStep(el, { min: 0, max: 100 });
  currencyEl?.addEventListener("change", () => {
    update();
    updateReverse();
  });

  update();
  updateReverse();
}
