import {
  type TimestampResult,
  fromDateString,
  fromTimestamp,
} from "@belun/tool-engines/dev/timestamp-converter";
import { pageLocale } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const currentTs = container.querySelector<HTMLElement>("[data-current-ts]");
  const tsInput = container.querySelector<HTMLInputElement>("[data-ts-input]");
  const tsResult = container.querySelector<HTMLElement>("[data-ts-result]");
  const tsIso = container.querySelector<HTMLElement>("[data-ts-iso]");
  const tsUtc = container.querySelector<HTMLElement>("[data-ts-utc]");
  const tsLocal = container.querySelector<HTMLElement>("[data-ts-local]");
  const tsRelative = container.querySelector<HTMLElement>("[data-ts-relative]");
  const tsMs = container.querySelector<HTMLElement>("[data-ts-ms]");
  const tsError = container.querySelector<HTMLElement>("[data-ts-error]");

  const dateInput = container.querySelector<HTMLInputElement>("[data-date-input]");
  const dateResult = container.querySelector<HTMLElement>("[data-date-result]");
  const dateSec = container.querySelector<HTMLElement>("[data-date-sec]");
  const dateMs = container.querySelector<HTMLElement>("[data-date-ms]");
  const dateIso = container.querySelector<HTMLElement>("[data-date-iso]");
  const dateRelative = container.querySelector<HTMLElement>("[data-date-relative]");
  const dateError = container.querySelector<HTMLElement>("[data-date-error]");

  const locale = pageLocale();
  const rtf =
    typeof Intl.RelativeTimeFormat === "function"
      ? new Intl.RelativeTimeFormat(locale, { numeric: "always" })
      : null;

  function relative(result: TimestampResult): string {
    return rtf ? rtf.format(result.relativeValue, result.relativeUnit) : result.relative;
  }

  function localDate(ms: number): string {
    return new Date(ms).toLocaleString(locale);
  }

  function updateCurrent() {
    if (currentTs) currentTs.textContent = String(Math.floor(Date.now() / 1000));
  }

  function updateFromTs() {
    if (!tsInput) return;
    const result = fromTimestamp(tsInput.value);
    if (!tsInput.value.trim()) {
      if (tsResult) tsResult.classList.add("hidden");
      if (tsError) tsError.classList.add("hidden");
      return;
    }
    if (!result.valid) {
      if (tsResult) tsResult.classList.add("hidden");
      if (tsError) tsError.classList.remove("hidden");
      return;
    }
    if (tsError) tsError.classList.add("hidden");
    if (tsResult) tsResult.classList.remove("hidden");
    if (tsIso) tsIso.textContent = result.iso;
    if (tsUtc) tsUtc.textContent = result.utc;
    if (tsLocal) tsLocal.textContent = localDate(result.timestampMs);
    if (tsRelative) tsRelative.textContent = relative(result);
    if (tsMs) tsMs.textContent = String(result.timestampMs);
  }

  function updateFromDate() {
    if (!dateInput) return;
    const result = fromDateString(dateInput.value);
    if (!dateInput.value.trim()) {
      if (dateResult) dateResult.classList.add("hidden");
      if (dateError) dateError.classList.add("hidden");
      return;
    }
    if (!result.valid) {
      if (dateResult) dateResult.classList.add("hidden");
      if (dateError) dateError.classList.remove("hidden");
      return;
    }
    if (dateError) dateError.classList.add("hidden");
    if (dateResult) dateResult.classList.remove("hidden");
    if (dateSec) dateSec.textContent = String(result.timestampSec);
    if (dateMs) dateMs.textContent = String(result.timestampMs);
    if (dateIso) dateIso.textContent = result.iso;
    if (dateRelative) dateRelative.textContent = relative(result);
  }

  updateCurrent();
  setInterval(updateCurrent, 1000);

  tsInput?.addEventListener("input", updateFromTs);
  dateInput?.addEventListener("change", updateFromDate);
}
