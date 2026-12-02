import {
  type XmlFormatResult,
  type XmlIndent,
  type XmlIssue,
  decodeXmlBytes,
  describeXmlIssue,
  encodeXmlText,
  formatXML,
  minifyXML,
  xmlErrorExcerpt,
} from "@belun/tool-engines/dev/xml-formatter";
import { bindCopy } from "../../lib/copy";
import { pageLang } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { ERROR_TEMPLATES, type Lang, SAMPLE, UI } from "./strings";

/** Above this many characters, live re-formatting waits for a pause in typing. */
const DEBOUNCE_FROM = 100_000;
/** Above this many characters, typing only marks the output stale; the buttons format it. */
const LIVE_LIMIT = 2_000_000;

const OK_CLASS =
  "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50";
const ERR_CLASS =
  "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50";
const NOTE_CLASS =
  "text-xs px-3 py-2 rounded-lg text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800";

const SELECTORS = {
  input: "[data-input]",
  output: "[data-output]",
  status: "[data-status]",
  warnBox: "[data-warnings]",
  note: "[data-note]",
  errorBox: "[data-error]",
  excerpt: "[data-error-excerpt]",
  btnGoto: "[data-btn-goto]",
  btnFormat: "[data-btn-format]",
  btnMinify: "[data-btn-minify]",
  btnCopy: "[data-btn-copy]",
  btnDownload: "[data-btn-download]",
  btnOpen: "[data-btn-open]",
  fileInput: "[data-file]",
  btnSample: "[data-btn-sample]",
  btnClear: "[data-btn-clear]",
  indentSel: "[data-indent]",
} as const;

interface Els {
  input: HTMLTextAreaElement;
  output: HTMLPreElement;
  status: HTMLElement;
  warnBox: HTMLElement;
  note: HTMLElement;
  errorBox: HTMLElement;
  excerpt: HTMLPreElement;
  btnGoto: HTMLButtonElement;
  btnFormat: HTMLButtonElement;
  btnMinify: HTMLButtonElement;
  btnCopy: HTMLButtonElement;
  btnDownload: HTMLButtonElement;
  btnOpen: HTMLButtonElement;
  fileInput: HTMLInputElement;
  btnSample: HTMLButtonElement;
  btnClear: HTMLButtonElement;
  indentSel: HTMLSelectElement;
}

/** All elements of the tool, or null when the markup lacks one. */
function findElements(container: HTMLElement): Els | null {
  const found: Record<string, HTMLElement> = {};
  for (const [key, sel] of Object.entries(SELECTORS)) {
    const el = container.querySelector<HTMLElement>(sel);
    if (!el) return null;
    found[key] = el;
  }
  return found as unknown as Els;
}

