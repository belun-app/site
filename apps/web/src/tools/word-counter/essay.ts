/**
 * "Essay count": words without the parts a limit leaves out, with the list of what was left
 * out. Optional: a page without the markup gets a no-op.
 */
import {
  ESSAY_KINDS,
  type EssayCount,
  type EssayKind,
  type EssayPiece,
  countEssayWords,
} from "@belun/tool-engines/text/word-counter";
import { formatInt } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { selectInText } from "./select";
import { lsGetJson, lsSetJson } from "./store";

const KEY = "belun:word-counter:essay";
/** Rows drawn at a time. */
const PAGE = 50;
const TEXT_MAX = 110;

export interface EssayControl {
  /** Words left by the last count. */
  words(): number;
  /** Counts a text and draws the result. */
  update(text: string): void;
}

export function mountEssay(
  container: HTMLElement,
  textarea: HTMLTextAreaElement,
  onChange: () => void,
): EssayControl | null {
  const box = container.querySelector<HTMLElement>("[data-essay]");
  const out = box?.querySelector<HTMLElement>("[data-essay-words]");
  const note = box?.querySelector<HTMLElement>("[data-essay-note]");
  const list = box?.querySelector<HTMLDetailsElement>("[data-essay-list]");
  const listCount = box?.querySelector<HTMLElement>("[data-essay-list-count]");
  const rows = box?.querySelector<HTMLTableSectionElement>("[data-essay-rows]");
  const more = box?.querySelector<HTMLButtonElement>("[data-essay-more]");
  if (!box || !out || !note || !list || !listCount || !rows || !more) return null;
  const ds = box.dataset;
  const kinds = [...box.querySelectorAll<HTMLInputElement>("[data-essay-skip]")];
  const hyphens = box.querySelector<HTMLInputElement>("[data-essay-hyphens]");
  const dashes = box.querySelector<HTMLInputElement>("[data-essay-dashes]");
  const all = [...kinds, ...(hyphens ? [hyphens] : []), ...(dashes ? [dashes] : [])];

  const isKind = (v: string | undefined): v is EssayKind =>
    (ESSAY_KINDS as readonly string[]).includes(v ?? "");
  const nameOf = (kind: EssayKind) =>
    kinds
      .find((k) => k.dataset.essaySkip === kind)
      ?.closest("label")
      ?.textContent?.trim()
      .toLowerCase() ?? kind;

  let last: EssayCount = { total: 0, words: 0, pieces: [], added: 0 };
  let text = "";
  let shown = PAGE;

  const id = (el: HTMLInputElement) =>
    el.dataset.essaySkip ?? (el === hyphens ? "hyphens" : "dashes");
  const saved = lsGetJson(KEY);
  if (saved && typeof saved === "object") {
    for (const el of all) {
      const v = (saved as Record<string, unknown>)[id(el)];
      if (typeof v === "boolean") el.checked = v;
    }
  }

  function drawRows() {
    if (!rows || !more || !list?.open) return;
    rows.replaceChildren();
    for (const p of last.pieces.slice(0, shown)) rows.append(row(p));
    const left = last.pieces.length - Math.min(shown, last.pieces.length);
    more.hidden = left === 0;
    more.textContent = (ds.more ?? "{n}").replace("{n}", formatInt(Math.min(PAGE, left)));
  }

  function row(p: EssayPiece): HTMLTableRowElement {
    const tr = document.createElement("tr");
    tr.className = "border-t border-zinc-200 dark:border-zinc-800";
    const kind = tr.insertCell();
    kind.className = "py-1.5 pr-3 align-top";
    kind.textContent = nameOf(p.kind);
    const n = tr.insertCell();
    n.className = "py-1.5 pr-3 align-top tabular-nums";
    n.textContent = formatInt(p.words);
    const cell = tr.insertCell();
    cell.className = "py-1.5 align-top break-words min-w-0";
    const piece = text.slice(p.start, p.end).replace(/\s+/g, " ").trim();
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "text-left underline decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:decoration-current py-1";
    btn.textContent =
      piece.length > TEXT_MAX ? `${piece.slice(0, TEXT_MAX - 3).trimEnd()}…` : piece;
    btn.addEventListener("click", () => selectInText(textarea, p.start, p.end));
    cell.append(btn);
    return tr;
  }

  function draw() {
    if (!out || !note || !list || !listCount) return;
    out.textContent = formatInt(last.words);
    const parts: string[] = [];
    for (const kind of ESSAY_KINDS) {
      const own = last.pieces.filter((p) => p.kind === kind);
      if (!own.length) continue;
      const sum = own.reduce((a, p) => a + p.words, 0);
      parts.push(`${nameOf(kind)} ${formatInt(sum)}`);
    }
    const removed = last.pieces.reduce((a, p) => a + p.words, 0);
    let line = "";
    if (!last.total) line = ds.empty ?? "";
    else if (!removed) line = ds.none ?? "";
    else
      line = (ds.skipped ?? "")
        .replace("{count}", countOf(removed, ds.formsWords))
        .replace("{list}", () => parts.join(", "));
    if (last.added) line += ` ${(ds.added ?? "").replace("{count}", formatInt(last.added))}`;
    note.textContent = line;
    list.hidden = last.pieces.length === 0;
    listCount.textContent = formatInt(last.pieces.length);
    drawRows();
  }

  function update(value: string) {
    text = value;
    last = countEssayWords(value, {
      skip: kinds
        .filter((k) => k.checked)
        .map((k) => k.dataset.essaySkip)
        .filter(isKind),
      splitHyphens: hyphens?.checked,
      splitDashes: dashes?.checked,
    });
    draw();
  }

  for (const el of all) {
    el.addEventListener("change", () => {
      lsSetJson(KEY, Object.fromEntries(all.map((e) => [id(e), e.checked])));
      shown = PAGE;
      update(textarea.value);
      onChange();
    });
  }
  list.addEventListener("toggle", drawRows);
  more.addEventListener("click", () => {
    shown += PAGE;
    drawRows();
  });
  return { words: () => last.words, update };
}
