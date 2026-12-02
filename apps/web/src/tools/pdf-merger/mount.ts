import { mergePdfs, readPdfInfo } from "@belun/tool-engines/file/pdf-merger";
import { formatBytes } from "../../lib/bytes";
import { inflate } from "../../lib/inflate";

interface Item {
  id: number;
  name: string;
  size: number;
  data: Uint8Array;
  pages: number | null;
  error?: string;
}

export function mount(container: HTMLElement): void {
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const dropZone = container.querySelector<HTMLElement>("[data-drop-zone]");
  const listEl = container.querySelector<HTMLElement>("[data-list]");
  const summaryEl = container.querySelector<HTMLElement>("[data-summary]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const mergeBtn = container.querySelector<HTMLButtonElement>("[data-btn-merge]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const downloadEl = container.querySelector<HTMLAnchorElement>("[data-download]");
  const resultTextEl = container.querySelector<HTMLElement>("[data-result-text]");

  const t = {
    empty: dropZone?.dataset.emptyText ?? "No PDFs added yet.",
    pages: dropZone?.dataset.pagesText ?? "pages",
    page: dropZone?.dataset.pageText ?? "page",
    reading: dropZone?.dataset.readingText ?? "Reading…",
    merging: dropZone?.dataset.mergingText ?? "Merging…",
    needTwo: dropZone?.dataset.needTwoText ?? "Add at least one PDF.",
    done: dropZone?.dataset.doneText ?? "Merged",
    moveUp: dropZone?.dataset.upText ?? "Move up",
    moveDown: dropZone?.dataset.downText ?? "Move down",
    remove: dropZone?.dataset.removeText ?? "Remove",
    notPdf: dropZone?.dataset.notPdfText ?? "not a PDF",
  };

  let items: Item[] = [];
  let nextId = 1;
  let busy = false;
  let downloadUrl: string | null = null;

  function setStatus(message: string, tone: "info" | "error" = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = message
      ? `text-sm ${tone === "error" ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`
      : "";
  }

  function clearResult() {
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
    resultEl?.classList.add("hidden");
  }

  function render() {
    if (!listEl) return;
    listEl.textContent = "";

    if (items.length === 0) {
      const p = document.createElement("p");
      p.className = "text-sm text-zinc-500 dark:text-zinc-400";
      p.textContent = t.empty;
      listEl.append(p);
    }

    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className =
        "flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3";

      const order = document.createElement("span");
      order.className =
        "flex-none w-6 h-6 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold flex items-center justify-center text-zinc-600 dark:text-zinc-300";
      order.textContent = String(index + 1);

      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";

      const name = document.createElement("div");
      name.className = "text-sm font-medium truncate";
      name.textContent = item.name;

      const meta = document.createElement("div");
      meta.className = "text-xs text-zinc-500 dark:text-zinc-400";
      if (item.error) {
        meta.className = "text-xs text-red-600 dark:text-red-400";
        meta.textContent = item.error;
      } else if (item.pages === null) {
        meta.textContent = t.reading;
      } else {
        const label = item.pages === 1 ? t.page : t.pages;
        meta.textContent = `${item.pages} ${label} · ${formatBytes(item.size)}`;
      }

      info.append(name, meta);

      const controls = document.createElement("div");
      controls.className = "flex-none flex items-center gap-1";

      const makeBtn = (label: string, symbol: string, onClick: () => void, disabled = false) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.title = label;
        btn.setAttribute("aria-label", `${label}: ${item.name}`);
        btn.disabled = disabled || busy;
        btn.className =
          "w-8 h-8 rounded-lg text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed";
        btn.textContent = symbol;
        btn.addEventListener("click", onClick);
        return btn;
      };

      controls.append(
        makeBtn(t.moveUp, "↑", () => move(index, -1), index === 0),
        makeBtn(t.moveDown, "↓", () => move(index, 1), index === items.length - 1),
        makeBtn(t.remove, "✕", () => remove(item.id)),
      );

      row.append(order, info, controls);
      listEl.append(row);
    });

    const usable = items.filter((i) => !i.error && i.pages !== null);
    const totalPages = usable.reduce((sum, i) => sum + (i.pages ?? 0), 0);

    if (summaryEl) {
      summaryEl.textContent =
        usable.length > 0 ? `${usable.length} × PDF · ${totalPages} ${t.pages}` : "";
    }
    if (mergeBtn) mergeBtn.disabled = busy || usable.length === 0;
    if (clearBtn) clearBtn.disabled = busy || items.length === 0;
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    items = copy;
    clearResult();
    render();
  }

  function remove(id: number) {
    items = items.filter((i) => i.id !== id);
    clearResult();
    setStatus("");
    render();
  }

  async function addFiles(files: FileList | File[]) {
    const pdfs = Array.from(files).filter(
      (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name),
    );
    if (pdfs.length === 0) return;

    clearResult();
    setStatus("");

    const pending: Item[] = pdfs.map((file) => ({
      id: nextId++,
      name: file.name,
      size: file.size,
      data: new Uint8Array(0),
      pages: null,
    }));

    items = [...items, ...pending];
    render();

    await Promise.all(
      pdfs.map(async (file, i) => {
        const item = pending[i];
        try {
          item.data = new Uint8Array(await file.arrayBuffer());
          const info = await readPdfInfo(item.data, inflate);
          if (info.ok) {
            item.pages = info.pageCount;
          } else {
            item.error = info.error ?? t.notPdf;
          }
        } catch {
          item.error = t.notPdf;
        }
      }),
    );

    render();
  }

  async function merge() {
    const usable = items.filter((i) => !i.error && i.pages !== null);
    if (usable.length === 0) {
      setStatus(t.needTwo, "error");
      return;
    }

    busy = true;
    clearResult();
    setStatus(t.merging);
    render();

    // Yield a frame so the "Merging…" label paints before a big file blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const result = await mergePdfs(
      usable.map((i) => ({ name: i.name, data: i.data })),
      inflate,
    );

    busy = false;

    if (!result.ok) {
      setStatus(result.error ?? "Merge failed.", "error");
      render();
      return;
    }

    const blob = new Blob([result.bytes as unknown as BlobPart], { type: "application/pdf" });
    downloadUrl = URL.createObjectURL(blob);

    if (downloadEl) {
      downloadEl.href = downloadUrl;
      downloadEl.download = "merged.pdf";
    }
    if (resultTextEl) {
      resultTextEl.textContent = `${t.done}: ${result.pageCount} ${t.pages} · ${formatBytes(result.sizeBytes)}`;
    }
    resultEl?.classList.remove("hidden");
    setStatus("");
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

  mergeBtn?.addEventListener("click", () => void merge());

  clearBtn?.addEventListener("click", () => {
    items = [];
    clearResult();
    setStatus("");
    render();
  });

  render();
}
