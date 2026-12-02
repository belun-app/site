import type { Ga4MediumVerdict, UtmIssue } from "@belun/tool-engines/seo/utm-campaign-url-builder";

export type Labels = Record<string, string>;

/** Fills {name} slots; "[…]" parts stay only when `to` is given. */
export function fill(template: string, slots: Record<string, string | undefined>): string {
  return template
    .replace(/\[([^\]]*)\]/g, (_, part: string) => (slots.to ? part : ""))
    .replace(/\{(\w+)\}/g, (all, key: string) => slots[key] ?? all);
}

const short = (s: string | undefined) => {
  if (s === undefined) return undefined;
  const chars = [...s];
  return chars.length > 60 ? `${chars.slice(0, 59).join("")}…` : s;
};

export function channelText(labels: Labels, v: Ga4MediumVerdict): string {
  if (v.kind === "channel") return v.channel;
  return (
    { paid: labels.paidShort, unassigned: labels.unassignedShort, empty: labels.emptyShort }[
      v.kind
    ] ?? ""
  );
}

export function issueText(labels: Labels, issue: UtmIssue): string {
  // "unassigned" is also the live hint under the medium field, with its own wording.
  const template = labels[issue.code === "unassigned" ? "unassigned-issue" : issue.code] ?? "";
  let to = issue.to;
  if (issue.code === "campaign-channel")
    to =
      { paid: labels.paidShort, unassigned: labels.unassignedShort, empty: labels.emptyShort }[
        issue.to ?? ""
      ] ?? issue.to;
  return fill(template, { param: issue.param, value: short(issue.value), to: short(to) });
}

const LEVEL: Record<UtmIssue["level"], [string, string]> = {
  error: ["✕", "text-red-700 dark:text-red-400"],
  warning: ["!", "text-amber-700 dark:text-amber-400"],
  note: ["i", "text-zinc-600 dark:text-zinc-400"],
};

/** One issue as a list item, with a "Fix" button when the issue can be fixed in place. */
export function issueItem(
  labels: Labels,
  issue: UtmIssue,
  onFix?: (fix: Record<string, string>) => void,
): HTMLLIElement {
  const li = document.createElement("li");
  li.dataset.code = issue.code;
  li.className = "flex items-center justify-between gap-3 text-sm";
  const [sign, color] = LEVEL[issue.level];
  const text = document.createElement("span");
  text.className = `min-w-0 break-words ${color}`;
  const mark = document.createElement("span");
  mark.setAttribute("aria-hidden", "true");
  mark.className = "inline-block w-4 font-bold";
  mark.textContent = sign;
  text.append(mark, issueText(labels, issue));
  li.append(text);
  const fix = issue.fix;
  if (fix && onFix) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "flex-none min-h-11 max-w-48 truncate px-3 py-2 text-sm font-medium rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";
    const values = Object.values(fix);
    btn.textContent =
      values.length === 1 ? fill(labels.fixTo ?? "", { to: short(values[0]) }) : labels.fix;
    btn.addEventListener("click", () => onFix(fix));
    li.append(btn);
  }
  return li;
}
