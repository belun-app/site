/**
 * Opening a .docx or a plain-text file in the counter, by the button or by dropping it.
 * The file is read in the browser. Word documents go through the parser of the Word to PDF
 * tool, loaded only when one is opened.
 */
import { countWordsIn, decodeTextBytes } from "@belun/tool-engines/text/word-counter";
import { formatInt, pageLang } from "../../lib/num";

const MAX_BYTES = 30 * 1024 * 1024;

const inflate = async (data: Uint8Array): Promise<Uint8Array> => {
  const stream = new Blob([data as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

type Problem = "big" | "format" | "broken" | "empty";
interface Opened {
  text: string;
  /** Paragraphs of a Word document. */
  paragraphs?: number;
  /** Its footnotes and endnotes, kept out of the text. */
  notes?: string;
}

const startsWith = (b: Uint8Array, ...sig: number[]) => sig.every((v, i) => b[i] === v);

async function readFile(file: File): Promise<Opened | Problem> {
  if (file.size > MAX_BYTES) return "big";
  const bytes = new Uint8Array(await file.arrayBuffer());
  // %PDF, the old binary .doc, RTF: not plain text.
  if (
    startsWith(bytes, 0x25, 0x50, 0x44, 0x46) ||
    startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0) ||
    startsWith(bytes, 0x7b, 0x5c, 0x72, 0x74, 0x66)
  ) {
    return "format";
  }
  if (startsWith(bytes, 0x50, 0x4b)) {
    if (!/\.docx$/i.test(file.name)) return "format";
    const { docxText, readDocx } = await import("@belun/tool-engines/pdf/word-to-pdf");
    const read = await readDocx(bytes, inflate);
    if (!read.ok) return read.error === "blank" ? "empty" : "broken";
    return docxText(read.doc);
  }
  const fallback = pageLang() === "ru" ? "windows-1251" : "windows-1252";
  const text = decodeTextBytes(bytes, fallback).replace(/^﻿/, "");
  // A picture or a program opened by mistake.
  if (text.includes("\u0000")) return "format";
  return text.trim() ? { text } : "empty";
}

export interface FileControl {
  /** Hides the message about the opened file (the text has been edited since). */
  clear(): void;
}

export function mountFile(
  container: HTMLElement,
  getText: () => string,
  setText: (text: string) => void,
): FileControl {
  const button = container.querySelector<HTMLButtonElement>("[data-open-file]");
  const input = container.querySelector<HTMLInputElement>("[data-file-input]");
  const box = container.querySelector<HTMLElement>("[data-file-status]");
  const message = container.querySelector<HTMLElement>("[data-file-message]");
  const undo = container.querySelector<HTMLButtonElement>("[data-file-undo]");
  const addNotes = container.querySelector<HTMLButtonElement>("[data-file-notes]");
  if (!button || !input || !box || !message || !undo) return { clear() {} };

  let before = "";
  let notes = "";
  let opening = 0;

  const clear = () => {
    opening++;
    box.hidden = true;
  };
  const say = (template: string | undefined, vars: Record<string, string>, canUndo: boolean) => {
    message.textContent = (template ?? "").replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
    undo.hidden = !canUndo;
    if (addNotes) addNotes.hidden = true;
    box.hidden = false;
  };

  async function open(file: File) {
    const turn = ++opening;
    let result: Opened | Problem;
    try {
      result = await readFile(file);
    } catch {
      result = "broken";
    }
    if (turn !== opening || !box) return;
    const vars = { name: file.name };
    if (typeof result === "string") {
      say(box.dataset[result], vars, false);
      return;
    }
    before = getText();
    setText(result.text);
    notes = result.notes ?? "";
    const { openedText, openedWord, openedNotes } = box.dataset;
    say(
      result.paragraphs === undefined ? openedText : notes ? openedNotes : openedWord,
      {
        ...vars,
        paragraphs: formatInt(result.paragraphs ?? 0),
        notes: formatInt(countWordsIn(notes)),
      },
      before.trim() !== "",
    );
    if (addNotes) addNotes.hidden = notes === "";
  }

  button.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    // The same file can be opened again after it was edited.
    input.value = "";
    if (file) void open(file);
  });
  addNotes?.addEventListener("click", () => {
    setText(`${getText().trimEnd()}\n\n${notes}`);
    addNotes.hidden = true;
  });
  undo.addEventListener("click", () => {
    setText(before);
    clear();
  });
  const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
  container.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
  });
  container.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const file = e.dataTransfer?.files[0];
    if (file) void open(file);
  });
  return { clear };
}
