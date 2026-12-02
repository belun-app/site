import {
  type Base,
  type BaseSolution,
  type GroupSolution,
  convertBase,
  solveConversion,
} from "@belun/tool-engines/dev/number-base-converter";
import { copyWithFeedback } from "../../lib/copy";

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};
const sup = (n: number) => [...String(n)].map((c) => SUPERSCRIPT[c] ?? c).join("");

/**
 * Four linked fields plus a step-by-step solution. Every word comes from the
 * page (`data-msg-*`, `data-sol-*`), the engine only returns codes and numbers.
 */
export function mount(container: HTMLElement): void {
  const inputs: Record<Base, HTMLInputElement | null> = {
    2: container.querySelector("[data-binary]"),
    8: container.querySelector("[data-octal]"),
    10: container.querySelector("[data-decimal]"),
    16: container.querySelector("[data-hex]"),
  };
  const bases: Base[] = [2, 8, 10, 16];
  if (bases.some((b) => !inputs[b])) return;

  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const solutionWrap = container.querySelector<HTMLElement>("[data-solution-wrap]");
  const solutionEl = container.querySelector<HTMLElement>("[data-solution]");
  const solFrom = container.querySelector<HTMLSelectElement>("[data-sol-from]");
  const solTo = container.querySelector<HTMLSelectElement>("[data-sol-to]");
  const d = container.dataset;

  let current: bigint | null = null;
  // Until the user picks a target base, it follows the field: to decimal, or to binary from decimal.
  let toPicked = false;

  function showError(source: HTMLInputElement, base: Base, code: string | null) {
    for (const b of bases) inputs[b]?.removeAttribute("aria-invalid");
    if (code) source.setAttribute("aria-invalid", "true");
    if (!errorEl) return;
    const key = code
      ? `msg${code.replace(/(^|-)(\w)/g, (_, __, ch: string) => ch.toUpperCase())}`
      : "";
    const text = code ? (d[`${key}${base}`] ?? d[key] ?? code) : "";
    errorEl.textContent = text;
    errorEl.classList.toggle("hidden", !text);
  }

  function update(base: Base): void {
    const source = inputs[base] as HTMLInputElement;
    const result = convertBase(source.value, base);
    const out: Record<Base, string> = {
      2: result.binary,
      8: result.octal,
      10: result.decimal,
      16: result.hex,
    };
    for (const b of bases) {
      const el = inputs[b];
      if (el && el !== source) el.value = result.isValid ? out[b] : "";
    }
    showError(source, base, result.error);
    current = result.value;

    // The solution starts from the field just typed in.
    if (solFrom && solTo && result.isValid) {
      solFrom.value = String(base);
      if (!toPicked || solTo.value === solFrom.value) solTo.value = base === 10 ? "2" : "10";
    }
    renderSolution();
  }

  for (const b of bases) {
    const el = inputs[b] as HTMLInputElement;
    el.addEventListener("input", () => {
      if (b === 16) upperHex(el);
      update(b);
    });
  }

  /** Hex digits are shown upper-case without moving the caret; a 0x prefix stays as typed. */
  function upperHex(el: HTMLInputElement) {
    const value = el.value;
    const next = value.replace(
      /^(\s*0[xX])?(.*)$/s,
      (_, p: string | undefined, rest: string) =>
        `${p ? p.replace("X", "x") : ""}${rest.toUpperCase()}`,
    );
    if (next === value) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    el.value = next;
    if (start !== null && end !== null) el.setSelectionRange(start, end);
  }

  /* ---------------- step-by-step solution ---------------- */

  const node = (tag: string, cls = "", text = "") => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  /** "1101" with a subscript base: 1101₂ as <span>1101<sub>2</sub></span>. */
  const num = (digits: string, base: number) => {
    const span = node("span", "font-mono");
    span.append(digits, node("sub", "", String(base)));
    return span;
  };
  const line = (...parts: Array<Node | string>) => {
    const p = node("p", "font-mono break-all leading-relaxed");
    p.append(...parts);
    return p;
  };

  function groupBlock(g: GroupSolution, from: Base, to: Base): HTMLElement {
    const wrap = node("div", "space-y-2");
    const intro = (g.direction === "pack" ? d.solPack : d.solUnpack) ?? "";
    wrap.append(node("p", "", intro.replace("{n}", String(g.groupBits))));
    const grid = node("div", "flex flex-wrap gap-2");
    for (const grp of g.groups) {
      const cell = node(
        "div",
        "rounded-lg border border-zinc-200 dark:border-zinc-700 px-2 py-1 text-center font-mono",
      );
      cell.append(
        node("div", "", g.direction === "pack" ? grp.bits : grp.digit),
        node("div", "text-zinc-600 dark:text-zinc-400", "↓"),
        node("div", "font-semibold", g.direction === "pack" ? grp.digit : grp.bits),
      );
      grid.append(cell);
    }
    wrap.append(grid);
    const source =
      g.direction === "pack"
        ? g.binary
        : g.groups
            .map((x) => x.digit)
            .join("")
            .replace(/^0+(?=.)/, "");
    wrap.append(line(num(source, from), " = ", num(g.result, to)));
    return wrap;
  }

  function render(s: BaseSolution, from: Base, to: Base): HTMLElement[] {
    if (s.kind === "positional") {
      const digits = s.terms.map((t) => t.digit).join("");
      const out: HTMLElement[] = [];
      if (s.terms.some((t) => /[A-F]/.test(t.digit)) && d.solLetters) {
        out.push(node("p", "", d.solLetters));
      }
      const expanded = s.terms.map((t) => `${t.digitValue}·${from}${sup(t.power)}`).join(" + ");
      out.push(line(num(digits, from), ` = ${expanded}`));
      const products = s.terms.map((t) => t.product.toString()).join(" + ");
      const tail = line(`= ${products} = `, num(s.result.toString(), 10));
      out.push(tail);
      return out;
    }
    if (s.kind === "division") {
      const table = node("table", "text-sm font-mono border-collapse");
      const head = node("tr", "text-left text-zinc-600 dark:text-zinc-400");
      for (const h of [d.solDividend ?? "Number", `÷ ${to}`, d.solRemainder ?? "Remainder"]) {
        head.append(node("th", "py-1 pr-6 font-medium font-sans", h));
      }
      const thead = node("thead");
      thead.append(head);
      const tbody = node("tbody");
      for (const r of s.rows) {
        const tr = node("tr", "border-t border-zinc-200 dark:border-zinc-800");
        const rem = r.digit === String(r.remainder) ? r.digit : `${r.remainder} = ${r.digit}`;
        tr.append(
          node("td", "py-1 pr-6", r.dividend.toString()),
          node("td", "py-1 pr-6", r.quotient.toString()),
          node("td", "py-1 pr-6 font-semibold", rem),
        );
        tbody.append(tr);
      }
      table.append(thead, tbody);
      const scroller = node("div", "overflow-x-auto");
      scroller.append(table);
      return [
        scroller,
        line(`${d.solReadUp ?? "Read the remainders bottom-up:"} `, num(s.result, to)),
      ];
    }
    if (s.kind === "group") return [groupBlock(s, from, to)];
    const step1 = node("div", "space-y-2");
    step1.append(node("p", "font-medium", d.solStep1 ?? "Step 1."), groupBlock(s.first, from, 2));
    const step2 = node("div", "space-y-2");
    step2.append(node("p", "font-medium", d.solStep2 ?? "Step 2."), groupBlock(s.second, 2, to));
    return [step1, step2];
  }

  function renderSolution() {
    if (!solutionWrap || !solutionEl || !solFrom || !solTo) return;
    solutionWrap.classList.toggle("hidden", current === null);
    if (current === null) {
      solutionEl.replaceChildren();
      return;
    }
    const from = Number(solFrom.value) as Base;
    const to = Number(solTo.value) as Base;
    const s = solveConversion(current, from, to);
    if (!s) {
      solutionEl.replaceChildren(
        node(
          "p",
          "text-zinc-600 dark:text-zinc-400",
          (from === to ? d.solSame : d.solTooLong) ?? "",
        ),
      );
      return;
    }
    solutionEl.replaceChildren(...render(s, from, to));
  }

  solFrom?.addEventListener("change", renderSolution);
  solTo?.addEventListener("change", () => {
    toPicked = true;
    renderSolution();
  });

  /* ---------------- copy ---------------- */

  const copyButtons: Array<[string, Base]> = [
    ["[data-copy-binary]", 2],
    ["[data-copy-octal]", 8],
    ["[data-copy-decimal]", 10],
    ["[data-copy-hex]", 16],
  ];
  for (const [selector, base] of copyButtons) {
    const btn = container.querySelector<HTMLButtonElement>(selector);
    const input = inputs[base];
    btn?.addEventListener("click", () => {
      if (input?.value) void copyWithFeedback(btn, input.value);
    });
  }
}
