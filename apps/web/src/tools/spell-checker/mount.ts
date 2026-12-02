import type {
  IssueKind,
  SpellLang,
  TextCheckResult,
  TextIssue,
} from "@belun/tool-engines/text/spell-checker";
import { bindCopy } from "../../lib/copy";
import { plural } from "../../lib/plural";
import { MESSAGES } from "./messages";
import type { ServiceReply, ServiceRequest } from "./service";

/**
 * Dictionaries are static files (public/dict/), fetched the first time a text needs them
 * and kept for the life of the page: English only for Latin words, Russian only for
 * Cyrillic ones. Nothing about the text leaves the browser.
 *
 * Building a dictionary and searching suggestions take hundreds of milliseconds, so they
 * run in a Web Worker (worker.ts); the page only posts the text and draws the result.
 * Without Worker support the same code (service.ts) runs on the page in short slices.
 */
interface Backend {
  post(request: ServiceRequest): void;
}

/** On the page, without a worker: shorter slices so typing is held up as little as possible. */
function pageBackend(onReply: (reply: ServiceReply) => void): Backend {
  const queue: ServiceRequest[] = [];
  let handle: ((request: ServiceRequest) => void) | null = null;
  void import("./service").then(({ SpellService }) => {
    const service = new SpellService(onReply, { first: 50, next: 30, perWord: 60 });
    handle = (request) => service.handle(request);
    for (const request of queue.splice(0)) handle(request);
  });
  return {
    post(request) {
      if (handle) handle(request);
      else queue.push(request);
    },
  };
}

function startBackend(onReply: (reply: ServiceReply) => void): Backend {
  if (typeof Worker === "undefined") return pageBackend(onReply);
  let worker: Worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } catch {
    return pageBackend(onReply);
  }
  let fallback: Backend | null = null;
  let lastCheck: ServiceRequest | null = null;
  worker.addEventListener("message", (e: MessageEvent<ServiceReply>) => onReply(e.data));
  // The worker script failed to load or crashed: carry on on the page, re-running the
  // check that was in flight.
  worker.addEventListener("error", (e) => {
    e.preventDefault();
    if (fallback) return;
    worker.terminate();
    fallback = pageBackend(onReply);
    if (lastCheck) fallback.post(lastCheck);
  });
  return {
    post(request) {
      if (request.type === "check") lastCheck = request;
      if (fallback) fallback.post(request);
      else worker.postMessage(request);
    },
  };
}

const KINDS: readonly IssueKind[] = ["spelling", "usage", "punctuation", "typography"];

const MARK_CLASS: Record<IssueKind, string> = {
  spelling:
    "bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 decoration-red-400 underline decoration-wavy",
  usage:
    "bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 decoration-amber-500 underline decoration-wavy",
  punctuation:
    "bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 decoration-sky-500 underline decoration-wavy",
  typography: "bg-violet-200 dark:bg-violet-900/60 text-violet-900 dark:text-violet-200",
};
const DOT_CLASS: Record<IssueKind, string> = {
  spelling: "bg-red-400",
  usage: "bg-amber-400",
  punctuation: "bg-sky-400",
  typography: "bg-violet-400",
};

/** Entries drawn in the list at once; a text with more keeps the page light. */
const MAX_LISTED = 200;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const WORDS_KEY = "belun-spell-checker-words";

function loadWords(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(WORDS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((w): w is string => typeof w === "string") : [];
  } catch {
    return []; // storage is blocked or holds something else
  }
}

function saveWords(words: string[]): void {
  try {
    localStorage.setItem(WORDS_KEY, JSON.stringify(words));
  } catch {
    // Storage is blocked: the words stay known until the page is closed.
  }
}

/** UTF-8 when the bytes are valid UTF-8, else Windows-1251, the usual old Russian .txt. */
function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(bytes);
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/**
 * The text with each edit made; the edits come in text order and do not overlap. The engine
 * has the same in `applyFixes`, but importing it here would put the whole engine, which
 * runs in the worker, into the page's own script as well.
 */
