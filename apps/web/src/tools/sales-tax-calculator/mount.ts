import {
  type DiscountKind,
  MAX_AMOUNT,
  calculateSalesTax,
  combineTaxRates,
  discountedSale,
  findUsState,
  splitTaxAmount,
  taxRateFromPrices,
  usStateRange,
} from "@belun/tool-engines/math/sales-tax-calculator";
import { bindArrowStep, formatNumber, parseDecimal } from "../../lib/num";

const ACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const INACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg transition-colors text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";
const INVALID = ["ring-2", "ring-red-400"];

/** A currency word or code around a pasted amount: "10 000 руб.", "USD 50", "C$ 20". */
const CURRENCY_WORD =
  /^(?:[ca]\$|usd|eur|gbp|cad|aud)\s*|\s*(?:руб(?:\.|лей|ля|ль)?|р\.?|тенге|тг\.?|rub|byn|kzt|usd|eur|gbp|cad|aud)$/iu;

/** One field: its number (NaN when empty or wrong) and what is wrong with it, if anything. */
interface Field {
  value: number;
  empty: boolean;
  problem: "" | "number" | "negative" | "range";
}

/**
 * Reads a field with the site's shared parser: the comma is the decimal sign on the Russian
 * page, and text that is not one plain number ("1e20", "12 5") is a problem, not a guess.
 */
function readField(el: HTMLInputElement | null, max: number): Field {
  const raw = el?.value ?? "";
  const r = parseDecimal(raw.trim().replace(CURRENCY_WORD, ""));
  if (!r.ok) {
    const empty = raw.trim() === "";
    return { value: Number.NaN, empty, problem: empty ? "" : "number" };
  }
  const problem = r.value < 0 ? "negative" : r.value > max ? "range" : "";
  return { value: problem ? Number.NaN : r.value, empty: false, problem };
}

