import {
  type JsonError,
  type JsonNode,
  type TextPage,
  childPath,
  decodeJsonString,
  errorExcerpt,
  fillErrorTemplate,
  formatJSONWith,
  jsonStats,
  parseJSON,
  repairJSON,
  textPage,
} from "@belun/tool-engines/dev/json-formatter";
import { formatBytes } from "../../lib/bytes";
import { bindCopy } from "../../lib/copy";
import { formatInt, pageLang } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { ERROR_TEMPLATES, FIX_LABELS, type Lang, UI } from "./strings";

/** Children rendered per batch in the tree view; the rest behind a "Show more" button. */
const TREE_CHUNK = 200;
/** Above this many characters, live re-formatting waits for a pause in typing. */
const DEBOUNCE_FROM = 200_000;
/**
 * A browser needs seconds to lay out megabytes of text in one field. Longer input stays in
 * memory, the field shows a part of it, and edits wait for the Format button.
 */
const LARGE_INPUT = 500_000;
const INPUT_PAGE = 100_000;
/** Longer output is shown in parts as well; Copy, Download and the tree use all of it. */
const OUTPUT_PAGE = 200_000;

const SAMPLE =
  '{"id":7,"name":"Ann Lee","email":"ann@example.com","active":true,"roles":["admin","dev"],"address":{"city":"Berlin","zip":"10115"},"score":98.5,"manager":null}';

const OK_CLASS =
  "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50";
const ERR_CLASS =
  "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50";

const NOTE_CLASS =
  "text-xs px-3 py-2 rounded-lg text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800";

const VALUE_CLASS: Record<string, string> = {
  string: "text-emerald-700 dark:text-emerald-400",
  number: "text-blue-700 dark:text-blue-400",
  boolean: "text-purple-700 dark:text-purple-400",
  null: "text-zinc-500",
};

