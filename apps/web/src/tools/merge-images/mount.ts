import {
  type MergeAlign,
  type MergeFormat,
  type MergeLang,
  type MergeLayout,
  type MergeOptions,
  type MergeSizing,
  backgroundFill,
  canMerge,
  clampColumns,
  clampPadding,
  clampSpacing,
  defaultOptions,
  describePlan,
  getMergeFormat,
  mergedFilename,
  planMerge,
} from "@belun/tool-engines/image/merge-images";
import { formatBytes } from "../../lib/bytes";

interface Item {
  file: File;
  bitmap: ImageBitmap;
  thumbUrl: string;
}

const ACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors";
const IDLE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
const ICON_BTN =
  "h-8 w-8 flex-none rounded-lg text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed";

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const listEl = container.querySelector<HTMLElement>("[data-list]");
  const addBtn = container.querySelector<HTMLButtonElement>("[data-add-btn]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear-btn]");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const layoutBtns = container.querySelectorAll<HTMLButtonElement>("[data-layout]");
  const sizingSel = container.querySelector<HTMLSelectElement>("[data-sizing]");
  const alignSel = container.querySelector<HTMLSelectElement>("[data-align]");
  const columnsRow = container.querySelector<HTMLElement>("[data-columns-row]");
  const columnsInput = container.querySelector<HTMLInputElement>("[data-columns]");
  const spacingInput = container.querySelector<HTMLInputElement>("[data-spacing]");
  const spacingValue = container.querySelector<HTMLElement>("[data-spacing-value]");
  const paddingInput = container.querySelector<HTMLInputElement>("[data-padding]");
  const paddingValue = container.querySelector<HTMLElement>("[data-padding-value]");
  const bgColor = container.querySelector<HTMLInputElement>("[data-bg-color]");
  const bgTransparent = container.querySelector<HTMLInputElement>("[data-bg-transparent]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const countEl = container.querySelector<HTMLElement>("[data-count]");
  const dimsEl = container.querySelector<HTMLElement>("[data-dims]");
  const mpEl = container.querySelector<HTMLElement>("[data-megapixels]");
  const sizeEl = container.querySelector<HTMLElement>("[data-output-size]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const hintEl = container.querySelector<HTMLElement>("[data-hint]");

  if (!dropzone || !fileInput || !workspace || !listEl || !canvas) return;

  const lang: MergeLang = container.dataset.lang === "ru" ? "ru" : "en";
  const t =
    lang === "ru"
      ? {
          download: "Скачать",
          moveUp: "Выше",
          moveDown: "Ниже",
          remove: "Убрать",
          notImage: "Среди выбранных файлов нет изображений.",
          noDecode: "Не удалось декодировать ни один файл. Попробуйте JPG, PNG или WebP.",
          noCanvas: "Браузеру не удалось создать холст для коллажа.",
          noEncode: "Не удалось сохранить результат в этом формате. Попробуйте PNG.",
          needTwo: "Добавьте хотя бы два изображения, чтобы их объединить.",
          images: "изображений",
        }
      : {
          download: "Download",
          moveUp: "Move up",
          moveDown: "Move down",
          remove: "Remove",
          notImage: "None of the selected files are images.",
          noDecode: "None of those files could be decoded. Try JPG, PNG, or WebP.",
          noCanvas: "This browser could not open a canvas for the collage.",
          noEncode: "Could not encode the collage in that format. Try PNG.",
          needTwo: "Add at least two images to merge them.",
          images: "images",
        };

  const items: Item[] = [];
  let options: MergeOptions = defaultOptions();
  let blobUrl: string | null = null;
  let renderToken = 0;

  function showError(msg: string) {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
  }
  function hideError() {
    errorEl?.classList.add("hidden");
  }

  function clearDownload() {
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
    if (downloadLink) {
      downloadLink.removeAttribute("href");
      downloadLink.classList.add("pointer-events-none", "opacity-40");
    }
    if (sizeEl) sizeEl.textContent = "";
  }

  function renderList() {
    listEl.textContent = "";
    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className =
        "flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2.5";

      const thumb = document.createElement("img");
      thumb.src = item.thumbUrl;
      thumb.alt = "";
      thumb.className =
        "h-12 w-12 flex-none rounded-lg border border-zinc-200 dark:border-zinc-700 object-cover";

      const badge = document.createElement("span");
      badge.className = "w-5 flex-none text-center text-xs font-medium text-zinc-400";
      badge.textContent = String(index + 1);

      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";
      const nameEl = document.createElement("div");
      nameEl.className = "truncate text-sm font-medium text-zinc-900 dark:text-zinc-100";
      nameEl.textContent = item.file.name;
      const metaEl = document.createElement("div");
      metaEl.className = "text-xs text-zinc-500";
      metaEl.textContent = `${item.bitmap.width}×${item.bitmap.height} · ${formatBytes(item.file.size)}`;
      info.append(nameEl, metaEl);

      const up = document.createElement("button");
      up.type = "button";
      up.textContent = "↑";
      up.disabled = index === 0;
      up.className = ICON_BTN;
      up.setAttribute("aria-label", `${t.moveUp}: ${item.file.name}`);
      up.addEventListener("click", () => {
        [items[index - 1], items[index]] = [items[index], items[index - 1]];
        refresh();
      });

      const down = document.createElement("button");
      down.type = "button";
      down.textContent = "↓";
      down.disabled = index === items.length - 1;
      down.className = ICON_BTN;
      down.setAttribute("aria-label", `${t.moveDown}: ${item.file.name}`);
      down.addEventListener("click", () => {
        [items[index], items[index + 1]] = [items[index + 1], items[index]];
        refresh();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.className = `${ICON_BTN} text-lg leading-none`;
      remove.setAttribute("aria-label", `${t.remove}: ${item.file.name}`);
      remove.addEventListener("click", () => {
        const [gone] = items.splice(index, 1);
        if (gone) {
          URL.revokeObjectURL(gone.thumbUrl);
          gone.bitmap.close();
        }
        if (items.length === 0) {
          workspace?.classList.add("hidden");
          dropzone?.classList.remove("hidden");
          clearDownload();
        }
        refresh();
      });

      row.append(badge, thumb, info, up, down, remove);
      listEl.append(row);
    });
  }

  function syncControls() {
    for (const btn of layoutBtns) {
      btn.className = btn.dataset.layout === options.layout ? ACTIVE_BTN : IDLE_BTN;
    }
    for (const btn of formatBtns) {
      btn.className = btn.dataset.format === options.format ? ACTIVE_BTN : IDLE_BTN;
    }
    if (sizingSel) sizingSel.value = options.sizing;
    if (alignSel) alignSel.value = options.align;
    if (columnsInput) columnsInput.value = String(options.columns);
    if (spacingInput) spacingInput.value = String(options.spacing);
    if (spacingValue) spacingValue.textContent = `${options.spacing} px`;
    if (paddingInput) paddingInput.value = String(options.padding);
    if (paddingValue) paddingValue.textContent = `${options.padding} px`;
    columnsRow?.classList.toggle("hidden", options.layout !== "grid");
    if (bgTransparent) {
      bgTransparent.disabled = !getMergeFormat(options.format).supportsAlpha;
      if (bgTransparent.disabled) bgTransparent.checked = false;
    }
    if (countEl) countEl.textContent = `${items.length} ${t.images}`;
  }

  async function render() {
    syncControls();
    if (!canMerge(items.length)) {
      if (hintEl) {
        hintEl.textContent = t.needTwo;
        hintEl.classList.remove("hidden");
      }
      clearDownload();
      if (dimsEl) dimsEl.textContent = "0 × 0 px";
      if (mpEl) mpEl.textContent = "0.0 MP";
      if (noticeEl) noticeEl.classList.add("hidden");
      return;
    }
    hintEl?.classList.add("hidden");

    const token = ++renderToken;
    const sizes = items.map((i) => ({ width: i.bitmap.width, height: i.bitmap.height }));
    const plan = planMerge(sizes, options);
    if (plan.placements.length === 0) {
      showError(t.noDecode);
      return;
    }

    canvas.width = plan.canvas.width;
    canvas.height = plan.canvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      showError(t.noCanvas);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const fill = backgroundFill(options);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    for (const p of plan.placements) {
      const item = items[p.index];
      if (!item) continue;
      ctx.drawImage(item.bitmap, p.x, p.y, p.width, p.height);
    }

    const summary = describePlan(plan, options.layout, lang);
    if (dimsEl) dimsEl.textContent = summary.dimensions;
    if (mpEl) mpEl.textContent = summary.megapixels;
    if (noticeEl) {
      noticeEl.textContent = summary.notice;
      noticeEl.classList.toggle("hidden", summary.notice.length === 0);
    }
    hideError();
    await updateDownload(token);
  }

  async function updateDownload(token: number) {
    const info = getMergeFormat(options.format);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("toBlob returned null"))),
          info.mime,
          info.quality,
        );
      });
      // A newer render started while this one was encoding — drop the stale blob.
      if (token !== renderToken) return;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = mergedFilename(
          items.map((i) => i.file.name),
          options.layout,
          info.ext,
        );
        downloadLink.textContent = `${t.download} ${info.label}`;
        downloadLink.classList.remove("pointer-events-none", "opacity-40");
      }
      if (sizeEl) sizeEl.textContent = formatBytes(blob.size);
    } catch {
      showError(t.noEncode);
      clearDownload();
    }
  }

  function refresh() {
    renderList();
    void render();
  }

  async function addFiles(files: FileList | File[] | null | undefined) {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) {
      showError(t.notImage);
      return;
    }
    let added = 0;
    for (const file of list) {
      try {
        const bitmap = await createImageBitmap(file);
        items.push({ file, bitmap, thumbUrl: URL.createObjectURL(file) });
        added++;
      } catch {
        // Skip the file but keep going — one bad AVIF should not kill the batch.
      }
    }
    if (added === 0) {
      showError(t.noDecode);
      return;
    }
    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
    hideError();
    refresh();
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    void addFiles(e.dataTransfer?.files);
  });

  fileInput.addEventListener("change", () => {
    void addFiles(fileInput.files);
    fileInput.value = "";
  });
  addBtn?.addEventListener("click", () => fileInput.click());

  // Dropping onto the workspace appends, so you can keep piling images on.
  workspace.addEventListener("dragover", (e) => e.preventDefault());
  workspace.addEventListener("drop", (e) => {
    e.preventDefault();
    void addFiles(e.dataTransfer?.files);
  });

  clearBtn?.addEventListener("click", () => {
    for (const item of items) {
      URL.revokeObjectURL(item.thumbUrl);
      item.bitmap.close();
    }
    items.length = 0;
    clearDownload();
    workspace.classList.add("hidden");
    dropzone.classList.remove("hidden");
    hideError();
    refresh();
  });

  for (const btn of layoutBtns) {
    btn.addEventListener("click", () => {
      options = { ...options, layout: (btn.dataset.layout as MergeLayout) ?? "horizontal" };
      void render();
    });
  }
  for (const btn of formatBtns) {
    btn.addEventListener("click", () => {
      options = { ...options, format: (btn.dataset.format as MergeFormat) ?? "png" };
      void render();
    });
  }
  sizingSel?.addEventListener("change", () => {
    options = { ...options, sizing: sizingSel.value as MergeSizing };
    void render();
  });
  alignSel?.addEventListener("change", () => {
    options = { ...options, align: alignSel.value as MergeAlign };
    void render();
  });
  columnsInput?.addEventListener("input", () => {
    options = {
      ...options,
      columns: clampColumns(Number.parseInt(columnsInput.value, 10), items.length),
    };
    void render();
  });
  spacingInput?.addEventListener("input", () => {
    options = { ...options, spacing: clampSpacing(Number.parseInt(spacingInput.value, 10)) };
    void render();
  });
  paddingInput?.addEventListener("input", () => {
    options = { ...options, padding: clampPadding(Number.parseInt(paddingInput.value, 10)) };
    void render();
  });
  bgColor?.addEventListener("input", () => {
    options = { ...options, background: bgColor.value, transparent: false };
    if (bgTransparent) bgTransparent.checked = false;
    void render();
  });
  bgTransparent?.addEventListener("change", () => {
    options = { ...options, transparent: Boolean(bgTransparent.checked) };
    void render();
  });

  clearDownload();
  syncControls();
}
