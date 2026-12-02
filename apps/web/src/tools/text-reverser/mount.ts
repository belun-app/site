import { graphemeLength } from "@belun/tool-engines/_graphemes";
import {
  type DecodeDoubts,
  type Script,
  TEXT_REVERSER_MODES,
  type TextReverserMode,
  type WordShare,
  isPalindrome,
  reverseText,
} from "@belun/tool-engines/text/text-reverser";
import { decodeTextFile } from "@belun/tool-engines/text/whitespace-remover";
import { announce, bindCopy, copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";
import { downloadBlob } from "./download";
import { mountPicture } from "./picture";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** Doubtful words named under a decoded text; the rest are counted. */
const MAX_DOUBT_WORDS = 8;
const MAX_DOUBT_CHARS = 40;

function isMode(value: string | undefined): value is TextReverserMode {
  return !!value && (TEXT_REVERSER_MODES as readonly string[]).includes(value);
}

export function mount(container: HTMLElement): void {
  const find = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const input = find<HTMLTextAreaElement>("[data-input]");
  const output = find<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const palindrome = find("[data-palindrome]");
  const decoded = find("[data-decoded]");
  const doubtNote = find("[data-doubts]");
  const alphabet = find<HTMLSelectElement>("[data-alphabet]");
  const modeRow = find("[data-modes]");
  const counts = find("[data-counts]");
  const fileNote = find("[data-file-note]");
  const fileInput = find<HTMLInputElement>("[data-file]");
  const perLine = find<HTMLInputElement>("[data-per-line]");
  const share = find<HTMLSelectElement>("[data-share]");
  const reshuffle = find("[data-reshuffle]");
  const keepPunctuation = find<HTMLInputElement>("[data-keep-punctuation]");
  const keepCase = find<HTMLInputElement>("[data-keep-case]");
  const modeBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-mode]")];
  const optionEls = [...container.querySelectorAll<HTMLElement>("[data-for]")];
  const prefer = container.dataset.script === "cyrillic" ? "cyrillic" : "latin";

  const first = modeBtns[0]?.dataset.mode;
  let mode: TextReverserMode = isMode(first) ? first : "letter";
  const glyphLabels = {
    copiedLabel: container.dataset.copiedLabel,
    failedLabel: container.dataset.copyFailedLabel,
  };
  let seed = 1;
  let readId = 0;

  const pictureEl = find("[data-picture]");
  const picture = pictureEl ? mountPicture(pictureEl, () => input.value) : null;

  function syncOptions() {
    for (const el of optionEls) {
      const inMode = el.dataset.for?.split(" ").includes(mode) ?? false;
      el.hidden = !inMode || (el === reshuffle && share?.value !== "random");
    }
  }

  /** On a phone the modes are one scrolling row: bring the button fully into view. */
  function reveal(btn: HTMLElement) {
    if (!modeRow || modeRow.scrollWidth <= modeRow.clientWidth) return;
    modeRow.scrollTo({ left: btn.offsetLeft - (modeRow.clientWidth - btn.offsetWidth) / 2 });
  }

  function setMode(m: TextReverserMode) {
    mode = m;
    for (const btn of modeBtns) {
      const active = btn.dataset.mode === m;
      if (active) reveal(btn);
      btn.classList.toggle("bg-zinc-900", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("dark:bg-zinc-100", active);
      btn.classList.toggle("dark:text-zinc-900", active);
      btn.classList.toggle("bg-zinc-100", !active);
      btn.classList.toggle("text-zinc-700", !active);
      btn.classList.toggle("dark:bg-zinc-800", !active);
      btn.classList.toggle("dark:text-zinc-300", !active);
      btn.setAttribute("aria-pressed", String(active));
    }
    syncOptions();
    updateText();
  }

  function updateText() {
    if (!input || !output) return;
    const result = reverseText(input.value, mode, {
      perLine: perLine?.checked,
      share: (share?.value ?? "all") as WordShare,
      seed,
      keepPunctuation: keepPunctuation?.checked,
      keepCase: keepCase?.checked,
      prefer,
      alphabet: (alphabet?.value || undefined) as Script | undefined,
    });
    output.value = result.output;
    if (palindrome) palindrome.hidden = !isPalindrome(input.value);
    if (decoded) {
      decoded.textContent = result.decoded ? (decoded.dataset[result.decoded] ?? "") : "";
    }
    showDoubts(result.doubts);
    updateCounts(input.value);
  }

  /** Letters the decoded text cannot tell apart: which ones, and in which words. */
  function showDoubts(doubts: DecodeDoubts | undefined) {
    if (!doubtNote) return;
    if (!doubts) {
      doubtNote.textContent = "";
      return;
    }
    const rest = doubts.words.length - MAX_DOUBT_WORDS;
    const more = (doubtNote.dataset.more ?? "").replace("{n}", formatInt(rest));
    const named = doubts.words
      .slice(0, MAX_DOUBT_WORDS)
      .map((w) => (w.length > MAX_DOUBT_CHARS ? `${w.slice(0, MAX_DOUBT_CHARS)}…` : w));
    const words = named.join(", ") + (rest > 0 ? ` ${more}` : "");
    const values: Record<string, string> = { pairs: doubts.pairs.join(", "), words };
    doubtNote.textContent = (doubtNote.dataset.template ?? "").replace(
      /\{(\w+)\}/g,
      (_, key) => values[key] ?? "",
    );
  }

  function updateCounts(text: string) {
    if (!counts) return;
    const values: Record<string, number> = {
      chars: graphemeLength(text),
      words: text.match(/\S+/g)?.filter((word) => /[\p{L}\p{N}]/u.test(word)).length ?? 0,
      lines: text === "" ? 0 : text.split("\n").length,
    };
    counts.textContent = (counts.dataset.template ?? "").replace(/\{(\w+)\}/g, (_, key) =>
      formatInt(values[key] ?? 0),
    );
  }

  function setInput(value: string) {
    if (!input) return;
    input.value = value;
    updateText();
    picture?.update();
  }

  function showFileNote(message: string) {
    if (!fileNote) return;
    fileNote.textContent = message;
    fileNote.hidden = message === "";
    if (message) announce(message);
  }

  async function openFile(file: File) {
    const id = ++readId;
    const label = (key: string) => fileNote?.dataset[key] ?? "";
    if (file.size > MAX_FILE_BYTES) return showFileNote(label("tooBig"));
    let text: string | undefined;
    try {
      text = decodeTextFile(new Uint8Array(await file.arrayBuffer()))?.text;
    } catch {
      if (id === readId) showFileNote(label("failed"));
      return;
    }
    if (id !== readId) return;
    if (text === undefined) return showFileNote(label("binary"));
    showFileNote("");
    setInput(text);
  }

  for (const btn of modeBtns) {
    btn.addEventListener("click", () => {
      if (isMode(btn.dataset.mode)) setMode(btn.dataset.mode);
    });
  }

  // Mode names in the page text switch the tool too: <a href="#text-reverser" data-set-mode="flip">.
  for (const link of document.querySelectorAll<HTMLElement>("[data-set-mode]")) {
    link.addEventListener("click", () => {
      if (isMode(link.dataset.setMode)) setMode(link.dataset.setMode);
    });
  }

  input.addEventListener("input", () => {
    readId++;
    showFileNote("");
    updateText();
    picture?.update();
  });

  for (const el of [perLine, keepPunctuation, keepCase, alphabet]) {
    el?.addEventListener("change", updateText);
  }
  share?.addEventListener("change", () => {
    syncOptions();
    updateText();
  });
  reshuffle?.addEventListener("click", () => {
    const before = output.value;
    // A short text may draw the same words again; a few more tries make the click visible.
    for (let i = 0; i < 20 && output.value === before; i++) {
      seed++;
      updateText();
    }
  });

  find("[data-clear]")?.addEventListener("click", () => {
    readId++;
    showFileNote("");
    setInput("");
    input.focus();
  });

  // Feeds the result back in, e.g. to reverse the word order of an upside-down line.
  find("[data-swap]")?.addEventListener("click", () => {
    if (!output.value) return;
    setInput(output.value);
    input.focus();
  });

  find("[data-open]")?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void openFile(file);
    fileInput.value = "";
  });

  const save = find("[data-save]");
  save?.addEventListener("click", () => {
    if (!output.value) return;
    downloadBlob(
      new Blob([output.value], { type: "text/plain;charset=utf-8" }),
      save.dataset.fileName ?? "text.txt",
    );
  });

  bindCopy(find<HTMLButtonElement>("[data-copy]"), () => output.value);

  // Letters in the reference tables: a click copies the glyph, the cell shows a tick for a moment.
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-copy-glyph]")) {
    btn.addEventListener("click", () => {
      const glyph = btn.dataset.copyGlyph;
      if (!glyph) return;
      void copyWithFeedback(btn, glyph, { relabel: false, ...glyphLabels }).then((ok) => {
        btn.textContent = ok ? "✓" : "×";
        setTimeout(() => {
          btn.textContent = glyph;
        }, 1000);
      });
    });
  }

  // Long letter tables start folded; a wide screen has the room for them.
  if (window.matchMedia("(min-width: 640px)").matches) {
    for (const el of document.querySelectorAll<HTMLDetailsElement>("[data-open-wide]")) {
      el.open = true;
    }
  }

  setMode(mode);
}
