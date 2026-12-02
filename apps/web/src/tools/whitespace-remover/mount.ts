import {
  DEFAULT_OPTIONS,
  INDENT_MODES,
  PRESETS,
  PRESETS_EN,
  canIndent,
  countFillers,
  decodeTextFile,
  findWhitespace,
  matchPreset,
  removeWhitespace,
  revealWhitespace,
  suggestMode,
} from "@belun/tool-engines/text/whitespace-remover";
import type {
  IndentMode,
  WhitespaceExtras,
  WhitespaceFindings,
  WhitespaceOptions,
} from "@belun/tool-engines/text/whitespace-remover";
import { announce, bindCopy, copyWithFeedback } from "../../lib/copy";
import { formatInt, formatPercent } from "../../lib/num";

type OptionKey = keyof WhitespaceOptions;

/** Largest file the page opens. A text of this size is cleaned in about a second. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Above this length the report waits for a pause in typing. */
const LIVE_REPORT_LIMIT = 100_000;

/** Rules that still mean something while every space is being removed. */
const WORKS_WITH_REMOVE_SPACES: readonly OptionKey[] = [
  "removeSpaces",
  "removeAllWhitespace",
  "normalizeUnicode",
  "removeFillers",
  "collapseBlankLines",
  "removeEmptyLines",
  "keepTabs",
];

/** Rules that a chosen one makes meaningless. */
const MADE_USELESS_BY: Partial<Record<OptionKey, readonly OptionKey[]>> = {
  keepTabs: ["collapseBlankLines", "tabsToSpaces", "joinHyphens"],
  singleLine: ["collapseBlankLines", "removeEmptyLines", "joinLines"],
};

/** Replacements the select names instead of holding. */
const REPLACEMENTS: Record<string, string> = { newline: "\n", tab: "\t" };

export interface WhitespaceTool {
  /** Put an example into the input and switch to its mode. */
  load(text: string, preset: string): void;
}

