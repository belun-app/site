import {
  type WheelEntry,
  fairnessReport,
  simulateKnockout,
  simulateSpins,
} from "@belun/tool-engines/utility/spin-the-wheel";
import { formatInt } from "../../lib/num";
import { type Strings, fill } from "./strings";

const MAX_ROWS = 60;
/** Knockout games cost about 3n² steps each; this keeps the run well under a second. */
const MAX_STEPS = 2e7;

interface Options {
  spins: number;
  knockout: boolean;
  entries: readonly WheelEntry[];
  units: readonly number[];
  strings: Strings;
  pct: (share: number) => string;
}

/** Spin the wheel many times without the animation and show promised against counted. */
export function runFairness(out: HTMLElement, o: Options): void {
  const n = o.units.length;
  const games = o.knockout
    ? Math.max(100, Math.min(o.spins, Math.floor(MAX_STEPS / (3 * n * n))))
    : o.spins;
  const counts = o.knockout ? simulateKnockout(o.units, games) : simulateSpins(o.units, games);
  const report = fairnessReport(o.units, counts).filter((r) => r.expected > 0);

  out.textContent = "";
  const head = document.createElement("p");
  head.className = "font-medium";
  head.textContent = fill(o.knockout ? o.strings.games : o.strings.spins, formatInt(games));
  const verdict = document.createElement("p");
  verdict.className = "text-zinc-600 dark:text-zinc-400";
  verdict.dataset.fairVerdict = "";
  verdict.textContent = o.strings.verdict
    .replace("{a}", formatInt(report.filter((r) => r.inRange).length))
    .replace("{b}", formatInt(report.length));

  const wrap = document.createElement("div");
  wrap.className = "max-h-80 overflow-auto";
  const table = document.createElement("table");
  table.className = "w-full text-xs";
  const s = o.strings;
  const trh = document.createElement("tr");
  trh.className = "text-left text-zinc-500";
  for (const [i, text] of [s.colOption, s.colExpected, s.colActual, s.colRange].entries()) {
    const th = document.createElement("th");
    th.scope = "col";
    th.className = `py-1 font-medium ${i === 0 ? "pr-2" : "px-1 text-right"}`;
    th.textContent = text;
    trh.append(th);
  }
  const thead = document.createElement("thead");
  thead.append(trh);
  const tbody = document.createElement("tbody");
  for (const r of report.slice(0, MAX_ROWS)) {
    const tr = document.createElement("tr");
    tr.className = "border-t border-zinc-100 dark:border-zinc-800";
    const cells = [
      o.entries[r.index].label,
      o.pct(r.expected),
      `${o.pct(r.actual)} (${formatInt(r.count)})`,
      `${o.pct(r.low)} – ${o.pct(r.high)} ${r.inRange ? "✓" : "✕"}`,
    ];
    for (const [i, text] of cells.entries()) {
      const td = document.createElement("td");
      td.className = `py-1 ${i === 0 ? "pr-2 break-words" : "px-1 text-right font-mono"}`;
      td.textContent = text;
      if (i === 3) td.title = r.inRange ? s.inside : s.outside;
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(thead, tbody);
  wrap.append(table);
  out.append(head, wrap);
  if (report.length > MAX_ROWS) {
    const more = document.createElement("p");
    more.className = "text-xs text-zinc-500";
    more.textContent = fill(s.more, formatInt(report.length - MAX_ROWS));
    out.append(more);
  }
  out.append(verdict);
}
