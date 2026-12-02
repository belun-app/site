import { numberToWords } from "@belun/tool-engines/convert/number-to-words-converter";
import {
  type DateOrder,
  type RomanResult,
  arabicToRoman,
  convertRomanDate,
  convertRomanList,
  romanToArabic,
  romanToTyped,
} from "@belun/tool-engines/convert/roman-numeral-converter";
import { bindCopy } from "../../lib/copy";
import { formatInt, pageLang } from "../../lib/num";

/** Numbers above 3999 are written with a bar (V̅ = 5000), up to 3,999,999. */
const OPTIONS = { vinculum: true } as const;

/** `bad-form` → `msgBadForm`: the dataset key of a `data-msg-bad-form` attribute. */
const msgKey = (code: string) =>
  `msg${code.replace(/(^|-)([a-z])/g, (_m, _d, c: string) => c.toUpperCase())}`;

/**
 * The engine's `error` strings are English. Pages in another language put translations on the
 * error element as `data-msg-<code>` attributes; `%s` in them is replaced by the input. A
 * malformed numeral that still adds up to a number gets `data-msg-suggest` ("%r (%n)").
 */
function messageFor(result: RomanResult, errorEl: HTMLElement | null): string {
  if (!result.code) return "";
  const translated = errorEl?.dataset[msgKey(result.code)];
  let message = translated ? translated.replace("%s", result.roman) : result.error;
  const hint = errorEl?.dataset.msgSuggest;
  if (result.suggestion && hint) {
    message += ` ${hint
      .replace("%r", result.suggestion.roman)
      .replace("%n", formatInt(result.suggestion.arabic))}`;
  }
  return message;
}

export function mount(container: HTMLElement): void {
  const arabicInput = container.querySelector<HTMLInputElement>("[data-arabic]");
  const romanInput = container.querySelector<HTMLInputElement>("[data-roman]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const breakdownWrap = container.querySelector<HTMLElement>("[data-breakdown-wrap]");
  const breakdownEl = container.querySelector<HTMLElement>("[data-breakdown]");
  const wordsEl = container.querySelector<HTMLElement>("[data-words]");
  const typedEl = container.querySelector<HTMLElement>("[data-typed]");

  if (!arabicInput || !romanInput) return;

  const lang = pageLang() === "ru" ? "ru" : "en";
  /** Hints the page already links to each field; the error id is added on top of them. */
  const describedBy = new Map(
    [arabicInput, romanInput].map((f) => [f, f.getAttribute("aria-describedby") ?? ""]),
  );

  /** "two thousand twenty-six" under the result, the reading a Roman numeral hides. */
  function showWords(result: RomanResult) {
    if (!wordsEl) return;
    const words =
      result.ok && result.arabic !== null
        ? numberToWords(String(result.arabic), { lang }).words
        : "";
    const value = wordsEl.querySelector<HTMLElement>("[data-words-value]");
    if (value) value.textContent = words;
    wordsEl.hidden = !words;
  }

  /** The underscore spelling of a barred numeral, for places that cannot show the bar. */
  function showTyped(result: RomanResult) {
    if (!typedEl) return;
    const typed = result.ok ? romanToTyped(result.roman) : "";
    const value = typedEl.querySelector<HTMLElement>("[data-typed-value]");
    if (value) value.textContent = typed;
    typedEl.hidden = !typed || typed === result.roman;
  }

  function showResult(
    result: RomanResult,
    field: HTMLInputElement,
    otherField: HTMLInputElement,
    otherValue: string,
  ) {
    otherField.value = otherValue;

    const message = messageFor(result, errorEl);
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.toggle("hidden", !message);
    }
    for (const f of [arabicInput, romanInput]) {
      const base = describedBy.get(f) ?? "";
      const ids = f === field && message ? `${base} ${errorEl?.id ?? ""}`.trim() : base;
      if (f === field && message) f.setAttribute("aria-invalid", "true");
      else f.removeAttribute("aria-invalid");
      if (ids) f.setAttribute("aria-describedby", ids);
      else f.removeAttribute("aria-describedby");
    }

    if (breakdownWrap && breakdownEl) {
      if (result.ok && result.breakdown.length > 0) {
        breakdownEl.innerHTML = result.breakdown
          .map(
            (part) =>
              `<span class="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1"><span class="font-mono font-semibold">${part.roman}</span><span class="text-zinc-400">=</span><span>${formatInt(part.arabic)}</span></span>`,
          )
          .join('<span class="text-zinc-400 px-0.5">+</span>');
        breakdownWrap.classList.remove("hidden");
      } else {
        breakdownWrap.classList.add("hidden");
      }
    }
    showWords(result);
    showTyped(result);
  }

  arabicInput.addEventListener("input", () => {
    const result = arabicToRoman(arabicInput.value, OPTIONS);
    showResult(result, arabicInput, romanInput, result.ok ? result.roman : "");
  });

  romanInput.addEventListener("input", () => {
    const result = romanToArabic(romanInput.value, OPTIONS);
    showResult(
      result,
      romanInput,
      arabicInput,
      result.ok && result.arabic !== null ? String(result.arabic) : "",
    );
  });

  bindCopy(container.querySelector<HTMLButtonElement>("[data-copy-roman]"), () => romanInput.value);

  mountDate(container);
  mountList(container, errorEl);

  // Show a worked example on load if the page pre-fills a value.
  if (arabicInput.value.trim()) {
    arabicInput.dispatchEvent(new Event("input"));
  } else if (romanInput.value.trim()) {
    romanInput.dispatchEvent(new Event("input"));
  }
}

