import { manualSpeed, speedLevel } from "@belun/tool-engines/utility/typing-speed-test";
import { formatNumber, readNum, writeNum } from "../../lib/num";
import { fill, percentText } from "./result";

export interface CalcLabels {
  /** "{p}", "{level}" */
  verdict: string;
  levels: Record<string, string>;
  /** "{cpm}", "{wpm}", "{netCpm}", "{netWpm}", "{accuracy}" */
  clean: string;
  withErrors: string;
  empty: string;
  invalid: string;
}

/** WPM to characters per minute and back, and a speed counted by hand. */
export function mountCalc(root: HTMLElement): void {
  const labels: CalcLabels = JSON.parse(root.dataset.labels ?? "{}");
  const wpm = root.querySelector<HTMLInputElement>("[data-conv-wpm]");
  const cpm = root.querySelector<HTMLInputElement>("[data-conv-cpm]");
  const convOut = root.querySelector<HTMLElement>("[data-conv-out]");
  const chars = root.querySelector<HTMLInputElement>("[data-hand-chars]");
  const minutes = root.querySelector<HTMLInputElement>("[data-hand-min]");
  const seconds = root.querySelector<HTMLInputElement>("[data-hand-sec]");
  const errors = root.querySelector<HTMLInputElement>("[data-hand-errors]");
  const handOut = root.querySelector<HTMLElement>("[data-hand-out]");

  const describe = (value: number) => {
    if (!convOut) return;
    convOut.textContent =
      Number.isFinite(value) && value > 0
        ? fill(labels.verdict, { p: percentText(value), level: labels.levels[speedLevel(value)] })
        : "";
  };
  wpm?.addEventListener("input", () => {
    const v = readNum(wpm);
    writeNum(cpm, v >= 0 ? v * 5 : Number.NaN, 1);
    describe(v);
  });
  cpm?.addEventListener("input", () => {
    const v = readNum(cpm) / 5;
    writeNum(wpm, v >= 0 ? v : Number.NaN, 1);
    describe(v);
  });
  describe(readNum(wpm));

  const byHand = () => {
    if (!handOut) return;
    const value = (el: HTMLInputElement | null) => (el && el.value.trim() !== "" ? readNum(el) : 0);
    const time = value(minutes) * 60 + value(seconds);
    if (value(chars) === 0 || time === 0) {
      handOut.textContent = labels.empty;
      return;
    }
    const r = manualSpeed(value(chars), time, value(errors));
    if (!r) {
      handOut.textContent = labels.invalid;
      return;
    }
    const n = (x: number) => formatNumber(x, { maxDecimals: 1 });
    handOut.textContent = fill(value(errors) > 0 ? labels.withErrors : labels.clean, {
      cpm: n(r.cpm),
      wpm: n(r.wpm),
      netCpm: n(r.netCpm),
      netWpm: n(r.netWpm),
      accuracy: n(r.accuracy),
    });
  };
  for (const el of [chars, minutes, seconds, errors]) el?.addEventListener("input", byHand);
  byHand();
}