export function mount(container: HTMLElement): WhitespaceTool | undefined {
  const inputEl = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const outputEl = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!inputEl || !outputEl) return;
  const input: HTMLTextAreaElement = inputEl;
  const output: HTMLTextAreaElement = outputEl;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const toggles = container.querySelectorAll<HTMLInputElement>("[data-option]");
  const presetButtons = container.querySelectorAll<HTMLButtonElement>("[data-preset]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file]");
  const fileNote = get("data-file-note");
  const report = get("data-report");
  const reportItems = container.querySelectorAll<HTMLElement>("[data-found]");
  const reportEmpty = get("data-report-empty");
  const reveal = container.querySelector<HTMLDetailsElement>("[data-reveal]");
  const revealBox = get("data-reveal-box");
  const revealMore = get("data-reveal-more");
  const replaceSelect = container.querySelector<HTMLSelectElement>("[data-replace]");
  const replaceCustom = container.querySelector<HTMLInputElement>("[data-replace-custom]");
  const indentSelect = container.querySelector<HTMLSelectElement>("[data-indent]");
  const reuseBtn = container.querySelector<HTMLButtonElement>("[data-reuse]");
  const undoBtn = container.querySelector<HTMLButtonElement>("[data-undo]");
  const suggestion = get("data-suggest");
  const suggestionText = get("data-suggest-text");
  const suggestionBtn = container.querySelector<HTMLButtonElement>("[data-suggest-apply]");

  const english = container.dataset.presetSet === "en";
  const presets: Record<string, WhitespaceOptions> = english ? PRESETS_EN : PRESETS;

  const stats = {
    beforeChars: get("data-before-chars"),
    afterChars: get("data-after-chars"),
    removed: get("data-removed"),
    removedPercent: get("data-removed-percent"),
    beforeLines: get("data-before-lines"),
    afterLines: get("data-after-lines"),
    beforeWords: get("data-before-words"),
    afterWords: get("data-after-words"),
  };

  let objectUrl: string | null = null;
  let reportTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped by every read, edit and clear, so a slow file cannot overwrite newer text. */
  let readId = 0;
  /** The text before the last Clear, opened file, example or reused result. */
  let undoText: string | null = null;
  /** Whether a mode was picked by hand: after that the page stops suggesting one. */
  let modeChosen = false;

  function readOptions(): WhitespaceOptions {
    const options: WhitespaceOptions = { ...DEFAULT_OPTIONS };
    for (const toggle of toggles) {
      const key = toggle.dataset.option as OptionKey | undefined;
      if (key && key in options) options[key] = toggle.checked;
    }
    return options;
  }

  function readExtras(): WhitespaceExtras {
    const extras: WhitespaceExtras = {};
    const choice = replaceSelect?.value ?? "";
    const replacement =
      choice === "custom" ? (replaceCustom?.value ?? "") : (REPLACEMENTS[choice] ?? choice);
    // An empty custom field has nothing to put in yet, so the spaces stay.
    if (replacement !== "") extras.replaceWith = replacement;
    const indent = indentSelect?.value as IndentMode | undefined;
    if (indent && INDENT_MODES.includes(indent)) extras.indent = indent;
    return extras;
  }

  /** Rules the chosen ones make meaningless are greyed out while that lasts. */
  function syncToggleState(options: WhitespaceOptions) {
    for (const toggle of toggles) {
      const key = toggle.dataset.option as OptionKey;
      const disabled =
        key !== "removeAllWhitespace" &&
        ((options.removeAllWhitespace && key !== "removeFillers") ||
          (options.removeSpaces && !WORKS_WITH_REMOVE_SPACES.includes(key)) ||
          (Object.keys(MADE_USELESS_BY) as OptionKey[]).some(
            (by) => options[by] && MADE_USELESS_BY[by]?.includes(key),
          ));
      toggle.disabled = disabled;
      toggle.closest("label")?.classList.toggle("opacity-40", disabled);
    }
    setDisabled(replaceSelect, options.removeSpaces || options.removeAllWhitespace);
    setDisabled(replaceCustom, options.removeSpaces || options.removeAllWhitespace);
    if (replaceCustom) replaceCustom.hidden = replaceSelect?.value !== "custom";
    setDisabled(indentSelect, !canIndent(options));
    const active = matchPreset(options, presets);
    for (const btn of presetButtons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.preset === active));
    }
  }

  function setDisabled(el: HTMLSelectElement | HTMLInputElement | null, disabled: boolean) {
    if (!el) return;
    el.disabled = disabled;
    el.closest("label")?.classList.toggle("opacity-40", disabled);
  }

  function setText(el: HTMLElement | null, value: string) {
    if (el) el.textContent = value;
  }

  type FindingKey = keyof WhitespaceFindings | "fillers";

  function count(text: string): Partial<Record<FindingKey, number>> {
    return { ...findWhitespace(text), fillers: countFillers(text) };
  }

  /** Offer the mode that fits the pasted text while the default one is on. */
  function updateSuggestion() {
    if (!suggestion || !suggestionText || !suggestionBtn) return;
    const mode =
      modeChosen || matchPreset(readOptions(), presets) !== "extra"
        ? null
        : suggestMode(input.value);
    const message = mode ? (suggestion.dataset[mode] ?? "") : "";
    const label = container.querySelector(`[data-preset="${mode}"]`)?.textContent?.trim() ?? "";
    suggestion.hidden = message === "" || label === "";
    if (suggestion.hidden) return;
    setText(suggestionText, message);
    setText(suggestionBtn, (suggestionBtn.dataset.label ?? "").replace("{mode}", label));
    suggestionBtn.dataset.mode = mode ?? "";
  }

  function updateReport() {
    updateSuggestion();
    if (!report) return;
    report.hidden = input.value === "";
    if (report.hidden) return;
    const found = count(input.value);
    const left = report.querySelector("[data-left-count]") ? count(output.value) : null;
    let any = false;
    for (const item of reportItems) {
      const key = item.dataset.found as FindingKey;
      const n = found[key] ?? 0;
      item.hidden = n === 0;
      if (n > 0) any = true;
      setText(item.querySelector<HTMLElement>("[data-found-count]"), formatInt(n));
      if (left)
        setText(item.querySelector<HTMLElement>("[data-left-count]"), formatInt(left[key] ?? 0));
    }
    if (reportEmpty) reportEmpty.hidden = any;
    updateReveal();
  }

  function updateReveal() {
    if (!reveal?.open || !revealBox) return;
    const { segments, truncated } = revealWhitespace(input.value, undefined, english);
    revealBox.replaceChildren(
      ...segments.map(({ kind, mark }) => {
        if (kind === "text") return document.createTextNode(mark);
        const el = document.createElement("span");
        el.dataset.kind = kind;
        if (kind !== "space" && kind !== "newline") el.dataset.flagged = "";
        el.textContent = mark;
        return el;
      }),
    );
    if (revealMore) revealMore.hidden = !truncated;
  }

  function update() {
    const options = readOptions();
    syncToggleState(options);

    const result = removeWhitespace(input.value, options, readExtras());
    output.value = result.text;

    setText(stats.beforeChars, formatInt(result.before.characters));
    setText(stats.afterChars, formatInt(result.after.characters));
    setText(stats.removed, formatInt(result.removed));
    setText(stats.removedPercent, formatPercent(result.removedPercent));
    setText(stats.beforeLines, formatInt(result.before.lines));
    setText(stats.afterLines, formatInt(result.after.lines));
    setText(stats.beforeWords, formatInt(result.before.words));
    setText(stats.afterWords, formatInt(result.after.words));

    if (downloadLink) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(new Blob([result.text], { type: "text/plain" }));
      downloadLink.href = objectUrl;
    }
    clearTimeout(reportTimer);
    if (input.value.length > LIVE_REPORT_LIMIT) reportTimer = setTimeout(updateReport, 300);
    else updateReport();
  }

  function setUndo(text: string | null) {
    undoText = text;
    if (undoBtn) undoBtn.hidden = text === null;
  }

  /** Replace the input from a button: the old text can be brought back. */
  function replaceInput(text: string) {
    readId++;
    setUndo(input.value !== "" && input.value !== text ? input.value : null);
    input.value = text;
  }

  function applyPreset(name: string) {
    const preset = presets[name];
    if (!preset) return;
    for (const toggle of toggles) {
      const key = toggle.dataset.option as OptionKey;
      if (key in preset) toggle.checked = preset[key];
    }
  }

  /** The mode goes into the address, so a page with it can be bookmarked. */
  function rememberMode(name: string) {
    if (!english) return;
    const { pathname, search } = window.location;
    const hash = name === "extra" ? "" : `#mode=${name}`;
    window.history.replaceState(window.history.state, "", `${pathname}${search}${hash}`);
  }

  /** The name of the opened file, or why it was refused. */
  function showFileNote(message: string, refused = false) {
    if (!fileNote) return;
    fileNote.toggleAttribute("data-refused", refused);
    fileNote.textContent = message;
    fileNote.hidden = message === "";
    if (message) announce(message);
  }

  async function openFile(file: File) {
    const id = ++readId;
    const label = (key: string) => fileNote?.dataset[key] ?? "";
    if (file.size > MAX_FILE_BYTES) return showFileNote(label("tooBig"), true);
    let decoded: ReturnType<typeof decodeTextFile> = null;
    try {
      decoded = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
    } catch {
      if (id === readId) showFileNote(label("failed"), true);
      return;
    }
    if (id !== readId) return;
    if (!decoded) return showFileNote(label("binary"), true);
    replaceInput(decoded.text);
    showFileNote(
      decoded.encoding === "utf-8" ? file.name : `${file.name} (${decoded.encoding.toUpperCase()})`,
    );
    update();
  }

  input.addEventListener("input", () => {
    readId++;
    setUndo(null);
    showFileNote("");
    update();
  });
  for (const toggle of toggles) {
    toggle.addEventListener("change", update);
  }
  for (const btn of presetButtons) {
    btn.addEventListener("click", () => {
      const name = btn.dataset.preset ?? "";
      if (!(name in presets)) return;
      modeChosen = true;
      applyPreset(name);
      rememberMode(name);
      update();
    });
  }

  for (const el of [replaceSelect, indentSelect]) el?.addEventListener("change", update);
  replaceSelect?.addEventListener("change", () => {
    if (replaceSelect.value === "custom") replaceCustom?.focus();
  });
  replaceCustom?.addEventListener("input", update);

  suggestionBtn?.addEventListener("click", () => {
    const name = suggestionBtn.dataset.mode ?? "";
    if (!(name in presets)) return;
    applyPreset(name);
    rememberMode(name);
    update();
    // The button is gone now; the result is what the reader came for.
    output.focus();
  });

  reuseBtn?.addEventListener("click", () => {
    if (output.value === "" || output.value === input.value) return;
    replaceInput(output.value);
    showFileNote("");
    update();
  });

  undoBtn?.addEventListener("click", () => {
    if (undoText === null) return;
    readId++;
    input.value = undoText;
    setUndo(null);
    showFileNote("");
    update();
    input.focus();
  });

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void openFile(file);
    // The same file can be opened again after an edit.
    fileInput.value = "";
  });
  if (fileInput) {
    input.addEventListener("dragover", (e) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    });
    input.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      void openFile(file);
    });
  }

  reveal?.addEventListener("toggle", updateReveal);

  clearBtn?.addEventListener("click", () => {
    replaceInput("");
    showFileNote("");
    update();
    input.focus();
  });

  bindCopy(copyBtn, () => output.value);

  const fromAddress = /^#mode=([a-z]+)$/.exec(window.location.hash)?.[1];
  if (english && fromAddress && fromAddress in presets) {
    modeChosen = true;
    applyPreset(fromAddress);
  }

  update();

  return {
    load(text, preset) {
      if (!(preset in presets)) return;
      modeChosen = true;
      if (replaceSelect) replaceSelect.value = "";
      if (indentSelect) indentSelect.value = "";
      applyPreset(preset);
      rememberMode(preset);
      replaceInput(text);
      showFileNote("");
      update();
      container.scrollIntoView({ block: "start" });
      input.focus({ preventScroll: true });
    },
  };
}

/** "Try it" buttons of the examples: `data-try` is the mode, `data-try-text` the encoded text. */
export function mountExamples(root: HTMLElement, tool: WhitespaceTool): void {
  root.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLButtonElement>("[data-try]");
    if (!btn) return;
    tool.load(decodeURIComponent(btn.dataset.tryText ?? ""), btn.dataset.try ?? "");
  });
}

/** Copy buttons of the space-character table: `data-copy-cp` holds the code point in hex. */
export function mountCharacterTable(table: HTMLElement): void {
  table.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLButtonElement>("[data-copy-cp]");
    if (!btn) return;
    const cp = Number.parseInt(btn.dataset.copyCp ?? "", 16);
    if (Number.isFinite(cp)) void copyWithFeedback(btn, String.fromCodePoint(cp));
  });
}