function applyEdits(text: string, edits: readonly (readonly [TextIssue, string])[]): string {
  let out = "";
  let at = 0;
  for (const [issue, fix] of edits) {
    out += text.slice(at, issue.offset) + fix;
    at = issue.offset + issue.length;
  }
  return out + text.slice(at);
}

/** The same word misspelled several times is one entry; everything else stands alone. */
interface Entry {
  issue: TextIssue;
  all: TextIssue[];
}

export function mount(container: HTMLElement): void {
  const find = <T extends HTMLElement>(name: string) =>
    container.querySelector<T>(`[data-${name}]`);
  const textarea = find<HTMLTextAreaElement>("textarea");
  const checkBtn = find<HTMLButtonElement>("check-btn");
  const summary = find("summary");
  const output = find("output");
  const highlighted = find("highlighted");
  const issuesList = find("issues");
  const counter = find("counter");
  const sampleBtn = find<HTMLButtonElement>("sample");
  const fileBtn = find<HTMLButtonElement>("file-btn");
  const fileInput = find<HTMLInputElement>("file");
  const copyBtn = find<HTMLButtonElement>("copy");
  const clearBtn = find<HTMLButtonElement>("clear");
  const actions = find("actions");
  const fixAllBtn = find<HTMLButtonElement>("fix-all");
  const undoBtn = find<HTMLButtonElement>("undo");
  const note = find("note");
  const kindsBar = find("kinds");
  const more = find("more");
  const dictionary = find<HTMLDetailsElement>("dictionary");
  const dictionaryCount = find("dictionary-count");
  const dictionaryWords = find("dictionary-words");

  if (
    !textarea ||
    !checkBtn ||
    !summary ||
    !output ||
    !highlighted ||
    !issuesList ||
    !counter ||
    !sampleBtn ||
    !fileBtn ||
    !fileInput ||
    !copyBtn ||
    !clearBtn ||
    !actions ||
    !fixAllBtn ||
    !undoBtn ||
    !note ||
    !kindsBar ||
    !more ||
    !dictionary ||
    !dictionaryCount ||
    !dictionaryWords
  ) {
    return;
  }

  const m = MESSAGES[document.documentElement.lang === "ru" ? "ru" : "en"];
  const numbers = new Intl.NumberFormat(document.documentElement.lang || "en");

  let runId = 0;
  /** The check was asked for (not the live one), so its result is brought into view. */
  let showResult = false;
  let checkedOnce = false;
  let liveTimer: number | undefined;
  /** The text of check `runId`, as posted. */
  let runText = "";
  let lastResult: TextCheckResult | null = null;
  let lastFailed: SpellLang[] = [];
  let entries: Entry[] = [];
  let words = loadWords();
  /** Findings the user chose to skip, for as long as the page is open. */
  const skipped = new Set<string>();
  const hiddenKinds = new Set<IssueKind>();
  /** Texts before each replacement; typing by hand starts over. */
  let undoStack: string[] = [];

  /** Fix all applies the first suggestion only where no other is nearly as likely. */
  const isSure = (i: TextIssue) => i.suggestions.length > 0 && !i.unsure;
  const keyOf = (i: TextIssue) => `${i.rule}|${i.before}|${i.text}`.toLowerCase();
  const visible = (issues: readonly TextIssue[]) =>
    issues.filter((i) => !hiddenKinds.has(i.kind) && !skipped.has(keyOf(i)));

  function setBusy(busy: boolean) {
    container.dataset.state = busy ? "busy" : "done";
    container.setAttribute("aria-busy", String(busy));
  }

  function updateCounter() {
    const text = textarea?.value ?? "";
    if (counter) {
      counter.textContent = fill(m.counter, {
        chars: numbers.format([...text].length),
        noSpaces: numbers.format([...text.replace(/\s/g, "")].length),
        words: numbers.format((text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []).length),
      });
    }
    if (copyBtn) copyBtn.disabled = !text;
    if (clearBtn) clearBtn.disabled = !text;
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
  }

  function hideResult() {
    output?.classList.add("hidden");
    if (highlighted) highlighted.innerHTML = "";
    if (issuesList) {
      issuesList.innerHTML = "";
      issuesList.classList.add("hidden");
    }
    more?.classList.add("hidden");
    kindsBar?.classList.add("hidden");
    entries = [];
  }

  function showActions() {
    const fixable = entries.some((e) => e.issue.suggestions.length > 0);
    if (fixAllBtn) fixAllBtn.disabled = !entries.some((e) => isSure(e.issue));
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    actions?.classList.toggle("hidden", !fixable && undoStack.length === 0 && !note?.textContent);
  }

  function reset() {
    if (summary) summary.textContent = "";
    hideResult();
    lastResult = null;
    showActions();
  }

  /** What a replacement is called on its button. */
  function fixName(issue: TextIssue, fix: string): string {
    if (fix === "") return m.remove;
    if (fix === " ") return m.oneSpace;
    return `${issue.before}${fix}`.trim();
  }

  /** What was typed, as the list shows it. */
  function issueName(issue: TextIssue): string {
    const text = `${issue.before}${issue.text}`.trim();
    return text || "␣".repeat(Math.min(issue.length, 8));
  }

  function tooltip(issue: TextIssue): string {
    if (issue.rule !== "spelling") return m.rules[issue.rule];
    if (issue.suggestions.length) {
      return fill(m.didYouMean, { list: issue.suggestions.join(", ") });
    }
    return m.possible;
  }

  function buildHighlightedHtml(text: string, shown: Entry[]): string {
    const marks = shown
      .flatMap((e, index) => e.all.map((issue) => ({ issue, index })))
      .sort((a, b) => a.issue.offset - b.issue.offset);
    let html = "";
    let pos = 0;
    for (const { issue, index } of marks) {
      html += escapeHtml(text.slice(pos, issue.offset));
      const end = issue.offset + issue.length;
      html += `<mark data-entry="${index}" data-kind="${issue.kind}" class="${MARK_CLASS[issue.kind]} rounded px-0.5 cursor-pointer" title="${escapeHtml(tooltip(issue))}">${escapeHtml(text.slice(issue.offset, end))}</mark>`;
      pos = end;
    }
    return html + escapeHtml(text.slice(pos));
  }

  /**
   * One line per language whose dictionary did not load. It stays under every result
   * until a check with the button succeeds: words that were not checked are not "other
   * alphabets", and must not pass for correct.
   */
  function failureText(result: TextCheckResult, failed: SpellLang[]): string {
    return failed
      .map((lang) => {
        const n = result.unloaded[lang] ?? 0;
        if (n === 0) return m.loadFailed;
        return fill(m.notLoaded, {
          lang: m.langName[lang],
          n: numbers.format(n),
          words: plural(n, m.wordForms),
        });
      })
      .join(" ");
  }

  function summaryText(result: TextCheckResult, n: number): string {
    const count = result.checkedWords;
    const vars = {
      n: numbers.format(n),
      words: numbers.format(count),
      wordsIn: plural(count, m.wordForms),
      checked: plural(count, m.checkedForms),
      issues: plural(n, m.issueForms),
      found: plural(n, m.foundForms),
    };
    let text = fill(n === 0 ? m.none : m.found, vars);
    const unloaded = Object.values(result.unloaded).reduce((a, b) => a + (b ?? 0), 0);
    const otherAlphabets = result.skippedWords - unloaded;
    if (otherAlphabets > 0) {
      text += ` ${fill(m.skipped, { n: numbers.format(otherAlphabets) })}`;
    }
    return text;
  }

  function group(issues: readonly TextIssue[]): Entry[] {
    const out: Entry[] = [];
    const byWord = new Map<string, Entry>();
    for (const issue of issues) {
      const same = issue.rule === "spelling" ? byWord.get(issue.text) : undefined;
      if (same) {
        same.all.push(issue);
        continue;
      }
      const entry = { issue, all: [issue] };
      out.push(entry);
      if (issue.rule === "spelling") byWord.set(issue.text, entry);
    }
    return out;
  }

  function entryHtml(entry: Entry, index: number): string {
    const { issue } = entry;
    const name = issueName(issue);
    const button =
      "min-h-11 sm:min-h-9 px-3 rounded-lg text-sm transition-colors focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100";
    const fixes = issue.suggestions
      .map((s, k) => {
        const label = fill(m.fixLabel, { word: name, fix: fixName(issue, s) });
        return `<button type="button" data-fix="${index}" data-choice="${k}" aria-label="${escapeHtml(label)}" class="${button} bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900">${escapeHtml(fixName(issue, s))}</button>`;
      })
      .join("");
    const none = issue.pending
      ? `<span class="text-zinc-500 dark:text-zinc-400">…</span>`
      : `<span class="text-zinc-500 dark:text-zinc-400">${escapeHtml(m.noFix)}</span>`;
    const times =
      entry.all.length > 1
        ? ` <span class="text-zinc-500 dark:text-zinc-400">×${entry.all.length}</span>`
        : "";
    const skip =
      issue.rule === "spelling"
        ? [m.addWord, m.addWordLabel, "add-word"]
        : [m.ignore, m.ignoreLabel, "skip"];
    let reason = issue.rule === "spelling" ? "" : m.rules[issue.rule];
    if (issue.unsure) {
      if (/^\p{Lu}/u.test(issue.text)) reason = m.maybeName;
      else reason = issue.suggestions.length > 1 ? m.chooseOne : m.guess;
    }
    const why = reason
      ? `<span class="basis-full text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(reason)}</span>`
      : "";
    return `<li data-entry-item="${index}" tabindex="-1" class="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm focus:outline-none focus:bg-zinc-100 dark:focus:bg-zinc-800 rounded">
      <span class="h-2 w-2 rounded-full ${DOT_CLASS[issue.kind]} shrink-0" aria-hidden="true"></span>
      <span class="font-semibold text-zinc-800 dark:text-zinc-200 break-words min-w-0">${escapeHtml(name)}${times}</span>
      <span class="text-zinc-400" aria-hidden="true">→</span>
      ${fixes || none}
      <button type="button" data-${skip[2]}="${index}" aria-label="${escapeHtml(fill(skip[1], { word: name }))}" class="${button} text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 ml-auto">${escapeHtml(skip[0])}</button>
      ${why}
    </li>`;
  }

  function drawKinds(issues: readonly TextIssue[]) {
    if (!kindsBar) return;
    const open = issues.filter((i) => !skipped.has(keyOf(i)));
    const present = KINDS.filter((k) => open.some((i) => i.kind === k));
    kindsBar.classList.toggle("hidden", present.length < 2);
    kindsBar.innerHTML = present
      .map((kind) => {
        const on = !hiddenKinds.has(kind);
        const n = open.filter((i) => i.kind === kind).length;
        return `<button type="button" data-kind-toggle="${kind}" aria-pressed="${on}" class="inline-flex items-center gap-2 min-h-11 px-3 rounded-full border text-sm ${on ? "border-zinc-400 dark:border-zinc-500 text-zinc-800 dark:text-zinc-200" : "border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-400 dark:text-zinc-500 line-through"}"><span class="h-2 w-2 rounded-full ${DOT_CLASS[kind]}" aria-hidden="true"></span>${escapeHtml(m.kinds[kind])} · ${numbers.format(n)}</button>`;
      })
      .join("");
  }

  function render(text: string, result: TextCheckResult, failed: SpellLang[]) {
    lastResult = result;
    lastFailed = failed;
    const failure = failureText(result, failed);
    if (!summary || !highlighted || !issuesList || !more) return;
    if (result.checkedWords === 0) {
      reset();
      lastResult = result;
      summary.textContent = failure || (result.skippedWords > 0 ? m.unsupported : m.noWords);
      return;
    }
    const all = result.issues.filter((i) => !skipped.has(keyOf(i)));
    const base = summaryText(result, all.length);
    summary.textContent = failure ? `${base} ${failure}` : base;

    hideResult();
    if (all.length) {
      drawKinds(result.issues);
      const grouped = group(visible(result.issues));
      entries = grouped.slice(0, MAX_LISTED);
      if (entries.length) {
        highlighted.innerHTML = buildHighlightedHtml(text, entries);
        output?.classList.remove("hidden");
        issuesList.innerHTML = entries.map(entryHtml).join("");
        issuesList.classList.remove("hidden");
      }
      if (grouped.length > MAX_LISTED) {
        more.textContent = fill(m.more, { n: MAX_LISTED });
        more.classList.remove("hidden");
      }
    }
    showActions();
  }

  const redraw = () => {
    if (lastResult) render(runText, lastResult, lastFailed);
  };

  /** Replies from the checker; anything for an older check is dropped. */
  function onReply(reply: ServiceReply) {
    if (reply.id !== runId) return;
    if (reply.type === "loading") {
      if (summary) summary.textContent = m.loading;
      return;
    }
    render(runText, reply.result, reply.failed);
    setBusy(false);
    if (showResult) revealResult();
    showResult = false;
  }

  /** Scrolls to the summary when the first corrections under it are below the screen. */
  function revealResult() {
    if (!summary || !issuesList || issuesList.classList.contains("hidden")) return;
    if (issuesList.getBoundingClientRect().top + 96 <= window.innerHeight) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    summary.scrollIntoView({ block: "start", behavior: still ? "instant" : "smooth" });
  }

  const backend = startBackend(onReply);

  /**
   * Checks the text. `retry` (the button, Ctrl+Enter) fetches a dictionary that failed
   * before again; the live re-check while typing does not, so an offline page does not
   * re-download on every keystroke.
   */
  function run(retry: boolean) {
    const id = ++runId;
    window.clearTimeout(liveTimer);
    const text = textarea?.value ?? "";
    if (!text.trim()) {
      reset();
      setBusy(false);
      return;
    }
    checkedOnce = true;
    showResult = retry;
    runText = text;
    setBusy(true);
    backend.post({ type: "check", id, text, retry, words });
  }

  /** Puts a new text in the box, keeping the old one for Undo, and checks it. */
  function replaceText(text: string, message: string) {
    if (!textarea || text === textarea.value) return;
    undoStack.push(textarea.value);
    if (undoStack.length > 50) undoStack.shift();
    textarea.value = text;
    if (note) note.textContent = message;
    updateCounter();
    run(false);
  }

  /** A whole new text: nothing to undo back to, earlier skips no longer apply. */
  function newText(text: string) {
    if (!textarea) return;
    textarea.value = text;
    undoStack = [];
    skipped.clear();
    if (note) note.textContent = "";
    updateCounter();
    run(true);
  }

  checkBtn.addEventListener("click", () => run(true));
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run(true);
    }
  });
  let prefetched = "";
  textarea.addEventListener("input", () => {
    undoStack = [];
    note.textContent = "";
    updateCounter();
    // Start fetching the dictionaries a text will need before the button is pressed;
    // only when the alphabets in the text change, never on every keystroke.
    const scripts = `${/\p{Script=Latin}/u.test(textarea.value) ? "en" : ""}${/\p{Script=Cyrillic}/u.test(textarea.value) ? "ru" : ""}`;
    if (scripts !== prefetched) {
      prefetched = scripts;
      if (scripts) backend.post({ type: "prefetch", text: textarea.value });
    }
    // After the first check, keep the result in step with the text as it is edited.
    if (!checkedOnce) return;
    window.clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => run(false), 700);
  });

  sampleBtn.addEventListener("click", () => newText(m.sample));
  clearBtn.addEventListener("click", () => {
    newText("");
    showActions();
    textarea.focus();
  });
  bindCopy(copyBtn, () => textarea.value);
  fileBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      summary.textContent = m.fileTooBig;
      return;
    }
    try {
      const text = decodeText(await file.arrayBuffer());
      // A picture or a .docx renamed to .txt is not a text.
      if (text.includes("\u0000")) throw new Error("binary file");
      newText(text.replace(/^﻿/, "").replace(/\r\n?/g, "\n"));
    } catch {
      summary.textContent = m.fileFailed;
    }
  });

  fixAllBtn.addEventListener("click", () => {
    if (!lastResult || textarea.value !== runText) return;
    const shown = visible(lastResult.issues);
    const issues = shown.filter(isSure);
    if (!issues.length) return;
    const left = shown.filter((i) => i.unsure).length;
    replaceText(
      applyEdits(
        runText,
        issues.map((i) => [i, i.suggestions[0]] as const),
      ),
      `${fill(m.fixedAll, {
        n: numbers.format(issues.length),
        fixes: plural(issues.length, m.fixForms),
      })}${left ? ` ${fill(m.leftToChoose, { n: numbers.format(left) })}` : ""}`,
    );
  });
  undoBtn.addEventListener("click", () => {
    const text = undoStack.pop();
    if (text === undefined) return;
    textarea.value = text;
    note.textContent = m.undone;
    updateCounter();
    run(false);
  });

  kindsBar.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-kind-toggle]");
    const kind = btn?.dataset.kindToggle as IssueKind | undefined;
    if (!kind) return;
    if (!hiddenKinds.delete(kind)) hiddenKinds.add(kind);
    redraw();
    kindsBar.querySelector<HTMLElement>(`[data-kind-toggle="${kind}"]`)?.focus();
  });

  // A mark in the text leads to its line in the list, where the corrections are.
  highlighted.addEventListener("click", (e) => {
    const index = (e.target as HTMLElement).closest<HTMLElement>("[data-entry]")?.dataset.entry;
    const item = issuesList.querySelector<HTMLElement>(`[data-entry-item="${index}"]`);
    item?.scrollIntoView({ block: "center" });
    item?.focus({ preventScroll: true });
  });

  issuesList.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!btn) return;
    const entry = entries[Number(btn.dataset.fix ?? btn.dataset.addWord ?? btn.dataset.skip)];
    if (!entry) return;
    if (btn.dataset.fix !== undefined) {
      const fix = entry.issue.suggestions[Number(btn.dataset.choice)];
      // The text was edited since this check: the live re-check is about to redraw.
      if (fix === undefined || textarea.value !== runText) return;
      replaceText(
        applyEdits(
          runText,
          entry.all.map((i) => [i, fix] as const),
        ),
        "",
      );
      return;
    }
    if (btn.dataset.addWord !== undefined) {
      const word = entry.issue.text.replace(/’/g, "'").toLowerCase();
      if (!words.includes(word)) words = [...words, word];
      saveWords(words);
      drawWords();
      run(false);
      return;
    }
    skipped.add(keyOf(entry.issue));
    redraw();
  });

  function drawWords() {
    if (!dictionary || !dictionaryCount || !dictionaryWords) return;
    dictionary.classList.toggle("hidden", words.length === 0);
    dictionaryCount.textContent = numbers.format(words.length);
    dictionaryWords.innerHTML = words
      .map(
        (w, i) =>
          `<button type="button" data-remove-word="${i}" aria-label="${escapeHtml(fill(m.removeWordLabel, { word: w }))}" class="min-h-11 sm:min-h-9 px-3 rounded-full border border-zinc-300 dark:border-zinc-700 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 break-all">${escapeHtml(w)} ×</button>`,
      )
      .join("");
  }
  dictionaryWords.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-remove-word]");
    if (!btn) return;
    words = words.filter((_, i) => i !== Number(btn.dataset.removeWord));
    saveWords(words);
    drawWords();
    if (checkedOnce) run(false);
  });

  drawWords();
  updateCounter();
  setBusy(false);
}
