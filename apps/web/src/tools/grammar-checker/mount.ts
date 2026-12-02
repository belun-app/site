import { API_BASE } from "../../lib/api-base";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";
import { plural } from "../../lib/plural";

interface GrammarIssue {
  message: string;
  offset: number;
  length: number;
  suggestion: string;
  category: "grammar" | "style" | "punctuation";
}

interface GrammarResult {
  issues: GrammarIssue[];
  issueCount: number;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getLineCol(text: string, offset: number): { line: number; col: number } {
  const before = text.substring(0, offset);
  const lines = before.split("\n");
  return { line: lines.length, col: lines[lines.length - 1].length + 1 };
}

function categoryClass(cat: string): string {
  if (cat === "grammar") return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
  if (cat === "style") return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";
  if (cat === "punctuation")
    return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400";
  return "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
}

function applyFixes(text: string, issues: GrammarIssue[]): string {
  const sorted = [...issues].filter((i) => i.suggestion !== "").sort((a, b) => b.offset - a.offset);
  let result = text;
  for (const issue of sorted) {
    result =
      result.slice(0, issue.offset) + issue.suggestion + result.slice(issue.offset + issue.length);
  }
  return result;
}

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  const summary = container.querySelector<HTMLElement>("[data-summary]");
  const issuesList = container.querySelector<HTMLElement>("[data-issues]");
  const checkBtn = container.querySelector<HTMLButtonElement>("[data-check-btn]");
  const fixedSection = container.querySelector<HTMLElement>("[data-fixed-section]");
  const fixedPre = container.querySelector<HTMLElement>("[data-fixed-text]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy-btn]");

  if (!textarea || !summary || !issuesList || !checkBtn) return;

  let controller: AbortController | null = null;

  // User-facing texts come from the page (data-msg-*), English defaults.
  const d = container.dataset;
  const msg = {
    check: d.msgCheck ?? "Check my text",
    checking: d.msgChecking ?? "Checking…",
    error: d.msgError ?? "Could not reach grammar checker. Try again.",
    none: d.msgNone ?? "No issues found.",
    found: d.msgFound ?? "{n} {issues} found",
    issueForms: d.issueForms ?? "issue|issues",
  };
  const categoryLabels: Record<string, string> = {
    grammar: d.catGrammar ?? "Grammar",
    style: d.catStyle ?? "Style",
    punctuation: d.catPunctuation ?? "Punctuation",
  };
  const categoryLabel = (cat: string) => categoryLabels[cat] ?? cat;

  function setSummary(text: string, cls: string) {
    summary.textContent = text;
    summary.className = cls;
  }

  function setChecking(loading: boolean) {
    checkBtn.disabled = loading;
    checkBtn.textContent = loading ? msg.checking : msg.check;
  }

  async function check() {
    const text = textarea.value;

    if (!text.trim()) {
      setSummary("", "text-sm text-zinc-500 min-h-[1.25rem]");
      issuesList.innerHTML = "";
      issuesList.classList.add("hidden");
      fixedSection?.classList.add("hidden");
      return;
    }

    setChecking(true);
    setSummary("", "text-sm text-zinc-500 min-h-[1.25rem]");

    if (controller) controller.abort();
    controller = new AbortController();

    let result: GrammarResult;
    try {
      const res = await fetch(`${API_BASE}/api/grammar-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("api error");
      result = await res.json();
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setChecking(false);
      setSummary(msg.error, "text-sm text-red-500 min-h-[1.25rem]");
      return;
    }

    setChecking(false);

    if (result.issueCount === 0) {
      setSummary(msg.none, "text-sm text-green-600 dark:text-green-400 min-h-[1.25rem]");
      issuesList.innerHTML = "";
      issuesList.classList.add("hidden");
      fixedSection?.classList.add("hidden");
      return;
    }

    setSummary(
      msg.found
        .replace("{n}", formatInt(result.issueCount))
        .replace("{issues}", plural(result.issueCount, msg.issueForms)),
      "text-sm text-zinc-600 dark:text-zinc-400 min-h-[1.25rem]",
    );
    issuesList.classList.remove("hidden");
    issuesList.innerHTML = result.issues
      .map((issue) => {
        const { line, col } = getLineCol(text, issue.offset);
        const catClass = categoryClass(issue.category);
        const catLabel = categoryLabel(issue.category);
        const suggestionHtml = issue.suggestion
          ? ` → <code class="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">${esc(issue.suggestion)}</code>`
          : "";
        return `<li class="flex items-start gap-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-3">
          <span class="shrink-0 mt-0.5 text-xs font-medium px-2 py-0.5 rounded-full ${catClass}">${catLabel}</span>
          <span class="flex-1">${esc(issue.message)}${suggestionHtml}</span>
          <span class="shrink-0 text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">L${line}:${col}</span>
        </li>`;
      })
      .join("");

    if (fixedSection && fixedPre) {
      fixedPre.textContent = applyFixes(text, result.issues);
      fixedSection.classList.remove("hidden");
    }
  }

  checkBtn.addEventListener("click", check);

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) check();
  });

  if (copyBtn && fixedPre) {
    bindCopy(copyBtn, () => fixedPre.textContent ?? "");
  }
}
