import { testRegex } from "@belun/tool-engines/dev/regex-tester";
import type { RegexMatch } from "@belun/tool-engines/dev/regex-tester";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const patternInput = container.querySelector<HTMLInputElement>("[data-pattern]");
  const flagsInput = container.querySelector<HTMLInputElement>("[data-flags]");
  const testTextarea = container.querySelector<HTMLTextAreaElement>("[data-testtext]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const matchCountEl = container.querySelector<HTMLElement>("[data-match-count]");
  const highlightEl = container.querySelector<HTMLElement>("[data-highlight]");
  const matchListEl = container.querySelector<HTMLElement>("[data-match-list]");
  const matchesEl = container.querySelector<HTMLElement>("[data-matches]");

  if (!patternInput || !flagsInput || !testTextarea) return;

  function buildHighlight(el: HTMLElement, text: string, matches: RegexMatch[]) {
    el.textContent = "";
    if (!text) return;
    if (matches.length === 0) {
      el.textContent = text;
      return;
    }

    const frag = document.createDocumentFragment();
    let pos = 0;

    for (const m of matches) {
      if (m.index > pos) {
        frag.appendChild(document.createTextNode(text.slice(pos, m.index)));
      }
      const mark = document.createElement("mark");
      mark.className =
        "bg-yellow-200 dark:bg-yellow-900 text-yellow-900 dark:text-yellow-100 rounded-sm";
      mark.textContent = m.value;
      frag.appendChild(mark);
      pos = m.index + m.length;
    }

    if (pos < text.length) {
      frag.appendChild(document.createTextNode(text.slice(pos)));
    }

    el.appendChild(frag);
  }

  function buildMatchList(el: HTMLElement, matches: RegexMatch[]) {
    el.textContent = "";
    const visible = matches.slice(0, 100);
    for (let i = 0; i < visible.length; i++) {
      const m = visible[i];
      const row = document.createElement("div");
      row.className =
        "flex flex-wrap gap-x-3 gap-y-0.5 py-1.5 border-b border-zinc-100 dark:border-zinc-700/50 last:border-0";

      const num = document.createElement("span");
      num.className = "text-zinc-400 dark:text-zinc-500 tabular-nums w-6 shrink-0";
      num.textContent = `${i + 1}.`;

      const pos = document.createElement("span");
      pos.className = "text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0";
      pos.textContent = `@${m.index}`;

      const val = document.createElement("span");
      val.className = "font-medium text-zinc-900 dark:text-zinc-100 break-all";
      val.textContent = m.value || "(empty match)";

      row.appendChild(num);
      row.appendChild(pos);
      row.appendChild(val);

      const groupKeys = Object.keys(m.groups);
      if (groupKeys.length > 0) {
        const grp = document.createElement("span");
        grp.className = "text-zinc-400 dark:text-zinc-500 break-all";
        grp.textContent = `[${groupKeys.map((k) => `${k}: ${String(m.groups[k] ?? "undefined")}`).join(", ")}]`;
        row.appendChild(grp);
      }

      el.appendChild(row);
    }

    if (matches.length > 100) {
      const more = document.createElement("div");
      more.className = "text-zinc-400 dark:text-zinc-500 py-1";
      more.textContent = `… and ${matches.length - 100} more matches`;
      el.appendChild(more);
    }
  }

  function update() {
    const pattern = patternInput?.value ?? "";
    const flags = flagsInput?.value ?? "";
    const text = testTextarea?.value ?? "";

    const result = testRegex(pattern, flags, text);

    if (errorEl) {
      if (!result.valid) {
        errorEl.textContent = result.error;
        errorEl.classList.remove("hidden");
      } else {
        errorEl.textContent = "";
        errorEl.classList.add("hidden");
      }
    }

    if (!result.valid || !pattern) {
      if (matchCountEl) matchCountEl.textContent = "0";
      if (highlightEl) highlightEl.textContent = text;
      if (matchListEl) matchListEl.classList.add("hidden");
      return;
    }

    if (matchCountEl) matchCountEl.textContent = formatInt(result.matchCount);

    if (highlightEl) buildHighlight(highlightEl, text, result.matches);

    if (matchesEl && matchListEl) {
      if (result.matches.length === 0) {
        matchListEl.classList.add("hidden");
      } else {
        matchListEl.classList.remove("hidden");
        buildMatchList(matchesEl, result.matches);
      }
    }
  }

  patternInput.addEventListener("input", update);
  flagsInput.addEventListener("input", update);
  testTextarea.addEventListener("input", update);
  update();
}