export function mount(container: HTMLElement): void {
  const q = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const input = q<HTMLTextAreaElement>("[data-input]");
  const output = q<HTMLPreElement>("[data-output]");
  const tree = q<HTMLElement>("[data-tree]");
  const status = q<HTMLElement>("[data-status]");
  const errorBox = q<HTMLElement>("[data-error]");
  const excerpt = q<HTMLPreElement>("[data-error-excerpt]");
  const btnGoto = q<HTMLButtonElement>("[data-btn-goto]");
  const fixesBox = q<HTMLElement>("[data-fixes]");
  const fixesTitle = q<HTMLElement>("[data-fixes-title]");
  const fixesList = q<HTMLUListElement>("[data-fixes-list]");
  const btnUndoFix = q<HTMLButtonElement>("[data-btn-undo-fix]");
  const btnFormat = q<HTMLButtonElement>("[data-btn-format]");
  const btnMinify = q<HTMLButtonElement>("[data-btn-minify]");
  const btnFix = q<HTMLButtonElement>("[data-btn-fix]");
  const btnCopy = q<HTMLButtonElement>("[data-btn-copy]");
  const btnDownload = q<HTMLButtonElement>("[data-btn-download]");
  const btnOpen = q<HTMLButtonElement>("[data-btn-open]");
  const fileInput = q<HTMLInputElement>("[data-file]");
  const btnSample = q<HTMLButtonElement>("[data-btn-sample]");
  const btnClear = q<HTMLButtonElement>("[data-btn-clear]");
  const indentSel = q<HTMLSelectElement>("[data-indent]");
  const sortBox = q<HTMLInputElement>("[data-sort]");
  const pathBar = q<HTMLElement>("[data-path-bar]");
  const pathEl = q<HTMLElement>("[data-path-value]");
  const btnCopyPath = q<HTMLButtonElement>("[data-btn-copy-path]");
  const inputBar = q<HTMLElement>("[data-input-page]");
  const outputBar = q<HTMLElement>("[data-output-page]");
  const viewBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-view]")];

  if (
    !input ||
    !output ||
    !tree ||
    !status ||
    !errorBox ||
    !excerpt ||
    !btnGoto ||
    !fixesBox ||
    !fixesTitle ||
    !fixesList ||
    !btnUndoFix ||
    !btnFormat ||
    !btnMinify ||
    !btnFix ||
    !btnCopy ||
    !btnDownload ||
    !btnOpen ||
    !fileInput ||
    !btnSample ||
    !btnClear ||
    !indentSel ||
    !sortBox ||
    !pathBar ||
    !pathEl ||
    !btnCopyPath ||
    !inputBar ||
    !outputBar
  )
    return;

  const lang: Lang = pageLang() === "ru" ? "ru" : "en";
  const t = UI[lang];
  let mode: "format" | "minify" = "format";
  let view: "text" | "tree" = "text";
  let fileName = "";
  let beforeFix: string | null = null;
  let lastError: JsonError | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The whole input while the field shows only `inPage` of it; null when the field has it all. */
  let large: string | null = null;
  let inPage: TextPage = { from: 0, to: 0 };
  /** The next edit replaces everything: the whole visible part was selected. */
  let replaceAll = false;
  let outText = "";
  let outPage: TextPage = { from: 0, to: 0 };
  let outMinified = false;

  const indent = (): number | string =>
    indentSel.value === "tab" ? "\t" : Number.parseInt(indentSel.value, 10) || 2;

  // ---- Large text, shown in parts --------------------------------------------------------

  function pageButtons(bar: HTMLElement) {
    return {
      prev: bar.querySelector<HTMLButtonElement>("[data-page-prev]"),
      next: bar.querySelector<HTMLButtonElement>("[data-page-next]"),
    };
  }

  function showBar(bar: HTMLElement, template: string, page: TextPage, total: number) {
    const label = bar.querySelector<HTMLElement>("[data-page-text]");
    if (label)
      label.textContent = template
        .replace("{a}", formatInt(page.from + 1))
        .replace("{b}", formatInt(page.to))
        .replace("{n}", formatInt(total));
    const { prev, next } = pageButtons(bar);
    if (prev) prev.disabled = page.from === 0;
    if (next) next.disabled = page.to >= total;
    bar.hidden = false;
  }

  const getInput = (): string => large ?? input.value;

  function showInputPage(start: number) {
    if (large === null) return;
    inPage = textPage(large, start, INPUT_PAGE);
    input.value = large.slice(inPage.from, inPage.to);
    input.scrollTop = 0;
    showBar(inputBar, t.inputPart, inPage, large.length);
  }

  /** Put a whole document into the field; a large one is kept aside and shown in parts. */
  function setInput(text: string, at = 0) {
    // Line ends the way a textarea keeps them, so that offsets mean the same in both modes.
    const value = text.replace(/\r\n?/g, "\n");
    if (value.length > LARGE_INPUT) {
      large = value;
      showInputPage(at);
    } else {
      large = null;
      input.value = value;
      inputBar.hidden = true;
    }
    // A reload must not bring back a part of a document as if it were all of it.
    input.autocomplete = large === null ? "on" : "off";
  }

  /** After an edit that ends at `offset` of the whole input: the part and the caret follow it. */
  function showEdit(text: string, offset: number) {
    setInput(text, Math.max(0, Math.min(offset - 1000, text.length - INPUT_PAGE)));
    const caret = large === null ? offset : offset - inPage.from;
    input.setSelectionRange(caret, caret);
    if (large !== null && caret > 1000) input.scrollTop = input.scrollHeight;
  }

  function showOutputPage(start: number) {
    outPage = textPage(outText, start, OUTPUT_PAGE);
    output.textContent = outText.slice(outPage.from, outPage.to);
    output.scrollTop = 0;
    const paged = outText.length > OUTPUT_PAGE;
    if (paged) showBar(outputBar, t.outputPart, outPage, outText.length);
    if (!paged || view === "tree") outputBar.hidden = true;
  }

  function setStatus(ok: boolean, text: string) {
    status.textContent = text;
    status.className = ok ? OK_CLASS : ERR_CLASS;
  }

  function clearStatus() {
    status.textContent = "";
    status.className = "";
    errorBox.hidden = true;
    lastError = null;
  }

  function hideFixes() {
    fixesBox.hidden = true;
    fixesList.replaceChildren();
    beforeFix = null;
  }

  function setOutput(text: string) {
    outText = text;
    showOutputPage(0);
    btnDownload.disabled = text === "";
    if (view === "tree") renderTree(text);
  }

  function showError(error: JsonError) {
    lastError = error;
    const where = t.lineCol.replace("{l}", String(error.line)).replace("{c}", String(error.column));
    const message =
      error.token || error.expected || error.code !== "unexpected-char"
        ? fillErrorTemplate(ERROR_TEMPLATES[lang][error.code], error)
        : error.message;
    setStatus(false, `✕ ${where}: ${message}`);
    const ex = errorExcerpt(getInput(), error.offset, 72);
    const gutter = `${error.line} | `;
    excerpt.textContent = `${gutter}${ex.text}\n${" ".repeat(gutter.length + ex.caret)}^`;
    errorBox.hidden = false;
  }

  function render() {
    clearTimeout(timer);
    const text = getInput();
    if (!text.trim()) {
      clearStatus();
      setOutput("");
      return;
    }
    outMinified = mode === "minify";
    const options = { sortKeys: sortBox.checked };
    let r = formatJSONWith(text, outMinified ? 0 : indent(), options);
    const { limit } = r;
    if (limit) {
      outMinified = true;
      r = formatJSONWith(text, 0, options);
    }
    if (!r.isValid || r.formatted === null) {
      if (r.detail) showError(r.detail);
      setOutput("");
      return;
    }
    errorBox.hidden = true;
    lastError = null;
    const s = jsonStats(text);
    const parts = [`✓ ${t.valid}`];
    if (s.objects) parts.push(countOf(s.objects, t.objects));
    if (s.arrays) parts.push(countOf(s.arrays, t.arrays));
    if (s.keys) parts.push(countOf(s.keys, t.keys));
    if (s.depth) parts.push(`${t.depth} ${s.depth}`);
    parts.push(formatBytes(new TextEncoder().encode(r.formatted).length));
    if (limit) parts.push(limit === "depth" ? t.tooDeep : t.tooLarge);
    else if (outMinified) parts.push(t.minified);
    if (sortBox.checked) parts.push(t.sorted);
    setStatus(true, parts.join(" · "));
    setOutput(r.formatted);
  }

  /** Large input changed by hand: formatting it on every keystroke would freeze the page. */
  function markEdited() {
    clearTimeout(timer);
    clearStatus();
    setOutput("");
    status.textContent = t.edited;
    status.className = NOTE_CLASS;
  }

  function scheduleRender() {
    clearTimeout(timer);
    if (large !== null) markEdited();
    else if (input.value.length > DEBOUNCE_FROM) timer = setTimeout(render, 250);
    else render();
  }

  // ---- Tree view -------------------------------------------------------------------------

  function leafValue(node: JsonNode): HTMLElement {
    const span = document.createElement("span");
    if (node.type === "object" || node.type === "array") return span;
    span.className = VALUE_CLASS[node.type] ?? "";
    span.textContent = node.raw;
    return span;
  }

  function labelEl(label: string | null, isIndex: boolean): HTMLElement | null {
    if (label === null) return null;
    const span = document.createElement("span");
    span.className = isIndex ? "text-zinc-400" : "text-rose-700 dark:text-rose-400";
    span.textContent = isIndex ? `${label}: ` : `${JSON.stringify(label)}: `;
    return span;
  }

  function nodeEl(
    node: JsonNode,
    label: string | null,
    isIndex: boolean,
    path: string,
    open: boolean,
  ) {
    const lab = labelEl(label, isIndex);
    if (node.type === "object" || node.type === "array") {
      const details = document.createElement("details");
      details.open = open;
      const summary = document.createElement("summary");
      summary.dataset.path = path;
      summary.className =
        "cursor-pointer select-none py-0.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800";
      if (lab) summary.append(lab);
      const size = node.type === "object" ? node.entries.length : node.items.length;
      const badge = document.createElement("span");
      badge.className = "text-zinc-500";
      badge.textContent = node.type === "object" ? `{${size}}` : `[${size}]`;
      summary.append(badge);
      const kids = document.createElement("div");
      kids.className = "pl-4 ml-1 border-l border-zinc-200 dark:border-zinc-700";
      details.append(summary, kids);
      let filled = false;
      const fill = () => {
        if (filled) return;
        filled = true;
        appendChildren(kids, node, path, 0);
      };
      if (open) fill();
      else details.addEventListener("toggle", () => details.open && fill());
      return details;
    }
    const row = document.createElement("div");
    row.dataset.path = path;
    row.className =
      "py-0.5 rounded cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 [overflow-wrap:anywhere]";
    if (lab) row.append(lab);
    row.append(leafValue(node));
    return row;
  }

  function appendChildren(
    kids: HTMLElement,
    node: Extract<JsonNode, { type: "object" | "array" }>,
    path: string,
    from: number,
  ) {
    const total = node.type === "object" ? node.entries.length : node.items.length;
    const to = Math.min(total, from + TREE_CHUNK);
    for (let k = from; k < to; k++) {
      if (node.type === "object") {
        const entry = node.entries[k];
        const key = decodeJsonString(entry.key);
        kids.append(nodeEl(entry.value, key, false, childPath(path, key), false));
      } else {
        kids.append(nodeEl(node.items[k], String(k), true, childPath(path, k), false));
      }
    }
    if (total > to) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "my-1 text-xs underline text-zinc-600 dark:text-zinc-400";
      more.textContent = t.showMore.replace("{n}", String(Math.min(TREE_CHUNK, total - to)));
      more.addEventListener("click", () => {
        more.remove();
        appendChildren(kids, node, path, to);
      });
      kids.append(more);
    }
  }

  function renderTree(text: string) {
    tree.replaceChildren();
    pathBar.hidden = true;
    if (!text) return;
    const parsed = parseJSON(text);
    if (parsed.ok) tree.append(nodeEl(parsed.root, null, false, "$", true));
  }

  function setView(next: "text" | "tree") {
    view = next;
    for (const b of viewBtns) b.setAttribute("aria-pressed", String(b.dataset.view === next));
    output.hidden = next !== "text";
    tree.hidden = next !== "tree";
    outputBar.hidden = next === "tree" || outText.length <= OUTPUT_PAGE;
    if (next === "tree") renderTree(outText);
    else pathBar.hidden = true;
  }

  tree.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-path]");
    if (!row) return;
    pathEl.textContent = row.dataset.path ?? "";
    pathBar.hidden = false;
  });

  // ---- Actions ---------------------------------------------------------------------------

  btnFormat.addEventListener("click", () => {
    mode = "format";
    render();
  });

  btnMinify.addEventListener("click", () => {
    mode = "minify";
    render();
  });

  btnFix.addEventListener("click", () => {
    const original = getInput();
    if (!original.trim()) return;
    const r = repairJSON(original, indent());
    if (!r.isValid || r.repaired === null) {
      // Only empty or comment-only input gets here; show the input's own error, then the note.
      hideFixes();
      render();
      setStatus(false, `${status.textContent || "✕"} ${t.cannotFix}`);
      return;
    }
    if (!r.fixes.length) {
      hideFixes();
      render();
      setStatus(true, `✓ ${t.nothingToFix}`);
      return;
    }
    setInput(r.repaired);
    render();
    beforeFix = original;
    fixesTitle.textContent = t.fixed;
    fixesList.replaceChildren(
      ...r.fixes.map((f) => {
        const li = document.createElement("li");
        li.textContent =
          f.count > 1 ? `${FIX_LABELS[lang][f.code]}: ${f.count}` : FIX_LABELS[lang][f.code];
        return li;
      }),
    );
    fixesBox.hidden = false;
  });

  btnUndoFix.addEventListener("click", () => {
    if (beforeFix === null) return;
    setInput(beforeFix);
    hideFixes();
    render();
  });

  btnGoto.addEventListener("click", () => {
    if (!lastError) return;
    // In a part of a large input the error goes near the top of the field.
    if (large !== null) showInputPage(lastError.offset - 200);
    const start = lastError.offset - (large === null ? 0 : inPage.from);
    const end = Math.min(input.value.length, start + Math.max(1, lastError.token.length));
    input.focus();
    input.setSelectionRange(start, end);
    if (large !== null) return;
    const lineHeight = Number.parseFloat(getComputedStyle(input).lineHeight) || 20;
    input.scrollTop = Math.max(0, (lastError.line - 3) * lineHeight);
  });

  const allSelected = () =>
    input.value !== "" && input.selectionStart === 0 && input.selectionEnd === input.value.length;

  input.addEventListener("beforeinput", () => {
    replaceAll = large !== null && allSelected();
  });

  input.addEventListener("paste", (e) => {
    const pasted = e.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
    if (!pasted) return;
    const whole = getInput();
    const base = large === null ? 0 : inPage.from;
    const all = allSelected();
    const before = all ? "" : whole.slice(0, base + input.selectionStart);
    const after = all ? "" : whole.slice(base + input.selectionEnd);
    // Small documents keep the browser's own paste (and its undo).
    if (large === null && before.length + pasted.length + after.length <= LARGE_INPUT) return;
    e.preventDefault();
    const end = before.length + pasted.length;
    showEdit(before + pasted + after, before ? end : 0);
    hideFixes();
    render();
  });

  input.addEventListener("input", () => {
    if (large !== null) {
      const caret = input.selectionStart;
      if (replaceAll) setInput(input.value);
      else {
        const { from } = inPage;
        const text = large.slice(0, from) + input.value + large.slice(inPage.to);
        if (text.length > LARGE_INPUT) {
          large = text;
          inPage = { from, to: from + input.value.length };
          showBar(inputBar, t.inputPart, inPage, text.length);
        } else showEdit(text, from + caret);
      }
      replaceAll = false;
    } else if (input.value.length > LARGE_INPUT) {
      // Grew past the limit by typing, or a whole document arrived at once (drag and drop).
      const typed = input.value.length < LARGE_INPUT + 1000;
      showEdit(input.value, typed ? input.selectionStart : 0);
      hideFixes();
      render();
      return;
    }
    hideFixes();
    scheduleRender();
  });
  for (const step of [-1, 1]) {
    const inButtons = pageButtons(inputBar);
    const outButtons = pageButtons(outputBar);
    (step < 0 ? inButtons.prev : inButtons.next)?.addEventListener("click", () =>
      showInputPage(step < 0 ? inPage.from - INPUT_PAGE : inPage.to),
    );
    (step < 0 ? outButtons.prev : outButtons.next)?.addEventListener("click", () =>
      showOutputPage(step < 0 ? outPage.from - OUTPUT_PAGE : outPage.to),
    );
  }
  indentSel.addEventListener("change", render);
  sortBox.addEventListener("change", render);
  for (const b of viewBtns)
    b.addEventListener("click", () => setView(b.dataset.view === "tree" ? "tree" : "text"));

  bindCopy(btnCopy, () => outText);
  bindCopy(btnCopyPath, () => pathEl.textContent ?? "");

  btnDownload.addEventListener("click", () => {
    if (!outText) return;
    const base = fileName ? fileName.replace(/\.[^.]+$/, "") : "data";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([outText], { type: "application/json" }));
    a.download = `${base}${outMinified ? ".min" : ".formatted"}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  async function loadFile(file: File) {
    try {
      const text = await file.text();
      setInput(text.replace(/^﻿/, ""));
      fileName = file.name;
      hideFixes();
      render();
    } catch {
      setStatus(false, `✕ ${t.fileError}`);
    }
  }

  btnOpen.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file);
    fileInput.value = "";
  });
  input.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  input.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    void loadFile(file);
  });

  btnSample.addEventListener("click", () => {
    setInput(SAMPLE);
    fileName = "";
    hideFixes();
    render();
  });

  btnClear.addEventListener("click", () => {
    setInput("");
    fileName = "";
    hideFixes();
    render();
    input.focus();
  });

  setView("text");
  btnDownload.disabled = true;
  if (input.value.trim()) render();
}
