import type {
  ConvertError,
  ConvertOptions,
  ConvertResult,
  OcrPage,
} from "@belun/tool-engines/pdf/pdf-to-word";
import { formatBytes } from "../../lib/bytes";
import { canInflate } from "../../lib/inflate";
import { formatInt } from "../../lib/num";
import { countOf, plural } from "../../lib/plural";

type Engine = typeof import("./engine");

let engine: Engine | null = null;
let loading: Promise<Engine> | null = null;

/** The converter itself, a separate file: the page is usable before it arrives. */
function loadEngine(): Promise<Engine> {
  loading ??= import("./engine").then(
    (m) => {
      engine = m;
      return m;
    },
    (err) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) =>
    key in values ? String(values[key]) : m,
  );
}

/** 1, 2, 3, 7 → "1–3, 7". */
function pageList(pages: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < pages.length; ) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    parts.push(j > i + 1 ? `${pages[i]}–${pages[j]}` : pages.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return parts.join(", ");
}

interface Item {
  file: File;
  password: string;
  ocr: Map<number, OcrPage | string>;
  result: ConvertResult | null;
  url: string;
  el: HTMLElement;
}

const MAX_FILES = 50;
const PREVIEW_CHARS = 6000;

export function mount(container: HTMLElement): void {
  const q = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const dropZone = q<HTMLElement>("[data-drop-zone]");
  const fileInput = q<HTMLInputElement>("[data-file-input]");
  const list = q<HTMLElement>("[data-list]");
  const template = q<HTMLTemplateElement>("[data-item-template]");
  const statusEl = q<HTMLElement>("[data-status]");
  const actions = q<HTMLElement>("[data-actions]");
  const zipBtn = q<HTMLButtonElement>("[data-download-all]");
  const clearBtn = q<HTMLButtonElement>("[data-clear]");
  const optionsEl = q<HTMLFormElement>("[data-options]");
  const modeEl = q<HTMLSelectElement>("[data-mode]");
  const pagesEl = q<HTMLInputElement>("[data-pages]");
  const imagesEl = q<HTMLInputElement>("[data-images]");
  const runningEl = q<HTMLSelectElement>("[data-running]");
  const breaksEl = q<HTMLSelectElement>("[data-breaks]");
  const hyphenEl = q<HTMLInputElement>("[data-dehyphenate]");
  if (!dropZone || !fileInput || !list || !template) return;

  const d = container.dataset;
  const t = {
    notPdf: d.labelNotPdf ?? "{name} is not a PDF.",
    tooMany: d.labelTooMany ?? "Only the first {n} files were added.",
    waiting: d.labelWaiting ?? "Waiting…",
    reading: d.labelReading ?? "Converting page {n} of {total}…",
    building: d.labelBuilding ?? "Building the Word file…",
    errors: {
      empty: d.labelErrorEmpty ?? "The file is empty.",
      "not-pdf": d.labelErrorNotPdf ?? "This file is not a PDF.",
      corrupt: d.labelErrorCorrupt ?? "The PDF looks damaged.",
      password: d.labelErrorPassword ?? "This PDF needs a password to open.",
      "wrong-password": d.labelErrorWrongPassword ?? "That password does not open this PDF.",
      encrypted: d.labelErrorEncrypted ?? "This PDF uses an unsupported encryption.",
      "no-pages": d.labelErrorNoPages ?? "No pages found in this PDF.",
      range: d.labelErrorRange ?? "Use page numbers and ranges such as 1-3, 5 (1 to {total}).",
      "no-text": d.labelErrorNoText ?? "Nothing to convert on the selected pages.",
      unreadable: d.labelErrorUnreadable ?? "This PDF could not be read.",
    } as Record<ConvertError, string>,
    pages: d.labelPages ?? "page|pages",
    words: d.labelWords ?? "word|words",
    headings: d.labelHeadings ?? "heading|headings",
    footnotes: d.labelFootnotes ?? "footnote|footnotes",
    lists: d.labelLists ?? "list|lists",
    tables: d.labelTables ?? "table|tables",
    images: d.labelImages ?? "picture|pictures",
    drawings: d.labelDrawings ?? "drawing|drawings",
    links: d.labelLinks ?? "link|links",
    header: d.labelHeader ?? "page header",
    footer: d.labelFooter ?? "page footer",
    scanned:
      d.labelScanned ??
      "Page {list} is a scan without text: it is in the Word file as a picture you cannot edit.",
    scannedMany:
      d.labelScannedMany ??
      "Pages {list} are scans without text: they are in the Word file as pictures you cannot edit.",
    scannedAll:
      d.labelScannedAll ??
      "This PDF is a scan: there is no text in it, and the Word file holds pictures of the pages.",
    scannedPlain: d.labelScannedPlain ?? "Scans without text (pages: {list}).",
    looseNotes: d.labelLooseNotes ?? "Notes left in the text, no mark found (pages: {list}).",
    unreadable: d.labelUnreadable ?? "Damaged pages, part of the content is missing: {list}.",
    recognized:
      d.labelRecognized ?? "Recognized with OCR (pages: {list}). Check names and numbers.",
    ocrLoading: d.labelOcrLoading ?? "Loading the OCR engine…",
    ocrPage: d.labelOcrPage ?? "Recognizing page {n} ({i} of {count})…",
    ocrBlocked: d.labelOcrBlocked ?? "The OCR engine could not be downloaded.",
    ocrFailed: d.labelOcrFailed ?? "OCR failed on this file.",
    ocrNothing: d.labelOcrNothing ?? "OCR found no text on those pages.",
    lost: d.labelLost ?? "{count} without a character code could not be read.",
    lostForms: d.labelLostForms ?? "glyph|glyphs",
    skipped: d.labelSkipped ?? "{count} in JPEG 2000, JBIG2 or CCITT format left out.",
    skippedForms: d.labelSkippedForms ?? "picture|pictures",
    moved:
      d.labelMoved ??
      "{percent}% of the text repeats on the pages and is in the Word header and footer.",
    dropped: d.labelDropped ?? "Left out: page-edge lines that change from page to page ({list}).",
    drawn: d.labelDrawn ?? "{count} inside charts and drawings are part of the pictures.",
    edge: d.labelEdge ?? "Left out: diagonal or margin text (pages: {list}).",
    missing: d.labelMissing ?? "About {percent}% of the text read from the PDF is not in the file.",
    engineFailed: d.labelEngineFailed ?? "The converter did not load. Reload the page.",
    noInflate: d.labelNoInflate ?? "This browser cannot unpack compressed PDF pages. Update it.",
    done: d.labelDone ?? "Done: {name}",
    doneScan: d.labelDoneScan ?? "{name}: no text yet. Recognize the scanned pages to edit them.",
  };

  let items: Item[] = [];
  let queue: Item[] = [];
  let running = false;
  /** Bumped whenever the results in progress became useless. */
  let generation = 0;
  const russian = document.documentElement.lang.toLowerCase().startsWith("ru");

  function setStatus(message: string, tone: "info" | "error" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = message
      ? `text-sm ${tone === "error" ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`
      : "";
  }

  const part = <T extends HTMLElement>(item: Item, sel: string) => item.el.querySelector<T>(sel);

  function show(el: HTMLElement | null, on: boolean) {
    el?.classList.toggle("hidden", !on);
  }

  function progress(item: Item, value: number | null, text = "") {
    const bar = part<HTMLProgressElement>(item, "[data-progress]");
    show(bar, value !== null);
    if (bar && value !== null) bar.value = value;
    const line = part(item, "[data-progress-text]");
    if (line) line.textContent = text;
    show(line, value !== null);
  }

  function message(item: Item, text: string) {
    const el = part(item, "[data-item-error]");
    if (el) el.textContent = text;
    show(el, text !== "");
  }

  function release(item: Item) {
    if (item.url) URL.revokeObjectURL(item.url);
    item.url = "";
    item.result = null;
  }

  function settings(): ConvertOptions {
    const mode = modeEl?.value === "plain" ? "plain" : "layout";
    const runningMode = runningEl?.value;
    const breaks = breaksEl?.value;
    return {
      mode,
      images: imagesEl?.checked !== false,
      pages: items.length === 1 ? (pagesEl?.value ?? "") : "",
      running: runningMode === "text" || runningMode === "remove" ? runningMode : "word",
      pageBreaks: breaks === "all" || breaks === "none" ? breaks : "auto",
      dehyphenate: hyphenEl?.checked !== false,
    };
  }

  function syncControls() {
    show(actions, items.length > 0);
    show(optionsEl, items.length > 0);
    dropZone?.classList.toggle("p-8", items.length === 0);
    dropZone?.classList.toggle("p-3", items.length > 0);
    for (const el of dropZone?.querySelectorAll<HTMLElement>("[data-drop-hint]") ?? [])
      show(el, items.length === 0);
    if (pagesEl) pagesEl.disabled = items.length > 1;
    if (imagesEl) imagesEl.disabled = modeEl?.value === "plain";
    const ready = items.filter((i) => i.result?.ok);
    show(zipBtn, items.length > 1);
    if (zipBtn) zipBtn.disabled = ready.length === 0 || running;
    dropZone?.setAttribute("aria-busy", running ? "true" : "false");
  }

  function report(item: Item) {
    const r = item.result;
    if (!r) return;
    const s = r.stats;
    const found = [countOf(s.pages, t.pages), countOf(s.words, t.words)];
    if (s.headings) found.push(countOf(s.headings, t.headings));
    if (s.footnotes) found.push(countOf(s.footnotes, t.footnotes));
    if (s.lists) found.push(countOf(s.lists, t.lists));
    if (s.tables) found.push(countOf(s.tables, t.tables));
    if (s.images) found.push(countOf(s.images, t.images));
    if (s.drawings) found.push(countOf(s.drawings, t.drawings));
    if (s.links) found.push(countOf(s.links, t.links));
    if (s.header) found.push(t.header);
    if (s.footer) found.push(t.footer);
    if (r.ok) found.push(formatBytes(r.docx.length));
    const reportEl = part(item, "[data-report]");
    if (reportEl) reportEl.textContent = r.ok ? found.join(" · ") : "";

    const notes: string[] = [];
    if (r.ok && s.unreadable.length)
      notes.push(fill(t.unreadable, { list: pageList(s.unreadable) }));
    if (s.missingPercent >= 10) notes.push(fill(t.missing, { percent: s.missingPercent }));
    const open = s.scanned.filter((n) => !s.recognized.includes(n));
    const plain = modeEl?.value === "plain" || imagesEl?.checked === false;
    const scans = fill(
      plain
        ? t.scannedPlain
        : s.words === 0 && open.length === s.pages && open.length > 1
          ? t.scannedAll
          : open.length === 1
            ? t.scanned
            : t.scannedMany,
      { list: pageList(open) },
    );
    if (s.recognized.length) notes.push(fill(t.recognized, { list: pageList(s.recognized) }));
    if (s.lostGlyphs > 0)
      notes.push(
        fill(t.lost, { count: `${formatInt(s.lostGlyphs)} ${plural(s.lostGlyphs, t.lostForms)}` }),
      );
    if (s.skippedImages > 0)
      notes.push(
        fill(t.skipped, {
          count: `${formatInt(s.skippedImages)} ${plural(s.skippedImages, t.skippedForms)}`,
        }),
      );
    if (s.dropped.length > 0) {
      const shown = s.dropped.slice(0, 3).map((l) => {
        const cut = [...l].length > 40 ? `${[...l].slice(0, 40).join("")}…` : l;
        return russian ? `«${cut}»` : `“${cut}”`;
      });
      if (s.dropped.length > 3) shown.push("…");
      notes.push(fill(t.dropped, { list: shown.join(", ") }));
    }
    if (s.movedPercent >= 25) notes.push(fill(t.moved, { percent: s.movedPercent }));
    if (s.drawnWords > 0) notes.push(fill(t.drawn, { count: countOf(s.drawnWords, t.words) }));
    if (s.edgePages.length > 0) notes.push(fill(t.edge, { list: pageList(s.edgePages) }));
    if (s.looseNotes.length > 0) notes.push(fill(t.looseNotes, { list: pageList(s.looseNotes) }));
    if (!canInflate) notes.push(t.noInflate);
    // Pages in a compression the reader lacks cannot be drawn, so OCR has nothing to look at.
    const canOcr = open.length > 0 && s.skippedImages < open.length;
    if (open.length && !canOcr) notes.unshift(scans);
    const notesEl = part(item, "[data-notes]");
    if (notesEl) notesEl.textContent = notes.join(" ");
    show(notesEl, notes.length > 0);
    if (canOcr) fillLanguages(item);
    const ocrText = part(item, "[data-ocr-text]");
    if (ocrText) ocrText.textContent = canOcr ? scans : "";
    show(part(item, "[data-ocr]"), canOcr);

    const preview = part(item, "[data-preview]");
    const previewText = part(item, "[data-preview-text]");
    if (previewText)
      previewText.textContent =
        r.text.length > PREVIEW_CHARS ? `${r.text.slice(0, PREVIEW_CHARS)}…` : r.text;
    show(preview, r.ok && r.text !== "");
  }

  function fillLanguages(item: Item) {
    const names = engine?.OCR_LANGUAGES ?? [];
    for (const sel of ["[data-ocr-lang]", "[data-ocr-lang2]"]) {
      const select = part<HTMLSelectElement>(item, sel);
      if (!select || select.options.length > 1) continue;
      for (const l of names) select.add(new Option(russian ? l.ru : l.en, l.code));
      select.value = select.dataset.default ?? "";
    }
  }

  async function convert(item: Item, gen: number) {
    release(item);
    message(item, "");
    show(part(item, "[data-download]"), false);
    show(part(item, "[data-password-box]"), false);
    show(part(item, "[data-ocr]"), false);
    show(part(item, "[data-notes]"), false);
    progress(item, 0, t.waiting);
    await nextFrame();
    let converter: Engine;
    try {
      converter = await loadEngine();
    } catch {
      progress(item, null);
      message(item, t.engineFailed);
      return;
    }
    let data: Uint8Array;
    try {
      data = new Uint8Array(await item.file.arrayBuffer());
    } catch {
      progress(item, null);
      message(item, t.errors.unreadable);
      return;
    }
    if (gen !== generation || !items.includes(item)) return;
    let lastPaint = 0;
    const base = item.file.name.replace(/\.pdf$/i, "") || "document";
    const result = await converter.convert(data, {
      ...settings(),
      password: item.password,
      ocr: item.ocr,
      creator: "belun.app",
      application: "belun.app PDF to Word",
      title: base,
      onPage: async (done, total) => {
        if (gen !== generation || !items.includes(item)) throw new Error("cancelled");
        const now = performance.now();
        if (now - lastPaint < 60 && done < total) return;
        lastPaint = now;
        progress(
          item,
          done / total,
          done === total ? t.building : fill(t.reading, { n: done, total }),
        );
        await nextFrame();
      },
    });
    if (gen !== generation || !items.includes(item)) return;
    progress(item, null);
    item.result = result;
    if (!result.ok) {
      const code = result.error ?? "unreadable";
      message(item, fill(t.errors[code], { total: result.stats.totalPages }));
      if (code === "range") pagesEl?.setAttribute("aria-invalid", "true");
      if (code === "password" || code === "wrong-password") {
        show(part(item, "[data-password-box]"), true);
        const input = part<HTMLInputElement>(item, "[data-password]");
        input?.focus();
        input?.select();
      }
      report(item);
      return;
    }
    const blob = new Blob([result.docx as unknown as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    item.url = URL.createObjectURL(blob);
    const link = part<HTMLAnchorElement>(item, "[data-download]");
    if (link) {
      link.href = item.url;
      link.download = `${base}.docx`;
    }
    show(link, true);
    report(item);
    const scan = result.stats.words === 0 && result.stats.scanned.length > 0;
    setStatus(fill(scan ? t.doneScan : t.done, { name: link?.download ?? base }));
  }

  async function drain() {
    if (running) return;
    running = true;
    syncControls();
    try {
      for (let item = queue.shift(); item; item = queue.shift()) {
        if (!items.includes(item)) continue;
        try {
          await convert(item, generation);
        } catch {
          progress(item, null);
          message(item, t.errors.unreadable);
        }
      }
    } finally {
      running = false;
      syncControls();
    }
  }

  function enqueue(list_: Item[]) {
    for (const item of list_) {
      queue = queue.filter((i) => i !== item);
      queue.push(item);
      progress(item, 0, t.waiting);
    }
    void drain();
  }

  /** Converts everything again with the current settings. */
  function redo() {
    generation++;
    pagesEl?.setAttribute("aria-invalid", "false");
    syncControls();
    enqueue(items);
  }

  function remove(item: Item) {
    release(item);
    items = items.filter((i) => i !== item);
    queue = queue.filter((i) => i !== item);
    item.el.remove();
    if (items.length === 0) setStatus("");
    syncControls();
  }

  function addFiles(files: FileList | File[]) {
    setStatus("");
    const added: Item[] = [];
    for (const file of files) {
      if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
        setStatus(fill(t.notPdf, { name: file.name }), "error");
        continue;
      }
      if (items.length >= MAX_FILES) {
        setStatus(fill(t.tooMany, { n: MAX_FILES }), "error");
        break;
      }
      const el = template?.content.firstElementChild?.cloneNode(true) as HTMLElement | null;
      if (!el) return;
      const item: Item = {
        file,
        password: "",
        ocr: new Map(),
        result: null,
        url: "",
        el,
      };
      wire(item);
      list?.appendChild(el);
      items.push(item);
      added.push(item);
    }
    // A page range belongs to one file; it stops applying once there are several.
    const ranged = pagesEl?.value.trim() && items.length > 1 && added.length < items.length;
    syncControls();
    if (ranged) redo();
    else enqueue(added);
  }

  async function ocr(item: Item) {
    const stats = item.result?.stats;
    if (running || !stats) return;
    const pages = stats.scanned.filter((n) => !item.ocr.get(n));
    if (pages.length === 0) return;
    running = true;
    const gen = generation;
    syncControls();
    message(item, "");
    show(part(item, "[data-ocr]"), false);
    progress(item, 0, t.ocrLoading);
    let found = 0;
    let failure = "";
    try {
      const value = (sel: string) => part<HTMLSelectElement>(item, sel)?.value ?? "";
      await (await loadEngine()).recognize({
        file: item.file,
        password: item.password,
        pages,
        languages: [value("[data-ocr-lang]"), value("[data-ocr-lang2]")],
        onLoading: (p) => progress(item, p, t.ocrLoading),
        onPage: (n, i) =>
          progress(item, i / pages.length, fill(t.ocrPage, { n, i: i + 1, count: pages.length })),
        onText: (n, page) => {
          item.ocr.set(n, page);
          found++;
        },
        cancelled: () => gen !== generation || !items.includes(item),
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      failure = code === "tesseract-blocked" ? t.ocrBlocked : t.ocrFailed;
    } finally {
      running = false;
    }
    if (!items.includes(item)) {
      syncControls();
      void drain();
      return;
    }
    progress(item, null);
    if (found > 0) enqueue([item]);
    else {
      message(item, failure || t.ocrNothing);
      show(part(item, "[data-ocr]"), true);
      syncControls();
      void drain();
    }
  }

  function wire(item: Item) {
    const name = part(item, "[data-name]");
    if (name) {
      name.textContent = item.file.name;
      name.title = item.file.name;
    }
    const size = part(item, "[data-size]");
    if (size) size.textContent = formatBytes(item.file.size);
    const removeBtn = part<HTMLButtonElement>(item, "[data-remove]");
    removeBtn?.setAttribute("aria-label", `${removeBtn.title}: ${item.file.name}`);
    removeBtn?.addEventListener("click", () => remove(item));
    part<HTMLFormElement>(item, "[data-password-box]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      item.password = part<HTMLInputElement>(item, "[data-password]")?.value ?? "";
      enqueue([item]);
    });
    part(item, "[data-ocr-run]")?.addEventListener("click", () => void ocr(item));
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files?.length) addFiles(fileInput.files);
    fileInput.value = "";
  });
  q<HTMLButtonElement>("[data-sample]")?.addEventListener("click", async () => {
    let bytes: Uint8Array;
    try {
      bytes = (await loadEngine()).buildSamplePdf().bytes;
    } catch {
      setStatus(t.engineFailed, "error");
      return;
    }
    addFiles([new File([bytes as unknown as BlobPart], "sample.pdf", { type: "application/pdf" })]);
  });
  for (const type of ["dragenter", "dragover"]) {
    dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      dropZone.classList.add("border-zinc-900", "dark:border-zinc-100");
    });
  }
  for (const type of ["dragleave", "drop"]) {
    dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      dropZone.classList.remove("border-zinc-900", "dark:border-zinc-100");
    });
  }
  dropZone.addEventListener("drop", (event) => {
    const files = (event as DragEvent).dataTransfer?.files;
    if (files?.length) addFiles(files);
  });

  for (const el of [modeEl, imagesEl, runningEl, breaksEl, hyphenEl])
    el?.addEventListener("change", redo);
  let pagesTimer = 0;
  pagesEl?.addEventListener("input", () => {
    clearTimeout(pagesTimer);
    pagesTimer = window.setTimeout(redo, 450);
  });
  optionsEl?.addEventListener("submit", (event) => event.preventDefault());

  zipBtn?.addEventListener("click", async () => {
    const names = new Map<string, number>();
    const entries = items
      .filter((i) => i.result?.ok)
      .map((i) => {
        const base = i.file.name.replace(/\.pdf$/i, "") || "document";
        const n = (names.get(base) ?? 0) + 1;
        names.set(base, n);
        return {
          name: `${base}${n > 1 ? ` (${n})` : ""}.docx`,
          data: i.result?.docx ?? new Uint8Array(0),
        };
      });
    if (entries.length === 0) return;
    const { buildZip } = await loadEngine();
    const url = URL.createObjectURL(
      new Blob([buildZip(entries) as unknown as BlobPart], { type: "application/zip" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "word-documents.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });

  clearBtn?.addEventListener("click", () => {
    generation++;
    for (const item of [...items]) remove(item);
    if (pagesEl) pagesEl.value = "";
    fileInput.focus();
  });
  syncControls();
  container.dataset.ready = "1";

  // The engine comes when the page has settled, so that conversion works offline from then on,
  // or earlier when someone reaches for the tool.
  const fetchEngine = () => {
    loadEngine().then(
      () => {
        container.dataset.engine = "1";
      },
      () => undefined,
    );
  };
  for (const type of ["pointerenter", "focusin", "dragenter"])
    container.addEventListener(type, fetchEngine, { once: true });
  const settle = () => setTimeout(fetchEngine, 300);
  if (document.readyState === "complete") settle();
  else window.addEventListener("load", settle, { once: true });
}