export function mount(container: HTMLElement): void {
  const amountEl = container.querySelector<HTMLInputElement>("[data-amount]");
  const stateRateEl = container.querySelector<HTMLInputElement>("[data-state-rate]");
  const localRateEl = container.querySelector<HTMLInputElement>("[data-local-rate]");
  const currencyEl = container.querySelector<HTMLSelectElement>("[data-currency]");
  const regionEl = container.querySelector<HTMLSelectElement>("[data-region]");
  const modeBtns = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-mode]"));
  /** Optional one-click rates, e.g. `<button data-rate-preset="22">`. */
  const presetBtns = Array.from(
    container.querySelectorAll<HTMLButtonElement>("[data-rate-preset]"),
  );

  // Optional per-page formatting; the defaults are what the English page always used.
  const locale = container.dataset.locale ?? "en-US";
  const fixedCurrency = container.dataset.currencySymbol;
  const currencyAfter = container.dataset.currencyPosition === "after";

  /** Reasons under the fields; the texts are in data-msg-* attributes of the element. */
  const inputErrorEl = container.querySelector<HTMLElement>("[data-input-error]");
  const discountErrorEl = container.querySelector<HTMLElement>("[data-discount-error]");
  const revErrorEl = container.querySelector<HTMLElement>("[data-rev-error]");

  const amountLabelEl = container.querySelector<HTMLElement>("[data-amount-label]");
  const netEl = container.querySelector<HTMLElement>("[data-net]");
  const taxEl = container.querySelector<HTMLElement>("[data-tax]");
  const grossEl = container.querySelector<HTMLElement>("[data-gross]");
  const combinedEl = container.querySelector<HTMLElement>("[data-combined-rate]");

  const splitEl = container.querySelector<HTMLElement>("[data-split]");
  const stateTaxEl = container.querySelector<HTMLElement>("[data-state-tax]");
  const localTaxEl = container.querySelector<HTMLElement>("[data-local-tax]");

  const revNetEl = container.querySelector<HTMLInputElement>("[data-rev-net]");
  const revGrossEl = container.querySelector<HTMLInputElement>("[data-rev-gross]");
  const revRateEl = container.querySelector<HTMLElement>("[data-rev-rate]");
  const revTaxEl = container.querySelector<HTMLElement>("[data-rev-tax]");

  /** Optional ready-to-paste line for an invoice: "… в т. ч. НДС 22% — 2 200,00 ₽". */
  const docLineEl = container.querySelector<HTMLElement>("[data-doc-line]");
  const docCopyBtn = container.querySelector<HTMLButtonElement>("[data-doc-copy]");

  /**
   * Optional US-state note under the inputs. Options of the region select may carry
   * `data-state="TX"`; the note then shows the state, average local and highest rates
   * (templates in data attributes, so the mount stays language-free) and a button that
   * puts the average local rate into the local field.
   */
  const regionNoteEl = container.querySelector<HTMLElement>("[data-region-note]");
  const regionTextEl = container.querySelector<HTMLElement>("[data-region-text]");
  const localFillBtn = container.querySelector<HTMLButtonElement>("[data-local-fill]");

  /** Optional discount / coupon box; it applies in add mode only. */
  const discountBoxEl = container.querySelector<HTMLDetailsElement>("[data-discount-box]");
  const discountEl = container.querySelector<HTMLInputElement>("[data-discount]");
  const discountUnitEl = container.querySelector<HTMLSelectElement>("[data-discount-unit]");
  const discountKindEl = container.querySelector<HTMLSelectElement>("[data-discount-kind]");
  const discountLineEl = container.querySelector<HTMLElement>("[data-discount-line]");
  const discountOffEl = container.querySelector<HTMLElement>("[data-discount-off]");

  /**
   * Optional wording of the tax. An option of the region select with `data-preset-tax="VAT"`
   * (and `data-preset-symbol`) turns "sales tax" into that name and the currency into the
   * country's. A local field stays only where the option names it (`data-preset-local-label`).
   */
  const taxNameEls = Array.from(container.querySelectorAll<HTMLElement>("[data-tax-name]"));
  const rateLabelEl = container.querySelector<HTMLElement>("[data-rate-label]");
  const localLabelEl = container.querySelector<HTMLElement>("[data-local-label]");
  const localBoxEl = container.querySelector<HTMLElement>("[data-local-box]");
  const splitStateEl = container.querySelector<HTMLElement>("[data-split-state]");
  const splitLocalEl = container.querySelector<HTMLElement>("[data-split-local]");

  let mode: "add" | "remove" = "add";
  /** "VAT" or "GST" from a country preset; empty for the page's own tax name. */
  let presetTax = "";
  /** The local field holds a state average the button put there, not a typed rate. */
  let localFromState = false;

  function money(n: number): string {
    const symbol = currencyEl?.value ?? fixedCurrency ?? "$";
    const digits = n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currencyAfter ? `${digits}\u00a0${symbol}` : symbol + digits;
  }

  function percent(n: number): string {
    return `${n.toLocaleString(locale, { maximumFractionDigits: 4 })}%`;
  }

  /** Shows `data-msg-{key}` in `box`, or hides it when there is nothing to say. */
  function say(box: HTMLElement | null, key: string) {
    if (!box) return;
    const text = key ? (box.getAttribute(`data-msg-${key}`) ?? "") : "";
    const full = text.replace("{max}", formatNumber(MAX_AMOUNT));
    if (box.textContent !== full) box.textContent = full;
    box.classList.toggle("hidden", !full);
  }

  function markInvalid(el: HTMLInputElement | null, invalid: boolean) {
    if (!el) return;
    el.setAttribute("aria-invalid", String(invalid));
    for (const cls of INVALID) el.classList.toggle(cls, invalid);
  }

  function syncPresets() {
    const rate = readField(stateRateEl, 100).value;
    for (const btn of presetBtns) {
      const symbol = btn.dataset.presetSymbol;
      const active =
        Number.parseFloat(btn.dataset.ratePreset ?? "") === rate &&
        (!symbol || !currencyEl || symbol === currencyEl.value);
      btn.className = active ? ACTIVE_BTN : INACTIVE_BTN;
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function taxName(): string {
    return presetTax || (container.dataset.taxLabel ?? "");
  }

  /** Puts the page in the wording of a region option; null is the page's own tax. */
  function setTax(option: HTMLOptionElement | null) {
    const next = option?.dataset.presetTax ?? "";
    const symbol = option?.dataset.presetSymbol;
    if (currencyEl && symbol) currencyEl.value = symbol;
    // Leaving a country preset: back to the page's first currency.
    else if (currencyEl && presetTax && !next) currencyEl.selectedIndex = 0;
    const changed = presetTax !== next;
    presetTax = next;

    for (const el of taxNameEls) el.textContent = taxName();
    const swap = (el: HTMLElement | null, text: string | undefined) => {
      if (!el) return;
      el.dataset.own ??= el.textContent ?? "";
      el.textContent = text ?? el.dataset.own;
    };
    const localLabel = option?.dataset.presetLocalLabel;
    swap(rateLabelEl, next ? option?.dataset.presetRateLabel : undefined);
    swap(localLabelEl, localLabel);
    swap(splitStateEl, option?.dataset.presetSplitState);
    swap(splitLocalEl, option?.dataset.presetSplitLocal);
    const showLocal = !next || localLabel !== undefined;
    localBoxEl?.classList.toggle("hidden", !showLocal);
    // A county rate is not a provincial one, and a hidden field must not add to the rate.
    if ((changed || !showLocal) && localRateEl) {
      localRateEl.value = "";
      localFromState = false;
    }
  }

  function syncMode() {
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === mode;
      btn.className = active ? ACTIVE_BTN : INACTIVE_BTN;
      btn.setAttribute("aria-pressed", String(active));
    }
    if (amountLabelEl) {
      const next =
        mode === "add" ? amountLabelEl.dataset.labelAdd : amountLabelEl.dataset.labelRemove;
      if (next) amountLabelEl.textContent = next;
    }
  }

  function update() {
    const amount = readField(amountEl, MAX_AMOUNT);
    const stateRate = readField(stateRateEl, 100);
    const localRate = readField(localRateEl, 100);
    const discount = readField(discountEl, MAX_AMOUNT);

    // An empty rate is 0%; a typed rate outside 0–100% is a typo to flag, not to clamp.
    const rateProblem = stateRate.problem || localRate.problem;
    markInvalid(amountEl, amount.problem !== "");
    markInvalid(stateRateEl, stateRate.problem !== "");
    markInvalid(localRateEl, localRate.problem !== "");
    say(
      inputErrorEl,
      amount.problem
        ? `amount-${amount.problem}`
        : rateProblem && (rateProblem === "number" ? "rate-number" : "rate-range"),
    );

    const safeState = Number.isFinite(stateRate.value) ? stateRate.value : 0;
    const safeLocal = Number.isFinite(localRate.value) ? localRate.value : 0;
    const combined = combineTaxRates(safeState, safeLocal);

    if (combinedEl) combinedEl.textContent = rateProblem ? "—" : percent(combined);
    syncPresets();

    const plain = calculateSalesTax(amount.value, combined, mode);
    let result = { ...plain, taxableAmount: plain.netAmount, discount: 0 };

    let discountProblem = "";
    const discountOn = mode === "add" && !discount.empty && discount.value !== 0;
    if (discountOn) {
      const isPercent = (discountUnitEl?.value ?? "percent") === "percent";
      if (discount.problem) discountProblem = discount.problem;
      else if (isPercent && discount.value > 100) discountProblem = "percent";
      else if (plain.valid) {
        const sale = discountedSale({
          price: amount.value,
          discount: discount.value,
          discountIsPercent: isPercent,
          kind: (discountKindEl?.value === "manufacturer"
            ? "manufacturer"
            : "store") as DiscountKind,
          ratePercent: combined,
        });
        if (sale.valid) result = sale;
        else discountProblem = "price";
      }
      if (discountProblem === "range") discountProblem = isPercent ? "percent" : "price";
    }
    markInvalid(discountEl, discountProblem !== "");
    say(discountErrorEl, discountProblem);
    // The reason must be visible: the price may have been changed with the box closed.
    if (discountProblem && discountBoxEl) discountBoxEl.open = true;
    if (discountEl) discountEl.disabled = mode !== "add";
    if (discountUnitEl) discountUnitEl.disabled = mode !== "add";
    if (discountKindEl) discountKindEl.disabled = mode !== "add";
    discountOffEl?.classList.toggle("hidden", mode === "add");

    const ok = plain.valid && !rateProblem && !discountProblem;

    if (netEl) netEl.textContent = ok ? money(result.netAmount) : "—";
    if (taxEl) taxEl.textContent = ok ? money(result.taxAmount) : "—";
    if (grossEl) grossEl.textContent = ok ? money(result.grossAmount) : "—";

    const showSplit = ok && safeLocal > 0 && safeState > 0;
    splitEl?.classList.toggle("hidden", !showSplit);
    if (showSplit) {
      const [statePart, localPart] = splitTaxAmount(
        result.taxableAmount,
        [safeState, safeLocal],
        result.taxAmount,
      );
      if (stateTaxEl) stateTaxEl.textContent = money(statePart ?? 0);
      if (localTaxEl) localTaxEl.textContent = money(localPart ?? 0);
    }

    if (discountLineEl) {
      const show = ok && discountOn && result.discount > 0;
      discountLineEl.classList.toggle("hidden", !show);
      if (show) {
        discountLineEl.textContent = (discountLineEl.dataset.template ?? "")
          .replace("{Tax}", taxName())
          .replace("{discount}", money(result.discount))
          .replace("{taxable}", money(result.taxableAmount));
      }
    }

    if (docLineEl) {
      const template = docLineEl.dataset.template ?? "";
      docLineEl.textContent =
        ok && template
          ? template
              .replace("{taxName}", presetTax || (container.dataset.taxInline ?? ""))
              .replace("{gross}", money(result.grossAmount))
              .replace("{rate}", percent(combined))
              .replace("{tax}", money(result.taxAmount))
              .replace("{net}", money(result.netAmount))
          : "—";
      if (docCopyBtn) docCopyBtn.disabled = !ok;
    }
  }

  /** `done`: the field is finished, so a total below the subtotal is no longer half-typed. */
  function updateReverse(
    done = document.activeElement !== revNetEl && document.activeElement !== revGrossEl,
  ) {
    const net = readField(revNetEl, MAX_AMOUNT);
    const gross = readField(revGrossEl, MAX_AMOUNT);
    const result = taxRateFromPrices(net.value, gross.value);
    const problem = net.problem || gross.problem;
    const zero = done && net.value === 0;
    const below = done && !problem && gross.value < net.value;
    markInvalid(revNetEl, net.problem !== "" || zero);
    markInvalid(revGrossEl, gross.problem !== "" || below);
    say(revErrorEl, problem || (zero ? "zero" : below ? "below" : ""));
    if (revRateEl) revRateEl.textContent = result.valid ? percent(result.ratePercent) : "—";
    if (revTaxEl) revTaxEl.textContent = result.valid ? money(result.taxAmount) : "—";
  }

  for (const btn of modeBtns) {
    btn.addEventListener("click", () => {
      mode = btn.dataset.mode === "remove" ? "remove" : "add";
      syncMode();
      update();
    });
  }

  function syncRegionNote() {
    if (!regionNoteEl || !regionEl) return;
    const code = regionEl.selectedOptions[0]?.dataset.state ?? "";
    const s = code ? findUsState(code) : undefined;
    regionNoteEl.classList.toggle("hidden", !s);
    if (!s) return;
    const range = usStateRange(s);
    const flat = range.max === range.min;
    const data = regionTextEl?.dataset;
    const template =
      (s.reduced !== undefined
        ? data?.templateReduced
        : flat
          ? data?.templateFlat
          : data?.template) ?? "";
    const fill = (t: string) =>
      t
        .replace("{name}", s.name)
        .replace("{state}", percent(s.state))
        .replace("{avgLocal}", percent(s.avgLocal))
        .replace("{typical}", percent(range.typical))
        .replace("{min}", percent(range.min))
        .replace("{max}", percent(range.max));
    if (regionTextEl) regionTextEl.textContent = fill(template);
    if (localFillBtn) {
      localFillBtn.classList.toggle("hidden", s.avgLocal === 0);
      localFillBtn.dataset.rate = String(s.avgLocal);
      localFillBtn.textContent = fill(localFillBtn.dataset.template ?? "");
    }
  }

  regionEl?.addEventListener("change", () => {
    const rate = regionEl.value;
    setTax(regionEl.selectedOptions[0] ?? null);
    if (rate !== "" && stateRateEl) {
      stateRateEl.value = rate;
      // An average the button filled in belonged to the previous state.
      if (localFromState && localRateEl) {
        localRateEl.value = "";
        localFromState = false;
      }
    }
    update();
    updateReverse();
    syncRegionNote();
  });

  localFillBtn?.addEventListener("click", () => {
    if (!localRateEl) return;
    localRateEl.value = localFillBtn.dataset.rate ?? "";
    localFromState = true;
    update();
  });

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => {
      if (!stateRateEl) return;
      stateRateEl.value = btn.dataset.ratePreset ?? "";
      const symbol = btn.dataset.presetSymbol;
      if (currencyEl && symbol) currencyEl.value = symbol;
      update();
      updateReverse();
    });
  }

  // Text fields get the ArrowUp/Down stepping of type="number".
  const fields = [amountEl, stateRateEl, localRateEl, revNetEl, revGrossEl, discountEl];
  for (const el of fields) {
    bindArrowStep(el, { min: 0 });
  }

  for (const el of [amountEl, discountEl]) {
    el?.addEventListener("input", update);
  }
  for (const el of [discountUnitEl, discountKindEl]) {
    el?.addEventListener("change", update);
  }
  localRateEl?.addEventListener("input", () => {
    localFromState = false;
    update();
  });
  stateRateEl?.addEventListener("input", () => {
    // A hand-typed rate no longer matches the preset the select shows.
    if (regionEl) regionEl.value = "";
    syncRegionNote();
    update();
  });
  for (const el of [revNetEl, revGrossEl]) {
    el?.addEventListener("input", () => updateReverse());
    el?.addEventListener("change", () => updateReverse(true));
  }
  currencyEl?.addEventListener("change", () => {
    // Back to the page's own currency with a typed rate: the country preset is over.
    if (presetTax && !regionEl?.value && currencyEl.selectedIndex === 0) setTax(null);
    update();
    updateReverse();
  });

  if (docCopyBtn && docLineEl) {
    const label = docCopyBtn.textContent ?? "";
    let timer: number | undefined;
    docCopyBtn.addEventListener("click", () => {
      const text = docLineEl.textContent ?? "";
      if (!text || text === "—") return;
      const done = (msg: string | undefined) => {
        window.clearTimeout(timer);
        docCopyBtn.textContent = msg ?? label;
        timer = window.setTimeout(() => {
          docCopyBtn.textContent = label;
        }, 1500);
      };
      const select = () => {
        const range = document.createRange();
        range.selectNodeContents(docLineEl);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        done(docCopyBtn.dataset.copyFailedLabel);
      };
      const clip = navigator.clipboard;
      if (!clip?.writeText) {
        select();
        return;
      }
      clip
        .writeText(text)
        .then(() => done(docCopyBtn.dataset.copiedLabel))
        .catch(select);
    });
  }

  syncMode();
  syncRegionNote();
  update();
  updateReverse();
}
