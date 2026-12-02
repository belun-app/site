import {
  type NoteStats,
  noteFilename,
  noteStats,
} from "@belun/tool-engines/utility/online-notepad";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const STORAGE_KEY = "belun:online-notepad"; // legacy plain-text notes
const STORAGE_KEY_HTML = "belun:online-notepad:v2"; // rich-text (HTML) notes
const SAVE_DEBOUNCE_MS = 400;

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function lsRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function mount(container: HTMLElement): void {
  const editor = container.querySelector<HTMLElement>("[data-note]");
  const saveStatus = container.querySelector<HTMLElement>("[data-save-status]");
  const btnDownload = container.querySelector<HTMLButtonElement>("[data-download]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-copy]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-clear]");
  const cmdButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-cmd]"));

  if (!editor) return;

  const statEls: Record<keyof NoteStats, HTMLElement | null> = {
    words: container.querySelector<HTMLElement>("[data-words]"),
    characters: container.querySelector<HTMLElement>("[data-chars]"),
    charactersNoSpaces: container.querySelector<HTMLElement>("[data-chars-no-spaces]"),
    lines: container.querySelector<HTMLElement>("[data-lines]"),
  };

  const savedLabel = saveStatus?.dataset.savedLabel ?? "Saved";
  const savingLabel = saveStatus?.dataset.savingLabel ?? "Saving…";
  const unavailableLabel = saveStatus?.dataset.unavailableLabel ?? "Autosave unavailable";

  const editorText = () => editor.innerText ?? editor.textContent ?? "";

  function updateEmpty() {
    editor.dataset.empty = String(editorText().trim() === "");
  }

  function renderStats() {
    const stats = noteStats(editorText());
    if (statEls.words) statEls.words.textContent = formatInt(stats.words);
    if (statEls.characters) statEls.characters.textContent = formatInt(stats.characters);
    if (statEls.charactersNoSpaces)
      statEls.charactersNoSpaces.textContent = formatInt(stats.charactersNoSpaces);
    if (statEls.lines) statEls.lines.textContent = formatInt(stats.lines);
  }

  function setStatus(label: string) {
    if (saveStatus) saveStatus.textContent = label;
  }

  let saveTimer: number | null = null;
  function scheduleSave() {
    setStatus(savingLabel);
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const ok = lsSet(STORAGE_KEY_HTML, editor.innerHTML);
      setStatus(ok ? savedLabel : unavailableLabel);
      saveTimer = null;
    }, SAVE_DEBOUNCE_MS);
  }

  function onChanged() {
    renderStats();
    updateEmpty();
    scheduleSave();
  }

  // ── Formatting toolbar ──
  // execCommand is deprecated but remains the lightest cross-browser way to do
  // basic rich-text editing with zero dependencies. Browsers also handle the
  // Ctrl+B / Ctrl+I / Ctrl+U shortcuts natively inside contenteditable.
  function refreshActive() {
    const sel = document.getSelection();
    const inside = Boolean(sel?.anchorNode && editor.contains(sel.anchorNode));
    for (const btn of cmdButtons) {
      const cmd = btn.dataset.cmd ?? "";
      let active = false;
      if (inside) {
        try {
          active = document.queryCommandState(cmd);
        } catch {
          active = false;
        }
      }
      btn.classList.toggle("bg-zinc-200", active);
      btn.classList.toggle("dark:bg-zinc-700", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  for (const btn of cmdButtons) {
    // Keep the editor's selection when a toolbar button is clicked.
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => {
      const cmd = btn.dataset.cmd;
      if (!cmd) return;
      editor.focus();
      try {
        document.execCommand(cmd, false);
      } catch {
        // command unsupported — ignore
      }
      refreshActive();
      onChanged();
    });
  }

  document.addEventListener("selectionchange", refreshActive);
  editor.addEventListener("input", onChanged);
  editor.addEventListener("keyup", refreshActive);

  // Paste as plain text to keep the note clean and its stored HTML small.
  editor.addEventListener("paste", (e) => {
    e.preventDefault();
    const text = e.clipboardData?.getData("text/plain") ?? "";
    try {
      document.execCommand("insertText", false, text);
    } catch {
      // ignore
    }
  });

  btnDownload?.addEventListener("click", () => {
    const text = editorText();
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = noteFilename(text);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  btnCopy?.addEventListener("click", async () => {
    const text = editorText();
    if (!text.trim()) return;
    await copyWithFeedback(btnCopy, text);
  });

  btnClear?.addEventListener("click", () => {
    const confirmText = btnClear.dataset.confirm ?? "Clear the note? This cannot be undone.";
    if (editorText().trim() && !window.confirm(confirmText)) return;
    editor.innerHTML = "";
    lsSet(STORAGE_KEY_HTML, "");
    setStatus(savedLabel);
    renderStats();
    updateEmpty();
    editor.focus();
  });

  // ── Restore (migrate legacy plain-text notes to HTML on first load) ──
  const savedHtml = lsGet(STORAGE_KEY_HTML);
  if (savedHtml !== null) {
    editor.innerHTML = savedHtml;
  } else {
    const legacy = lsGet(STORAGE_KEY);
    if (legacy) {
      editor.innerText = legacy; // preserves line breaks as it becomes HTML
      lsSet(STORAGE_KEY_HTML, editor.innerHTML);
      lsRemove(STORAGE_KEY);
    }
  }
  renderStats();
  updateEmpty();
  setStatus(savedLabel);
}
