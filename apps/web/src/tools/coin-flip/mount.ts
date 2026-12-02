import { type CoinSide, computeStats, flipCoin } from "@belun/tool-engines/utility/coin-flip";
import { formatInt, formatPercent } from "../../lib/num";

const FLIP_DURATION_MS = 700;
const HISTORY_DISPLAY_LIMIT = 50;

export function mount(container: HTMLElement): void {
  const coin = container.querySelector<HTMLElement>("[data-coin]");
  const flipBtn = container.querySelector<HTMLButtonElement>("[data-btn-flip]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-btn-reset]");
  const result = container.querySelector<HTMLElement>("[data-result]");
  const historyRow = container.querySelector<HTMLElement>("[data-history]");
  if (!coin || !flipBtn) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    total: get("data-total"),
    heads: get("data-heads"),
    tails: get("data-tails"),
    headsPercent: get("data-heads-percent"),
    tailsPercent: get("data-tails-percent"),
    streak: get("data-streak"),
  };

  const labels: Record<CoinSide, string> = {
    heads: container.dataset.labelHeads ?? "Heads",
    tails: container.dataset.labelTails ?? "Tails",
  };

  const history: CoinSide[] = [];

  function render(): void {
    const stats = computeStats(history);
    if (els.total) els.total.textContent = formatInt(stats.total);
    if (els.heads) els.heads.textContent = formatInt(stats.heads);
    if (els.tails) els.tails.textContent = formatInt(stats.tails);
    if (els.headsPercent) els.headsPercent.textContent = formatPercent(stats.headsPercent);
    if (els.tailsPercent) els.tailsPercent.textContent = formatPercent(stats.tailsPercent);
    if (els.streak) {
      els.streak.textContent = stats.streakSide
        ? `${stats.streak} × ${labels[stats.streakSide]}`
        : "—";
    }

    if (historyRow) {
      historyRow.innerHTML = "";
      const recent = history.slice(-HISTORY_DISPLAY_LIMIT).reverse();
      for (const side of recent) {
        const chip = document.createElement("span");
        chip.textContent = labels[side].charAt(0);
        chip.title = labels[side];
        chip.className =
          side === "heads"
            ? "inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
            : "inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-300 dark:border-zinc-600 text-xs font-semibold";
        historyRow.appendChild(chip);
      }
    }
  }

  flipBtn.addEventListener("click", () => {
    const side = flipCoin();
    flipBtn.disabled = true;
    coin.textContent = "";
    if (result) result.textContent = "";
    coin.classList.add("coin-flipping");

    setTimeout(() => {
      coin.classList.remove("coin-flipping");
      coin.textContent = labels[side].charAt(0);
      if (result) result.textContent = labels[side];
      history.push(side);
      render();
      flipBtn.disabled = false;
      flipBtn.focus();
    }, FLIP_DURATION_MS);
  });

  resetBtn?.addEventListener("click", () => {
    history.length = 0;
    coin.textContent = "?";
    if (result) result.textContent = "";
    render();
  });

  render();
}
