import {
  ALGORITHM_LABELS,
  type FileHashResult,
  type HashAlgorithm,
  compareHash,
  createFileHasher,
} from "@belun/tool-engines/file/file-hash-checker";
import { formatBytes } from "../../lib/bytes";
import { copyWithFeedback } from "../../lib/copy";

interface Item {
  id: number;
  name: string;
  size: number;
  file: File;
  progress: number;
  result: FileHashResult | null;
  error: string | null;
}

/** 4 MiB keeps the main thread responsive without making the loop overhead noticeable. */
const CHUNK_SIZE = 4 * 1024 * 1024;

const ALGORITHMS: HashAlgorithm[] = ["md5", "sha1", "sha256"];

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const listEl = container.querySelector<HTMLElement>("[data-list]");
  const expectedInput = container.querySelector<HTMLInputElement>("[data-expected]");
  const verdictEl = container.querySelector<HTMLElement>("[data-verdict]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");

  const t = {
    empty: dropZone?.dataset.emptyText ?? "No files yet.",
    hashing: dropZone?.dataset.hashingText ?? "Hashing…",
    failed: dropZone?.dataset.failedText ?? "Could not read this file.",
    copy: dropZone?.dataset.copyText ?? "Copy",
    copied: dropZone?.dataset.copiedText,
    remove: dropZone?.dataset.removeText ?? "Remove",
    match: dropZone?.dataset.matchText ?? "Match",
    mismatch: dropZone?.dataset.mismatchText ?? "No match",
    verdictMatch: dropZone?.dataset.verdictMatchText ?? "Checksum matches",
    verdictMismatch: dropZone?.dataset.verdictMismatchText ?? "Checksum does not match",
    verdictInvalid:
      dropZone?.dataset.verdictInvalidText ?? "That is not a 32, 40, or 64-character hex checksum.",
    verdictWaiting: dropZone?.dataset.verdictWaitingText ?? "Add a file to check it.",
  };

  let items: Item[] = [];
  let nextId = 1;
  let busy = false;

  function expectedComparison(item: Item) {
    return compareHash(item.result, expectedInput?.value ?? "");
  }

  function renderVerdict() {
    if (!verdictEl) return;
    const raw = expectedInput?.value ?? "";
    if (!raw.trim()) {
      verdictEl.textContent = "";
      verdictEl.className = "hidden";
      return;
    }

    const probe = compareHash(null, raw);
    if (probe.status === "invalid") {
      verdictEl.textContent = t.verdictInvalid;
      verdictEl.className =
        "rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200";
      return;
    }

    const done = items.filter((i) => i.result);
    if (done.length === 0) {
      verdictEl.textContent = t.verdictWaiting;
      verdictEl.className =
        "rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400";
      return;
    }

    const label = probe.algorithm ? ALGORITHM_LABELS[probe.algorithm] : "";
    const hit = done.find((i) => expectedComparison(i).matched);

    if (hit) {
      verdictEl.textContent = `✓ ${t.verdictMatch} — ${label} · ${hit.name}`;
      verdictEl.className =
        "rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200";
    } else {
      verdictEl.textContent = `✕ ${t.verdictMismatch} — ${label}`;
      verdictEl.className =
        "rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200";
    }
  }

  function hashRow(item: Item, algo: HashAlgorithm, comparison: ReturnType<typeof compareHash>) {
    const row = document.createElement("div");
    row.className = "flex items-center gap-3";

    const label = document.createElement("span");
    label.className =
      "w-16 shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
    label.textContent = ALGORITHM_LABELS[algo];

    const value = document.createElement("span");
    const highlight =
      comparison.algorithm === algo && item.result
        ? comparison.matched
          ? " text-emerald-600 dark:text-emerald-400"
          : " text-red-600 dark:text-red-400"
        : "";
    value.className = `min-w-0 flex-1 break-all font-mono text-xs sm:text-sm${highlight}`;
    value.textContent = item.result ? item.result[algo] : "—";

    row.append(label, value);

    if (item.result) {
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className =
        "shrink-0 rounded-lg bg-zinc-200 px-3 py-1 text-xs transition-colors hover:bg-zinc-300 dark:bg-zinc-700 dark:hover:bg-zinc-600";
      copy.textContent = t.copy;
      copy.setAttribute("aria-label", `${t.copy} ${ALGORITHM_LABELS[algo]}: ${item.name}`);
      copy.addEventListener("click", () => {
        const text = item.result?.[algo];
        if (!text) return;
        void copyWithFeedback(copy, text, { copiedLabel: t.copied });
      });
      row.append(copy);
    }

    return row;
  }

  function render() {
    if (!listEl) return;
    listEl.textContent = "";

    if (items.length === 0) {
      const p = document.createElement("p");
      p.className = "text-sm text-zinc-500 dark:text-zinc-400";
      p.textContent = t.empty;
      listEl.append(p);
      if (clearBtn) clearBtn.disabled = true;
      renderVerdict();
      return;
    }

    for (const item of items) {
      const comparison = expectedComparison(item);

      const card = document.createElement("div");
      card.className =
        "space-y-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900";

      const header = document.createElement("div");
      header.className = "flex items-start gap-3";

      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";

      const name = document.createElement("div");
      name.className = "truncate text-sm font-medium";
      name.textContent = item.name;

      const meta = document.createElement("div");
      meta.className = "text-xs text-zinc-500 dark:text-zinc-400";
      if (item.error) {
        meta.className = "text-xs text-red-600 dark:text-red-400";
        meta.textContent = item.error;
      } else if (!item.result) {
        meta.textContent = `${formatBytes(item.size)} · ${t.hashing} ${item.progress}%`;
      } else {
        meta.textContent = formatBytes(item.size);
      }

      info.append(name, meta);
      header.append(info);

      if (item.result && comparison.status !== "empty" && comparison.status !== "invalid") {
        const badge = document.createElement("span");
        badge.className = comparison.matched
          ? "shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : "shrink-0 rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300";
        badge.textContent = comparison.matched ? `✓ ${t.match}` : `✕ ${t.mismatch}`;
        header.append(badge);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.title = t.remove;
      remove.setAttribute("aria-label", `${t.remove}: ${item.name}`);
      remove.disabled = busy;
      remove.className =
        "h-8 w-8 shrink-0 rounded-lg text-sm text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";
      remove.textContent = "✕";
      remove.addEventListener("click", () => {
        items = items.filter((i) => i.id !== item.id);
        render();
      });
      header.append(remove);

      card.append(header);

      if (!item.error) {
        const rows = document.createElement("div");
        rows.className = "space-y-2";
        for (const algo of ALGORITHMS) rows.append(hashRow(item, algo, comparison));
        card.append(rows);
      }

      listEl.append(card);
    }

    if (clearBtn) clearBtn.disabled = busy;
    renderVerdict();
  }

  async function hashItem(item: Item): Promise<void> {
    const hasher = createFileHasher();
    let offset = 0;

    try {
      while (offset < item.size) {
        const end = Math.min(offset + CHUNK_SIZE, item.size);
        const buffer = await item.file.slice(offset, end).arrayBuffer();
        hasher.update(new Uint8Array(buffer));
        offset = end;
        const next = item.size === 0 ? 100 : Math.round((offset / item.size) * 100);
        if (next !== item.progress) {
          item.progress = next;
          render();
        }
        // Hand the frame back so the progress figure actually paints between chunks.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      item.result = hasher.digest();
    } catch {
      item.error = t.failed;
    }
  }

  async function addFiles(files: FileList | File[]): Promise<void> {
    const list = Array.from(files);
    if (list.length === 0) return;

    const pending: Item[] = list.map((file) => ({
      id: nextId++,
      name: file.name,
      size: file.size,
      file,
      progress: 0,
      result: null,
      error: null,
    }));

    items = [...items, ...pending];
    busy = true;
    render();

    for (const item of pending) {
      await hashItem(item);
      render();
    }

    busy = false;
    render();
  }

  fileInput?.addEventListener("change", () => {
    if (fileInput.files) void addFiles(fileInput.files);
    fileInput.value = "";
  });

  if (dropZone) {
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
      const dropped = (event as DragEvent).dataTransfer?.files;
      if (dropped) void addFiles(dropped);
    });
  }

  expectedInput?.addEventListener("input", render);

  clearBtn?.addEventListener("click", () => {
    items = [];
    render();
  });

  render();
}
