import {
  type CompoundInterestResult,
  type ContributionEvery,
  type YearlyGrowthEntry,
  calculateCompoundInterest,
  depositTax,
} from "@belun/tool-engines/math/compound-interest-calculator";
import { bindArrowStep, formatMoney, formatPercent, parseNum, readNum } from "../../lib/num";

const SVG_NS = "http://www.w3.org/2000/svg";

export function mount(container: HTMLElement): void {
  const q = <T extends Element = HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const principalEl = q<HTMLInputElement>("[data-principal]");
  const rateEl = q<HTMLInputElement>("[data-rate]");
  const yearsEl = q<HTMLInputElement>("[data-years]");
  const frequencyEl = q<HTMLSelectElement>("[data-frequency]");
  const contributionEl = q<HTMLInputElement>("[data-contribution]");
  const everyEl = q<HTMLSelectElement>("[data-contribution-every]");
  const timingEl = q<HTMLSelectElement>("[data-contribution-timing]");
  const currencyEl = q<HTMLSelectElement>("[data-currency]");
  const taxEl = q<HTMLInputElement>("[data-tax]");
  const keyRateEl = q<HTMLInputElement>("[data-key-rate]");
  const finalAmountEl = q("[data-final-amount]");
  const totalDepositsEl = q("[data-total-deposits]");
  const totalInterestEl = q("[data-total-interest]");
  const effectiveEl = q("[data-effective-rate]");
  const taxAmountEl = q("[data-tax-amount]");
  const netInterestEl = q("[data-net-interest]");
  const taxRowEl = q("[data-tax-row]");
  const errorEl = q("[data-error]");
  const exampleNoteEl = q("[data-example-note]");
  const chartEl = q("[data-chart]");
  const scheduleBody = q("[data-schedule]");
  const scheduleHead = q("[data-schedule-head]");

  const d = container.dataset;
  const labels = {
    year: d.labelYear ?? "Year",
    deposits: d.labelDeposits ?? "Deposits",
    interest: d.labelInterest ?? "Interest",
    balance: d.labelBalance ?? "Balance",
    chart: d.labelChart ?? "Balance by year: deposits and interest",
  };

  // Until the user types, the example in the placeholders is calculated, so the
  // page never opens on an empty "—" result. Fields stay empty (nothing is saved).
  let touched = false;

  const symbol = () => currencyEl?.value ?? "$";
  const fmt = (n: number) => formatMoney(n, symbol());

  /** A field's number, or its placeholder while the page is untouched. */
  function value(el: HTMLInputElement | null, optional = false): number {
    if (!el) return optional ? 0 : Number.NaN;
    const raw = el.value.trim();
    if (raw === "") {
      if (!touched && el.placeholder) return parseNum(el.placeholder);
      return optional ? 0 : Number.NaN;
    }
    return readNum(el);
  }

  function message(code: string | null): string {
    if (!code || code === "invalid") return "";
    const key = `msg${code.replace(/(^|-)(\w)/g, (_, __, ch: string) => ch.toUpperCase())}`;
    return d[key] ?? "";
  }

  function update() {
    const allEmpty = [principalEl, rateEl, yearsEl, contributionEl].every(
      (el) => !el || el.value.trim() === "",
    );
    const example = !touched && allEmpty;
    exampleNoteEl?.classList.toggle("hidden", !example);

    const every = Number.parseInt(everyEl?.value ?? "1", 10) as ContributionEvery;
    const result = calculateCompoundInterest(
      value(principalEl),
      value(rateEl),
      value(yearsEl),
      Number.parseInt(frequencyEl?.value ?? "12", 10),
      value(contributionEl, true),
      {
        contributionEvery: every,
        contributionTiming: timingEl?.value === "start" ? "start" : "end",
      },
    );
    const ok = result.error === null;

    const text = message(result.error);
    if (errorEl) {
      errorEl.textContent = text;
      errorEl.classList.toggle("hidden", !text);
    }

    if (finalAmountEl) finalAmountEl.textContent = ok ? fmt(result.finalAmount) : "—";
    if (totalDepositsEl) totalDepositsEl.textContent = ok ? fmt(result.totalDeposits) : "—";
    if (totalInterestEl) totalInterestEl.textContent = ok ? fmt(result.totalInterest) : "—";
    if (effectiveEl) {
      effectiveEl.textContent = ok ? formatPercent(result.effectiveRate, { maxDecimals: 2 }) : "—";
    }

    updateTax(result);
    drawChart(ok ? result.schedule : []);
    renderTable(ok ? result.schedule : []);
  }

  function updateTax(result: CompoundInterestResult) {
    if (!taxEl) return;
    const rub = symbol() === "₽";
    container.querySelector<HTMLElement>("[data-tax-block]")?.classList.toggle("hidden", !rub);
    const on = rub && taxEl.checked && result.error === null;
    taxRowEl?.classList.toggle("hidden", !on);
    keyRateEl
      ?.closest<HTMLElement>("[data-key-rate-wrap]")
      ?.classList.toggle("hidden", !taxEl.checked);
    if (!on) return;
    const keyRate = readNum(keyRateEl);
    if (!Number.isFinite(keyRate) || keyRate <= 0) {
      if (taxAmountEl) taxAmountEl.textContent = "—";
      if (netInterestEl) netInterestEl.textContent = "—";
      return;
    }
    const tax = depositTax(result.schedule, keyRate);
    if (taxAmountEl) taxAmountEl.textContent = fmt(tax.totalTax);
    if (netInterestEl) netInterestEl.textContent = fmt(tax.netInterest);
  }

  function renderTable(schedule: YearlyGrowthEntry[]) {
    if (!scheduleBody || !scheduleHead) return;
    scheduleHead.replaceChildren();
    scheduleBody.replaceChildren();
    if (schedule.length === 0) return;

    const cell = (tag: "th" | "td", textValue: string, cls: string) => {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = textValue;
      return el;
    };
    const head = document.createElement("tr");
    head.className = "text-left text-zinc-600 dark:text-zinc-400";
    head.append(
      cell("th", labels.year, "py-2 pl-4 pr-4 font-medium"),
      cell("th", labels.deposits, "py-2 pr-4 font-medium text-right"),
      cell("th", labels.interest, "py-2 pr-4 font-medium text-right"),
      cell("th", labels.balance, "py-2 pr-4 font-medium text-right"),
    );
    scheduleHead.appendChild(head);

    const rows = schedule.map((r) => {
      const tr = document.createElement("tr");
      tr.className = "border-t border-zinc-100 dark:border-zinc-800";
      tr.append(
        cell(
          "td",
          String(r.year),
          "py-1.5 pl-4 pr-4 tabular-nums text-zinc-600 dark:text-zinc-400",
        ),
        cell("td", fmt(r.deposits), "py-1.5 pr-4 tabular-nums text-right"),
        cell("td", fmt(r.interest), "py-1.5 pr-4 tabular-nums text-right"),
        cell("td", fmt(r.balance), "py-1.5 pr-4 tabular-nums text-right font-medium"),
      );
      return tr;
    });
    scheduleBody.append(...rows);
  }

  /**
   * Stacked bars, one per year: money put in (blue) and interest earned so far
   * (orange). Palette slots 1–2 of the site's validated chart palette; the
   * table below is the accessible data view.
   */
  function drawChart(schedule: YearlyGrowthEntry[]) {
    if (!chartEl) return;
    chartEl.replaceChildren();
    chartEl.classList.toggle("hidden", schedule.length === 0);
    if (schedule.length === 0) return;

    const W = 640;
    const H = 220;
    const left = 8;
    const right = 8;
    const top = 12;
    const bottom = 22;
    let deposits = 0;
    const points = schedule.map((r) => {
      deposits += r.deposits;
      return { year: r.year, deposits, balance: r.balance };
    });
    const max = Math.max(...points.map((p) => Math.max(p.balance, p.deposits)), 1);
    const plotH = H - top - bottom;
    const slot = (W - left - right) / points.length;
    const barW = Math.max(2, Math.min(28, slot - 2));
    const y = (v: number) => top + plotH - (Math.max(0, v) / max) * plotH;

    const el = (name: string, attrs: Record<string, string | number>, content?: string) => {
      const node = document.createElementNS(SVG_NS, name);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      if (content !== undefined) node.textContent = content;
      return node;
    };

    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`,
      class: "w-full h-auto",
      role: "img",
      "aria-label": labels.chart,
    });
    svg.appendChild(
      el("line", {
        x1: left,
        x2: W - right,
        y1: top + plotH,
        y2: top + plotH,
        class: "stroke-zinc-300 dark:stroke-zinc-700",
        "stroke-width": 1,
      }),
    );

    const labelEvery = Math.ceil(points.length / 10);
    points.forEach((p, i) => {
      const x = left + i * slot + (slot - barW) / 2;
      const interest = Math.max(0, p.balance - p.deposits);
      const yDep = y(Math.min(p.deposits, p.balance));
      const yTop = y(p.balance);
      const g = el("g", {});
      g.appendChild(
        el(
          "title",
          {},
          `${labels.year} ${p.year}: ${labels.balance.toLowerCase()} ${fmt(p.balance)}; ${labels.deposits.toLowerCase()} ${fmt(p.deposits)}; ${labels.interest.toLowerCase()} ${fmt(interest)}`,
        ),
      );
      g.appendChild(
        el("rect", {
          x,
          y: yDep,
          width: barW,
          height: Math.max(0, top + plotH - yDep),
          class: "fill-[#2a78d6] dark:fill-[#3987e5]",
        }),
      );
      // 2 px surface gap between the two stacked segments.
      const interestH = yDep - yTop - 2;
      if (interestH > 0) {
        g.appendChild(
          el("rect", {
            x,
            y: yTop,
            width: barW,
            height: interestH,
            rx: Math.min(4, barW / 2),
            class: "fill-[#eb6834] dark:fill-[#d95926]",
          }),
        );
      }
      // Wide invisible hit target so the tooltip is easy to reach.
      g.appendChild(
        el("rect", { x: left + i * slot, y: top, width: slot, height: plotH, fill: "transparent" }),
      );
      svg.appendChild(g);
      if (i % labelEvery === labelEvery - 1 || i === points.length - 1) {
        svg.appendChild(
          el(
            "text",
            {
              x: x + barW / 2,
              y: H - 6,
              "text-anchor": "middle",
              class: "fill-zinc-600 dark:fill-zinc-400 text-[11px]",
            },
            String(p.year),
          ),
        );
      }
    });

    chartEl.appendChild(svg);
  }

  const markTouched = () => {
    touched = true;
  };
  for (const el of [principalEl, rateEl, yearsEl, contributionEl]) {
    el?.addEventListener("input", markTouched);
    el?.addEventListener("input", update);
  }
  // The key rate only changes the tax line, so it keeps the example mode.
  keyRateEl?.addEventListener("input", update);
  for (const el of [frequencyEl, everyEl, timingEl, currencyEl, taxEl]) {
    el?.addEventListener("change", update);
  }
  bindArrowStep(principalEl, { min: 0 });
  // Negative rates (fees, deflation) are allowed down to −99.9 %.
  bindArrowStep(rateEl, { step: 0.1 });
  bindArrowStep(yearsEl, { min: 0, max: 100 });
  bindArrowStep(contributionEl, { min: 0 });
  bindArrowStep(keyRateEl, { step: 0.25, min: 0 });

  update();
}
