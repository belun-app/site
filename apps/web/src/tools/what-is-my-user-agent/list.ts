import {
  type DeviceKind,
  type UaListResult,
  type UserAgentResult,
  parseUserAgentList,
  userAgentListCsv,
} from "@belun/tool-engines/utility/what-is-my-user-agent";
import { formatInt } from "../../lib/num";
import { plural } from "../../lib/plural";
import { fill } from "../../lib/pomodoro-format";
import type { UaScriptStrings } from "../../lib/ua-strings";
import { cell, row } from "./rows";

/** Rows drawn on the page; the CSV holds all of them. */
const TABLE_ROWS = 100;

const text = (...parts: string[]) => parts.filter(Boolean).join(" ") || "—";

/** The "decode a list" panel. */
export function mountList(container: HTMLElement, s: UaScriptStrings): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-list-input]");
  const status = container.querySelector<HTMLElement>("[data-list-status]");
  const table = container.querySelector<HTMLElement>("[data-list-table]");
  const body = container.querySelector<HTMLElement>("[data-list-body]");
  const csvWrap = container.querySelector<HTMLElement>("[data-list-csv-wrap]");
  if (!input || !status || !table || !body || !csvWrap) return;
  const nodes = { input, status, table, body, csvWrap };
  let result: UaListResult | null = null;

  const device = (r: UserAgentResult) => s.device[r.deviceKind];

  function shares(r: UaListResult): string {
    const totals = new Map<DeviceKind, number>();
    for (const x of r.rows) {
      const kind = x.parsed.deviceKind;
      totals.set(kind, (totals.get(kind) ?? 0) + x.count);
    }
    return [...totals]
      .filter(([kind]) => kind)
      .sort((a, b) => b[1] - a[1])
      .map(([kind, n]) => `${s.device[kind]} ${formatInt(n)}`)
      .join(", ");
  }

  function run(): void {
    const r = parseUserAgentList(nodes.input.value);
    result = r;
    const lines = r.total
      ? [
          fill(s.listSummary, {
            lines: fill(plural(r.total, s.listLines), { n: formatInt(r.total) }),
            distinct: fill(plural(r.rows.length, s.listDistinct), { n: formatInt(r.rows.length) }),
          }),
          fill(s.listShares, { list: shares(r) || "—" }),
        ]
      : [s.listNothing];
    if (r.total && r.empty) lines.push(fill(s.listEmptyLines, { n: formatInt(r.empty) }));
    if (r.skipped) lines.push(fill(s.listSkipped, { n: formatInt(r.skipped) }));
    if (r.rows.length > TABLE_ROWS) lines.push(fill(s.listMore, { n: TABLE_ROWS }));
    nodes.status.replaceChildren(
      ...lines.map((line) => {
        const p = document.createElement("p");
        p.textContent = line;
        return p;
      }),
    );
    nodes.body.replaceChildren(
      ...r.rows.slice(0, TABLE_ROWS).map((x) => {
        const tr = row(
          cell(formatInt(x.count)),
          cell(text(x.parsed.browserName, x.parsed.browserVersion)),
          cell(text(x.parsed.osName, x.parsed.osVersion)),
          cell(device(x.parsed) || "—"),
        );
        tr.title = x.ua;
        return tr;
      }),
    );
    nodes.table.hidden = !r.total;
    nodes.csvWrap.hidden = !r.total;
  }

  container.querySelector("[data-list-run]")?.addEventListener("click", run);
  container.querySelector("[data-list-csv]")?.addEventListener("click", () => {
    if (!result) return;
    const csv = userAgentListCsv(result, s.csvHeaders.split("|"), device);
    const url = URL.createObjectURL(
      new Blob([String.fromCharCode(0xfeff), csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${s.csvName}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
