import {
  POPULAR_CURRENCIES,
  type RatesTable,
  convertCurrency,
  currencyName,
  formatAmount,
  formatRate,
  parseRates,
} from "@belun/tool-engines/convert/currency-converter";
import { bindArrowStep, parseNum } from "../../lib/num";

const PRIMARY = "https://open.er-api.com/v6/latest/USD";
const FALLBACK = "https://api.frankfurter.dev/v1/latest?base=USD";

async function fetchRates(url: string): Promise<RatesTable> {
  const res = await fetch(url);
  const table = parseRates(await res.json());
  if (Object.keys(table.rates).length < 2) throw new Error("No rates returned");
  return table;
}

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const amountInput = container.querySelector<HTMLInputElement>("[data-amount]");
  const fromSelect = container.querySelector<HTMLSelectElement>("[data-from]");
  const toSelect = container.querySelector<HTMLSelectElement>("[data-to]");
  const btnSwap = container.querySelector<HTMLButtonElement>("[data-btn-swap]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const results = container.querySelector<HTMLElement>("[data-results]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const rateEl = container.querySelector<HTMLElement>("[data-rate]");
  const inverseEl = container.querySelector<HTMLElement>("[data-inverse]");
  const updatedEl = container.querySelector<HTMLElement>("[data-updated]");
  // ExchangeRate-API's open endpoint requires a visible attribution link; the fallback is
  // credited by name, so the line always names the table actually shown.
  const sourcePrimary = container.querySelector<HTMLElement>("[data-source-primary]");
  const sourceFallback = container.querySelector<HTMLElement>("[data-source-fallback]");

  if (!amountInput || !fromSelect || !toSelect || !status || !results) return;

  const t = {
    loading: lang === "ru" ? "Загружаем курсы валют…" : "Loading exchange rates…",
    error:
      lang === "ru"
        ? "Не удалось загрузить курсы валют. Проверьте соединение и обновите страницу."
        : "Could not load exchange rates. Check your connection and reload the page.",
    updated: lang === "ru" ? "Курсы обновлены:" : "Rates updated:",
    popular: lang === "ru" ? "Популярные" : "Popular",
    all: lang === "ru" ? "Все валюты" : "All currencies",
  };

  let table: RatesTable = { rates: {}, updated: "" };

  function populate(select: HTMLSelectElement, selected: string) {
    const codes = Object.keys(table.rates).sort();
    const popular = POPULAR_CURRENCIES.filter((code) => table.rates[code]);
    select.innerHTML = "";

    const addGroup = (label: string, groupCodes: string[]) => {
      const group = document.createElement("optgroup");
      group.label = label;
      for (const code of groupCodes) {
        const option = document.createElement("option");
        option.value = code;
        option.textContent = `${code} — ${currencyName(code, lang)}`;
        group.appendChild(option);
      }
      select.appendChild(group);
    };

    addGroup(t.popular, popular);
    addGroup(t.all, codes);
    select.value = table.rates[selected] ? selected : (popular[0] ?? codes[0]);
  }

  function update() {
    const amount = parseNum(amountInput.value);
    const result = convertCurrency(
      Number.isFinite(amount) ? amount : 0,
      fromSelect.value,
      toSelect.value,
      table.rates,
    );
    if (resultEl) resultEl.textContent = formatAmount(result.converted, result.to, lang);
    if (rateEl)
      rateEl.textContent = `1 ${result.from} = ${formatRate(result.rate, lang)} ${result.to}`;
    if (inverseEl)
      inverseEl.textContent = `1 ${result.to} = ${formatRate(result.inverseRate, lang)} ${result.from}`;
    if (updatedEl) updatedEl.textContent = table.updated ? `${t.updated} ${table.updated}` : "";
  }

  async function load() {
    status.textContent = t.loading;
    status.className =
      "text-xs px-3 py-2 rounded-lg text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900";
    try {
      let fromPrimary = true;
      try {
        table = await fetchRates(PRIMARY);
      } catch {
        table = await fetchRates(FALLBACK);
        fromPrimary = false;
      }
      sourcePrimary?.classList.toggle("hidden", !fromPrimary);
      sourceFallback?.classList.toggle("hidden", fromPrimary);
      populate(fromSelect, "USD");
      populate(toSelect, lang === "ru" ? "RUB" : "EUR");
      status.textContent = "";
      status.className = "";
      results.classList.remove("hidden");
      update();
    } catch {
      status.textContent = t.error;
      status.className =
        "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50";
    }
  }

  amountInput.addEventListener("input", update);
  bindArrowStep(amountInput, { min: 0 });
  fromSelect.addEventListener("change", update);
  toSelect.addEventListener("change", update);

  if (btnSwap) {
    btnSwap.addEventListener("click", () => {
      const from = fromSelect.value;
      fromSelect.value = toSelect.value;
      toSelect.value = from;
      update();
    });
  }

  load();
}
