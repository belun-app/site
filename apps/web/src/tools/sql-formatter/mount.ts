import {
  type KeywordCase,
  type SqlDialect,
  formatSql,
  minifySql,
} from "@belun/tool-engines/dev/sql-formatter";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const INDENTS: Record<string, string> = {
  "2": "  ",
  "4": "    ",
  tab: "\t",
};

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const dialectSel = container.querySelector<HTMLSelectElement>("[data-dialect]");
  const caseSel = container.querySelector<HTMLSelectElement>("[data-case]");
  const indentSel = container.querySelector<HTMLSelectElement>("[data-indent]");
  const btnFormat = container.querySelector<HTMLButtonElement>("[data-btn-format]");
  const btnMinify = container.querySelector<HTMLButtonElement>("[data-btn-minify]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const statLines = container.querySelector<HTMLElement>("[data-lines]");
  const statChars = container.querySelector<HTMLElement>("[data-chars]");
  const statKeywords = container.querySelector<HTMLElement>("[data-keywords]");

  if (!input || !output || !status) return;

  const t = {
    formatted: output.dataset.formattedText ?? "Formatted",
    minified: output.dataset.minifiedText ?? "Minified",
    ready: output.dataset.readyText ?? "Ready",
    unbalanced: output.dataset.unbalancedText ?? "Check parentheses / quotes",
    copy: output.dataset.copyText ?? "Copy",
    copied: output.dataset.copiedText,
  };

  function options() {
    return {
      dialect: (dialectSel?.value ?? "standard") as SqlDialect,
      keywordCase: (caseSel?.value ?? "upper") as KeywordCase,
      indent: INDENTS[indentSel?.value ?? "2"] ?? "  ",
    };
  }

  function setStatus(kind: "ok" | "warn", message: string) {
    if (!status) return;
    status.textContent = message;
    status.className =
      kind === "ok"
        ? "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50"
        : "text-xs px-3 py-2 rounded-lg text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50";
  }

  function setStats(lines: number, chars: number, keywords: number) {
    if (statLines) statLines.textContent = formatInt(lines);
    if (statChars) statChars.textContent = formatInt(chars);
    if (statKeywords) statKeywords.textContent = formatInt(keywords);
  }

  function run(mode: "format" | "minify") {
    if (!input || !output) return;
    if (!input.value.trim()) {
      output.textContent = "";
      status.textContent = "";
      status.className = "";
      setStats(0, 0, 0);
      return;
    }
    const opts = options();
    const result = mode === "format" ? formatSql(input.value, opts) : minifySql(input.value, opts);
    output.textContent = result.output;
    setStats(result.lines, result.characters, result.keywords);
    if (!result.valid) {
      setStatus("warn", `⚠ ${result.error ?? t.unbalanced}`);
    } else {
      setStatus("ok", `✓ ${mode === "format" ? t.formatted : t.minified}`);
    }
  }

  btnFormat?.addEventListener("click", () => run("format"));
  btnMinify?.addEventListener("click", () => run("minify"));

  // Re-run the current view when an option changes and there is already output.
  for (const sel of [dialectSel, caseSel, indentSel]) {
    sel?.addEventListener("change", () => {
      if (output.textContent?.trim()) run("format");
    });
  }

  btnClear?.addEventListener("click", () => {
    input.value = "";
    output.textContent = "";
    status.textContent = "";
    status.className = "";
    setStats(0, 0, 0);
    input.focus();
  });

  btnCopy?.addEventListener("click", async () => {
    const text = output.textContent;
    if (!text) return;
    await copyWithFeedback(btnCopy, text, { copiedLabel: t.copied });
  });

  input.addEventListener("input", () => {
    if (!input.value.trim()) {
      status.textContent = "";
      status.className = "";
      return;
    }
    const result = formatSql(input.value, options());
    if (!result.valid) setStatus("warn", `⚠ ${result.error ?? t.unbalanced}`);
    else setStatus("ok", `✓ ${t.ready}`);
  });
}