export function mount(container: HTMLElement): void {
  const els = findElements(container);
  if (!els) return;
  const {
    input,
    output,
    status,
    warnBox,
    note,
    errorBox,
    excerpt,
    btnGoto,
    btnFormat,
    btnMinify,
    btnCopy,
    btnDownload,
    btnOpen,
    fileInput,
    btnSample,
    btnClear,
    indentSel,
  } = els;

  const lang: Lang = pageLang() === "ru" ? "ru" : "en";
  const t = UI[lang];
  const templates = ERROR_TEMPLATES[lang];
  let mode: "format" | "minify" = "format";
  let fileName = "";
  let fileBom = false;
  let lastError: XmlIssue | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const indent = (): XmlIndent =>
    indentSel.value === "tab" ? "tab" : Number.parseInt(indentSel.value, 10) || 2;

  const message = (issue: XmlIssue) =>
    `${t.position(issue.line, issue.column)}: ${describeXmlIssue(issue, templates)}`;

  function setNote(text: string) {
    note.textContent = text;
    note.hidden = text === "";
    note.className = text ? NOTE_CLASS : "";
  }

  function setOutput(text: string) {
    output.textContent = text;
    btnDownload.disabled = text === "";
    btnCopy.disabled = text === "";
  }

  function clearAll() {
    status.textContent = "";
    status.className = "";
    warnBox.hidden = true;
    warnBox.textContent = "";
    errorBox.hidden = true;
    lastError = null;
    setOutput("");
  }

  function showResult(r: XmlFormatResult) {
    if (r.error) {
      lastError = r.error;
      status.className = ERR_CLASS;
      status.textContent = `✕ ${message(r.error)}`;
      excerpt.textContent = xmlErrorExcerpt(input.value, r.error);
      errorBox.hidden = false;
      // No stale document next to the message about this one.
      setOutput("");
    } else {
      lastError = null;
      errorBox.hidden = true;
      status.className = OK_CLASS;
      const count = countOf(r.elements, t.elementForms, 0);
      status.textContent =
        t.ok(r.root ?? "", count) + (mode === "minify" ? ` · ${t.minified}` : "");
      setOutput(r.formatted ?? "");
    }
    warnBox.hidden = r.warnings.length === 0;
    warnBox.textContent = r.warnings.map((w) => `${t.warning} ${message(w)}`).join("\n");
  }

  function render() {
    clearTimeout(timer);
    const text = input.value;
    if (!text.trim()) {
      clearAll();
      return;
    }
    let r: XmlFormatResult;
    try {
      r = mode === "minify" ? minifyXML(text) : formatXML(text, indent());
    } catch {
      // Out of memory or a string past the engine's limit: say so instead of a stale status.
      clearAll();
      status.className = ERR_CLASS;
      status.textContent = `✕ ${t.failed}`;
      return;
    }
    showResult(r);
  }

  function scheduleRender() {
    clearTimeout(timer);
    const len = input.value.length;
    if (len > LIVE_LIMIT) {
      clearAll();
      status.className = NOTE_CLASS;
      status.textContent = t.large;
      return;
    }
    if (len > DEBOUNCE_FROM) timer = setTimeout(render, 400);
    else render();
  }

  /** On a phone the output is below the input: bring it into view after a button press. */
  function revealOutput() {
    const target = lastError ? status : output;
    const box = target.getBoundingClientRect();
    if (box.top > window.innerHeight - 80 || box.bottom < 0) {
      target.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  btnFormat.addEventListener("click", () => {
    mode = "format";
    render();
    if (input.value.trim()) revealOutput();
  });

  btnMinify.addEventListener("click", () => {
    mode = "minify";
    render();
    if (input.value.trim()) revealOutput();
  });

  indentSel.addEventListener("change", () => {
    mode = "format";
    render();
  });

  input.addEventListener("input", scheduleRender);

  btnGoto.addEventListener("click", () => {
    if (!lastError) return;
    const at = lastError.offset;
    input.focus();
    input.setSelectionRange(at, Math.min(input.value.length, at + 1));
    // Scroll the field so the selected line is visible.
    const lineHeight = Number.parseFloat(getComputedStyle(input).lineHeight) || 20;
    input.scrollTop = Math.max(0, (lastError.line - 3) * lineHeight);
  });

  bindCopy(btnCopy, () => output.textContent ?? "");

  btnDownload.addEventListener("click", () => {
    const text = output.textContent ?? "";
    if (!text) return;
    const enc = encodeXmlText(text, fileBom);
    const blob = new Blob([enc.bytes as Uint8Array<ArrayBuffer>], { type: "application/xml" });
    const a = document.createElement("a");
    const base = fileName ? fileName.replace(/\.[^.]+$/, "") : "document";
    const ext = fileName ? (/\.[^.]+$/.exec(fileName)?.[0] ?? ".xml") : ".xml";
    a.href = URL.createObjectURL(blob);
    a.download = `${base}${mode === "minify" ? ".min" : ".formatted"}${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setNote(
      enc.switchedToUtf8
        ? (enc.unencodable ? t.savedUnencodable : t.savedUtf8)(fileEncodingLabel(text))
        : enc.replaced > 0
          ? t.savedRefs(enc.encoding, enc.replaced)
          : t.saved(enc.encoding),
    );
  });

  function fileEncodingLabel(text: string): string {
    return /encoding\s*=\s*["']([^"']+)/.exec(text.slice(0, 300))?.[1] ?? "?";
  }

  async function loadFile(file: File) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const d = decodeXmlBytes(bytes);
      fileName = file.name;
      fileBom = d.bom && d.encoding === "utf-8";
      input.value = d.text;
      setNote(`${t.opened(file.name, d.encoding)}${d.badBytes ? ` ${t.badBytes}` : ""}`);
      mode = "format";
      render();
    } catch {
      setNote(t.fileError);
    }
  }

  btnOpen.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file);
    fileInput.value = "";
  });
  input.addEventListener("dragover", (e) => e.preventDefault());
  input.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    void loadFile(file);
  });

  btnSample.addEventListener("click", () => {
    input.value = SAMPLE[lang];
    fileName = "";
    fileBom = false;
    setNote("");
    mode = "format";
    render();
  });

  btnClear.addEventListener("click", () => {
    input.value = "";
    fileName = "";
    fileBom = false;
    setNote("");
    clearAll();
    input.focus();
  });

  setOutput("");
  if (input.value.trim()) render();
}
