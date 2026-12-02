import {
  calcPercentChange,
  calcPercentDifference,
  calcPercentOf,
  calcWhatPercent,
  roundTo,
} from "@belun/tool-engines/math/percentage-calculator";
import { bindArrowStep, formatNumber, formatPercent, parseNum } from "../../lib/num";

function fmt(value: number | null): string {
  if (value === null) return "—";
  return formatNumber(roundTo(value, 6), { maxDecimals: 6 });
}

function pct(value: number | null): string {
  if (value === null) return "—";
  return formatPercent(roundTo(value, 6), { maxDecimals: 6 });
}

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`) ?? null;

  // Section 1: X% of Y
  const inp1Pct = get<HTMLInputElement>("data-s1-pct");
  const inp1Val = get<HTMLInputElement>("data-s1-val");
  const out1 = get<HTMLElement>("data-s1-result");

  // Section 2: X is what % of Y
  const inp2Part = get<HTMLInputElement>("data-s2-part");
  const inp2Whole = get<HTMLInputElement>("data-s2-whole");
  const out2 = get<HTMLElement>("data-s2-result");

  // Section 3: % change from X to Y
  const inp3From = get<HTMLInputElement>("data-s3-from");
  const inp3To = get<HTMLInputElement>("data-s3-to");
  const out3 = get<HTMLElement>("data-s3-result");

  // Section 4: % difference between X and Y
  const inp4A = get<HTMLInputElement>("data-s4-a");
  const inp4B = get<HTMLInputElement>("data-s4-b");
  const out4 = get<HTMLElement>("data-s4-result");

  function calc1() {
    if (!inp1Pct || !inp1Val || !out1) return;
    const percent = parseNum(inp1Pct.value);
    const val = parseNum(inp1Val.value);
    const result = calcPercentOf(percent, val);
    out1.textContent = fmt(result);
  }

  function calc2() {
    if (!inp2Part || !inp2Whole || !out2) return;
    const part = parseNum(inp2Part.value);
    const whole = parseNum(inp2Whole.value);
    const result = calcWhatPercent(part, whole);
    out2.textContent = pct(result);
  }

  function calc3() {
    if (!inp3From || !inp3To || !out3) return;
    const from = parseNum(inp3From.value);
    const to = parseNum(inp3To.value);
    const result = calcPercentChange(from, to);
    if (result === null) {
      out3.textContent = "—";
      return;
    }
    const sign = result >= 0 ? "+" : "";
    out3.textContent = `${sign}${pct(result)}`;
  }

  function calc4() {
    if (!inp4A || !inp4B || !out4) return;
    const a = parseNum(inp4A.value);
    const b = parseNum(inp4B.value);
    const result = calcPercentDifference(a, b);
    out4.textContent = pct(result);
  }

  inp1Pct?.addEventListener("input", calc1);
  inp1Val?.addEventListener("input", calc1);
  inp2Part?.addEventListener("input", calc2);
  inp2Whole?.addEventListener("input", calc2);
  inp3From?.addEventListener("input", calc3);
  inp3To?.addEventListener("input", calc3);
  inp4A?.addEventListener("input", calc4);
  inp4B?.addEventListener("input", calc4);

  // Every field accepts negatives (inputmode="text" so a minus can be typed): no bounds.
  for (const el of [inp1Pct, inp1Val, inp2Part, inp2Whole, inp3From, inp3To, inp4A, inp4B]) {
    bindArrowStep(el);
  }
}
