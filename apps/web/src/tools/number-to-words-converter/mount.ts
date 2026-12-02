import {
  type AndStyle,
  type ChequeUnit,
  type CurrencyCode,
  type NumberSystem,
  type NumberToWordsResult,
  type RuCase,
  type TextCaseStyle,
  amountsMatch,
  applyTextCase,
  contractLine,
  currencyMinorDigits,
  numberToWords,
  ruWordsToNumber,
  vatInWords,
  wordsToNumber,
} from "@belun/tool-engines/convert/number-to-words-converter";
import { bindArrowStep, readNum } from "../../lib/num";

/** Output rows; a page renders the ones it needs, in its own order. */
const ROWS = [
  "words",
  "currency-words",
  "cheque",
  "contract",
  "vat",
  "ordinal",
  "bank",
  "grouped",
] as const;
type RowKey = (typeof ROWS)[number];

/** Currencies whose amounts are grouped and read in lakh and crore: India, Pakistan, Bangladesh. */
const LAKH_CURRENCIES = new Set(["inr", "pkr", "bdt"]);

/** The standard VAT rate of the country behind a currency, offered when it is picked (RU page). */
const VAT_BY_CURRENCY: Partial<Record<string, string>> = {
  rub: "22",
  byn: "20",
  kzt: "16",
};

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const input = container.querySelector<HTMLInputElement>("[data-input]");
  if (!input) return;

  const currencySelect = container.querySelector<HTMLSelectElement>("[data-currency]");
  const caseSelect = container.querySelector<HTMLSelectElement>("[data-case]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  // «1.000»: read as a decimal, offered as a thousand.
  const hintEl = container.querySelector<HTMLElement>("[data-hint]");
  const hintText = container.querySelector<HTMLElement>("[data-hint-text]");
  const hintApply = container.querySelector<HTMLButtonElement>("[data-hint-apply]");
  // English-only controls; the Russian page simply does not render them.
  const systemSelect = container.querySelector<HTMLSelectElement>("[data-system]");
  const andSelect = container.querySelector<HTMLSelectElement>("[data-and]");
  const onlyBox = container.querySelector<HTMLInputElement>("[data-only]");
  const unitSelect = container.querySelector<HTMLSelectElement>("[data-cheque-unit]");
  const checkInput = container.querySelector<HTMLTextAreaElement>("[data-check-input]");
  const checkOut = container.querySelector<HTMLElement>("[data-check-out]");
  // Russian-only controls: grammatical case, VAT, «00 копеек».
  const ruCaseSelect = container.querySelector<HTMLSelectElement>("[data-ru-case]");
  const vatMode = container.querySelector<HTMLSelectElement>("[data-vat-mode]");
  const vatRate = container.querySelector<HTMLSelectElement>("[data-vat-rate]");
  const vatFigures = container.querySelector<HTMLElement>("[data-vat-figures]");
  const zeroBox = container.querySelector<HTMLInputElement>("[data-zero-minor]");
  let vatRateTouched = false;
  let systemTouched = false;
  let last: NumberToWordsResult | null = null;

  const copyLabel = lang === "ru" ? "Копировать" : "Copy";
  const copiedLabel = lang === "ru" ? "Скопировано!" : "Copied!";

  const rows = new Map<RowKey, { wrap: HTMLElement | null; out: HTMLElement | null }>();
  for (const key of ROWS) {
    rows.set(key, {
      wrap: container.querySelector<HTMLElement>(`[data-row="${key}"]`),
      out: container.querySelector<HTMLElement>(`[data-out="${key}"]`),
    });
  }

  function setRow(key: RowKey, value: string): void {
    const row = rows.get(key);
    if (!row) return;
    if (row.out) row.out.textContent = value;
    row.wrap?.classList.toggle("hidden", !value);
  }

  function currentSystem(): NumberSystem {
    return systemSelect?.value === "indian" ? "indian" : "international";
  }

  /** Reads the pasted words back into digits and compares them with the figure above. */
  function updateCheck(): void {
    if (!checkInput || !checkOut) return;
    const currency = (currencySelect?.value as CurrencyCode) ?? "none";
    const read = lang === "ru" ? ruWordsToNumber : wordsToNumber;
    const back = read(checkInput.value, { minorDigits: currencyMinorDigits(currency) });
    let state = "";
    let text = "";
    if (back.error) {
      state = "error";
      text = back.error;
    } else if (back.ok) {
      const shown =
        numberToWords(back.value, { lang, system: currentSystem() }).grouped || back.value;
      if (last?.ok) {
        const same =
          amountsMatch(back.value, last.normalized) || amountsMatch(back.value, last.rounded);
        state = same ? "match" : "mismatch";
        if (lang === "ru") {
          text = same
            ? `✓ Словами написано ${shown} — совпадает с цифрами.`
            : `✗ Словами написано ${shown}, а цифрами — ${last.grouped}.`;
        } else {
          text = same
            ? `✓ Reads as ${shown}, which matches the figure.`
            : `✗ Reads as ${shown}, but the figure is ${last.grouped}.`;
        }
      } else {
        state = "plain";
        text = lang === "ru" ? `Словами написано ${shown}.` : `Reads as ${shown}.`;
      }
    }
    checkOut.textContent = text;
    checkOut.dataset.state = state;
    checkOut.classList.toggle("hidden", !text);
    checkOut.classList.toggle("text-emerald-700", state === "match");
    checkOut.classList.toggle("dark:text-emerald-400", state === "match");
    checkOut.classList.toggle("text-red-600", state === "mismatch" || state === "error");
    checkOut.classList.toggle("dark:text-red-400", state === "mismatch" || state === "error");
  }

  /** The RU line with VAT: «…, в том числе НДС 22% — …» plus the three figures under it. */
  function updateVat(
    result: NumberToWordsResult,
    currency: CurrencyCode,
    ruCase: RuCase,
    omitZeroMinor: boolean,
    style: TextCaseStyle,
  ): void {
    const mode = vatMode?.value ?? "none";
    const taxed = mode === "included" || mode === "added";
    if (vatRate) vatRate.disabled = !taxed;
    let line = "";
    let figures = "";
    if (mode === "exempt" && result.contract) {
      line = `${result.cheque}, НДС не облагается`;
    } else if (taxed && vatRate) {
      const vat = vatInWords(result.normalized, {
        currency,
        ruCase,
        omitZeroMinor,
        mode,
        rate: Number(vatRate.value),
      });
      if (vat.ok) {
        // Non-breaking spaces keep each figure on one line.
        const money = (v: string) =>
          numberToWords(v, { lang, currency }).groupedMoney.replace(/ /g, "\u00a0");
        line = vat.line;
        figures = `Без НДС ${money(vat.net)} · НДС ${money(vat.tax)} · с НДС ${money(vat.gross)}`;
      }
    }
    setRow("vat", applyTextCase(line, style));
    if (vatFigures) {
      vatFigures.textContent = figures;
      vatFigures.classList.toggle("hidden", !figures);
    }
  }

  /** A figure with one separator before three digits has two readings: say which one is used. */
  function updateHint(result: NumberToWordsResult): void {
    if (!hintEl || !hintText || !hintApply || !input) return;
    const other = result.asThousands;
    hintEl.classList.toggle("hidden", !other);
    if (!other) {
      hintText.textContent = "";
      return;
    }
    // Non-breaking spaces keep the figure on one line.
    const thousands = other.replace(/ /g, "\u00a0");
    if (lang === "ru") {
      const mark = input.value.includes(",") ? "Запятая прочитана" : "Точка прочитана";
      hintText.textContent = `${mark} как десятичный знак, получилось ${result.grouped}.`;
      hintApply.textContent = `Это тысячи: ${thousands}`;
    } else {
      hintText.textContent = `The point is read as a decimal point: ${result.grouped}.`;
      hintApply.textContent = `I mean ${thousands}`;
    }
  }

  function update(): void {
    if (!input) return;
    const currency = (currencySelect?.value as CurrencyCode) ?? "none";
    const style = (caseSelect?.value as TextCaseStyle) ?? "lower";
    const andStyle: AndStyle = andSelect?.value === "uk" ? "uk" : "us";
    const chequeUnit = (unitSelect?.value as ChequeUnit) ?? "before";
    const ruCase = (ruCaseSelect?.value as RuCase) ?? "nom";
    const omitZeroMinor = zeroBox ? !zeroBox.checked : false;
    const result = numberToWords(input.value, {
      lang,
      currency,
      system: currentSystem(),
      andStyle,
      only: onlyBox?.checked ?? false,
      chequeUnit,
      ruCase,
      omitZeroMinor,
    });
    last = result;

    if (errorEl) {
      // The page supplies the message for each error code in its own language.
      const message = result.errorCode
        ? (errorEl.getAttribute(`data-error-${result.errorCode}`) ?? result.error)
        : result.error;
      errorEl.textContent = message;
      errorEl.classList.toggle("hidden", !message);
    }
    input.setAttribute("aria-invalid", result.error ? "true" : "false");
    updateHint(result);

    if (!result.ok) {
      for (const key of ROWS) setRow(key, "");
      updateCheck();
      return;
    }

    setRow("words", applyTextCase(result.words, style));
    setRow("currency-words", applyTextCase(result.currencyWords, style));
    // "… и 56/100" is the American cheque notation; Russian documents never write an amount
    // without its currency, so the row only appears once a currency is chosen.
    const cheque = lang === "ru" && currency === "none" ? "" : result.cheque;
    setRow("cheque", applyTextCase(cheque, style));
    setRow("contract", result.contract ? contractLine(result.contract, style) : "");
    updateVat(result, currency, ruCase, omitZeroMinor, style);
    // «Тринадцатый» answers a question about a number, not about a sum of money.
    const ordinal = lang === "ru" && currency !== "none" ? "" : result.ordinal;
    setRow("ordinal", applyTextCase(ordinal, style));
    setRow("bank", result.bankFigure);
    setRow("grouped", result.grouped);
    updateCheck();
  }

  input.addEventListener("input", update);
  // Arrow keys step the number, but only while it is a plain number a double holds exactly:
  // up to 21 digits are allowed, and stepping "123456789012345678901" (or text the engine
  // reads but readNum does not) would round or wipe it. Registered first so it can veto.
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    if (!Number.isSafeInteger(Math.trunc(readNum(input)))) e.stopImmediatePropagation();
  });
  bindArrowStep(input);
  currencySelect?.addEventListener("change", () => {
    // Rupee and taka amounts are read in lakh and crore, every other currency in millions,
    // unless the user has chosen the system by hand.
    if (systemSelect && !systemTouched) {
      systemSelect.value = LAKH_CURRENCIES.has(currencySelect.value) ? "indian" : "international";
    }
    const standardRate = VAT_BY_CURRENCY[currencySelect.value];
    if (vatRate && !vatRateTouched && standardRate) vatRate.value = standardRate;
    update();
  });
  caseSelect?.addEventListener("change", update);
  systemSelect?.addEventListener("change", () => {
    systemTouched = true;
    update();
  });
  andSelect?.addEventListener("change", update);
  onlyBox?.addEventListener("change", update);
  unitSelect?.addEventListener("change", update);
  ruCaseSelect?.addEventListener("change", update);
  vatMode?.addEventListener("change", update);
  vatRate?.addEventListener("change", () => {
    vatRateTouched = true;
    update();
  });
  zeroBox?.addEventListener("change", update);
  hintApply?.addEventListener("click", () => {
    if (!last?.asThousands) return;
    input.value = last.asThousands.replace("−", "-");
    update();
    // The button has just hidden itself: keep the focus next to the result it changed.
    input.focus();
  });
  checkInput?.addEventListener("input", updateCheck);

  /** Without clipboard access, select the text so a manual copy is one keystroke away. */
  function selectText(el: HTMLElement): void {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    let timer: number | undefined;
    btn.addEventListener("click", () => {
      const key = btn.dataset.copy as RowKey;
      const out = rows.get(key)?.out;
      const value = out?.textContent ?? "";
      if (!out || !value) return;
      const clip = navigator.clipboard;
      if (!clip?.writeText) {
        selectText(out);
        return;
      }
      clip
        .writeText(value)
        .then(() => {
          window.clearTimeout(timer);
          btn.textContent = copiedLabel;
          timer = window.setTimeout(() => {
            btn.textContent = copyLabel;
          }, 1500);
        })
        .catch(() => selectText(out));
    });
  }

  update();
}