/** Date row: a digit date into Roman numerals, or a Roman date back into digits. */
function mountDate(container: HTMLElement): void {
  const box = container.querySelector<HTMLElement>("[data-date-tool]");
  const input = box?.querySelector<HTMLInputElement>("[data-date-input]");
  const sep = box?.querySelector<HTMLSelectElement>("[data-date-sep]");
  const output = box?.querySelector<HTMLOutputElement>("[data-date-output]");
  const error = box?.querySelector<HTMLElement>("[data-date-error]");
  if (!box || !input || !output) return;

  const order: DateOrder = box.dataset.order === "mdy" ? "mdy" : "dmy";

  function update() {
    if (!input || !output) return;
    const separator = (sep?.value ?? ".").replace("space", " ");
    const result = convertRomanDate(input.value, order, separator);
    output.value = result.ok ? result.output : "";
    output.textContent = output.value;
    const message = result.code ? (error?.dataset[msgKey(result.code)] ?? "") : "";
    if (error) {
      error.textContent = message;
      error.hidden = !message;
    }
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  }

  input.addEventListener("input", update);
  sep?.addEventListener("change", update);
  bindCopy(box.querySelector<HTMLButtonElement>("[data-copy-date]"), () => output.value);
  update();
}

/** Several values at once: one row per item, numbers and numerals mixed. */
function mountList(container: HTMLElement, errorEl: HTMLElement | null): void {
  const box = container.querySelector<HTMLElement>("[data-list-tool]");
  const input = box?.querySelector<HTMLTextAreaElement>("[data-list-input]");
  const table = box?.querySelector<HTMLTableElement>("[data-list-table]");
  const body = box?.querySelector<HTMLTableSectionElement>("[data-list-rows]");
  const note = box?.querySelector<HTMLElement>("[data-list-note]");
  const copyBtn = box?.querySelector<HTMLButtonElement>("[data-copy-list]");
  if (!box || !input || !table || !body) return;

  let copyText = "";

  function update() {
    if (!input || !table || !body) return;
    const { rows, truncated } = convertRomanList(input.value, { ...OPTIONS, limit: 500 });
    const lines: string[] = [];
    body.replaceChildren(
      ...rows.map((row) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        const from = document.createElement("td");
        from.className = "py-1.5 pr-4 font-mono text-zinc-500 [overflow-wrap:anywhere]";
        from.textContent = row.input;
        const to = document.createElement("td");
        to.className = "py-1.5 pr-4 [overflow-wrap:anywhere]";
        const { result } = row;
        if (result.ok && result.arabic !== null) {
          const out = row.direction === "toRoman" ? result.roman : formatInt(result.arabic);
          to.textContent = out;
          if (row.direction === "toRoman") to.classList.add("font-mono", "font-semibold");
          lines.push(`${row.direction === "toRoman" ? result.arabic : result.roman} = ${out}`);
        } else {
          to.textContent = messageFor(result, errorEl);
          to.classList.add("text-red-600", "dark:text-red-400");
          tr.dataset.invalid = "";
        }
        tr.append(from, to);
        return tr;
      }),
    );
    table.hidden = rows.length === 0;
    if (note) note.hidden = !truncated;
    if (copyBtn) copyBtn.hidden = lines.length === 0;
    copyText = lines.join("\n");
  }

  input.addEventListener("input", update);
  bindCopy(copyBtn ?? null, () => copyText);
  update();
}
