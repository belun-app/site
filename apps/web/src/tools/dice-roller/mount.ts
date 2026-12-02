import {
  DIE_TYPES,
  type DiceRoll,
  computeStats,
  rollDice,
} from "@belun/tool-engines/utility/dice-roller";
import { formatInt, formatNumber } from "../../lib/num";

const ROLL_DURATION_MS = 500;
const HISTORY_DISPLAY_LIMIT = 30;

export function mount(container: HTMLElement): void {
  const sidesRow = container.querySelector<HTMLElement>("[data-die-types]");
  const countInput = container.querySelector<HTMLInputElement>("[data-count]");
  const rollBtn = container.querySelector<HTMLButtonElement>("[data-btn-roll]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-btn-reset]");
  const diceRow = container.querySelector<HTMLElement>("[data-dice]");
  const totalEl = container.querySelector<HTMLElement>("[data-roll-total]");
  const historyList = container.querySelector<HTMLElement>("[data-history]");
  if (!sidesRow || !rollBtn || !diceRow) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    rolls: get("data-rolls"),
    sum: get("data-sum"),
    average: get("data-average"),
    highest: get("data-highest"),
    lowest: get("data-lowest"),
  };

  let selectedSides = 6;
  const history: DiceRoll[] = [];

  const dieButtons: HTMLButtonElement[] = [];
  for (const sides of DIE_TYPES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `d${sides}`;
    btn.setAttribute("aria-pressed", String(sides === selectedSides));
    btn.addEventListener("click", () => {
      selectedSides = sides;
      for (const b of dieButtons) {
        b.setAttribute("aria-pressed", String(b === btn));
        b.className = dieButtonClass(b === btn);
      }
    });
    btn.className = dieButtonClass(sides === selectedSides);
    dieButtons.push(btn);
    sidesRow.appendChild(btn);
  }

  function dieButtonClass(active: boolean): string {
    return active
      ? "px-4 py-2 text-sm font-semibold rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
      : "px-4 py-2 text-sm font-semibold rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";
  }

  function renderDice(roll: DiceRoll): void {
    if (!diceRow) return;
    diceRow.innerHTML = "";
    for (const value of roll.values) {
      const die = document.createElement("span");
      die.textContent = String(value);
      die.className =
        "inline-flex h-14 w-14 items-center justify-center rounded-xl border-2 border-zinc-900 dark:border-zinc-100 bg-white dark:bg-zinc-900 text-xl font-bold";
      diceRow.appendChild(die);
    }
    if (totalEl) totalEl.textContent = roll.values.length > 0 ? String(roll.total) : "";
  }

  function renderStats(): void {
    const stats = computeStats(history);
    if (els.rolls) els.rolls.textContent = formatInt(stats.rolls);
    if (els.sum) els.sum.textContent = formatInt(stats.sum);
    if (els.average) els.average.textContent = stats.dice > 0 ? formatNumber(stats.average) : "—";
    if (els.highest) els.highest.textContent = stats.dice > 0 ? String(stats.highest) : "—";
    if (els.lowest) els.lowest.textContent = stats.dice > 0 ? String(stats.lowest) : "—";

    if (historyList) {
      historyList.innerHTML = "";
      const recent = history.slice(-HISTORY_DISPLAY_LIMIT).reverse();
      for (const roll of recent) {
        const item = document.createElement("div");
        item.className =
          "flex items-center justify-between gap-3 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-sm";
        const label = document.createElement("span");
        label.className = "text-zinc-500 dark:text-zinc-400";
        label.textContent = `${roll.values.length}×d${roll.sides}: ${roll.values.join(", ")}`;
        const total = document.createElement("span");
        total.className = "font-semibold";
        total.textContent = String(roll.total);
        item.append(label, total);
        historyList.appendChild(item);
      }
    }
  }

  rollBtn.addEventListener("click", () => {
    const count = countInput ? Number.parseInt(countInput.value, 10) : 1;
    const roll = rollDice(selectedSides, Number.isFinite(count) && count > 0 ? count : 1);
    if (roll.values.length === 0) return;

    rollBtn.disabled = true;
    diceRow.classList.add("dice-rolling");
    diceRow.innerHTML = "";
    if (totalEl) totalEl.textContent = "";

    setTimeout(() => {
      diceRow.classList.remove("dice-rolling");
      renderDice(roll);
      history.push(roll);
      renderStats();
      rollBtn.disabled = false;
      rollBtn.focus();
    }, ROLL_DURATION_MS);
  });

  resetBtn?.addEventListener("click", () => {
    history.length = 0;
    diceRow.innerHTML = "";
    if (totalEl) totalEl.textContent = "";
    renderStats();
  });

  renderStats();
}
