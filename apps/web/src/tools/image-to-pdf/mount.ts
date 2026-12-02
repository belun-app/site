import {
  type ImagePage,
  type PageOrientation,
  type PageSizeId,
  buildImagesPdf,
  outputFilename,
} from "@belun/tool-engines/convert/image-to-pdf";
import { formatBytes } from "../../lib/bytes";
import { formatInt } from "../../lib/num";

interface Item {
  file: File;
  url: string;
  width: number;
  height: number;
}

/** Longest canvas side when re-encoding — keeps 50-megapixel photos from exhausting memory. */
const MAX_DIMENSION = 4096;
const JPEG_QUALITY = 0.92;

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const listEl = container.querySelector<HTMLElement>("[data-list]");
  const addBtn = container.querySelector<HTMLButtonElement>("[data-add-btn]");
  const pageSizeSel = container.querySelector<HTMLSelectElement>("[data-page-size]");
  const orientationSel = container.querySelector<HTMLSelectElement>("[data-orientation]");
  const marginSel = container.querySelector<HTMLSelectElement>("[data-margin]");
  const convertBtn = container.querySelector<HTMLButtonElement>("[data-convert-btn]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const resultPages = container.querySelector<HTMLElement>("[data-result-pages]");
  const resultSize = container.querySelector<HTMLElement>("[data-result-size]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");

  if (!dropzone || !fileInput || !workspace || !listEl || !convertBtn) return;

  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }
  const label = (key: string) => labels[key] ?? key;

  const items: Item[] = [];
  let blobUrl: string | null = null;

  function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode failed"));
      img.src = url;
    });
  }

  function invalidateResult() {
    resultEl?.classList.add("hidden");
  }

  function render() {
    invalidateResult();
    listEl.textContent = "";

    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className =
        "flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3";

      const thumb = document.createElement("img");
      thumb.src = item.url;
      thumb.alt = "";
      thumb.className =
        "h-12 w-12 flex-none rounded-lg border border-zinc-200 dark:border-zinc-700 object-cover";

      const info = document.createElement("div");
      info.className = "min-w-0 flex-1";
      const nameEl = document.createElement("div");
      nameEl.className = "truncate text-sm font-medium text-zinc-900 dark:text-zinc-100";
      nameEl.textContent = item.file.name;
      const metaEl = document.createElement("div");
      metaEl.className = "text-xs text-zinc-500";
      metaEl.textContent = `${item.width}×${item.height} · ${formatBytes(item.file.size)}`;
      info.append(nameEl, metaEl);

      const btnClass =
        "h-8 w-8 flex-none rounded-lg text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed";

      const up = document.createElement("button");
      up.type = "button";
      up.textContent = "↑";
      up.disabled = index === 0;
      up.setAttribute("aria-label", `${label("moveUp")}: ${item.file.name}`);
      up.className = btnClass;
      up.addEventListener("click", () => {
        [items[index - 1], items[index]] = [items[index], items[index - 1]];
        render();
      });

      const down = document.createElement("button");
      down.type = "button";
      down.textContent = "↓";
      down.disabled = index === items.length - 1;
      down.setAttribute("aria-label", `${label("moveDown")}: ${item.file.name}`);
      down.className = btnClass;
      down.addEventListener("click", () => {
        [items[index], items[index + 1]] = [items[index + 1], items[index]];
        render();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `${label("remove")}: ${item.file.name}`);
      remove.className = `${btnClass} text-lg leading-none`;
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(item.url);
        items.splice(index, 1);
        render();
      });

      row.append(thumb, info, up, down, remove);
      listEl.append(row);
    });

    dropzone.classList.toggle("hidden", items.length > 0);
    workspace.classList.toggle("hidden", items.length === 0);
  }

  async function addFiles(files: FileList | File[]) {
    errorEl?.classList.add("hidden");
    let failed = false;

    for (const file of Array.from(files)) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        failed = true;
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImage(url);
        items.push({ file, url, width: img.naturalWidth, height: img.naturalHeight });
      } catch {
        URL.revokeObjectURL(url);
        failed = true;
      }
    }

    if (failed) errorEl?.classList.remove("hidden");
    render();
  }

  async function rasterize(item: Item): Promise<ImagePage> {
    const img = await loadImage(item.url);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");

    // JPEG has no alpha channel — transparent PNG/WebP areas land on white.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("encode failed");
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), pxWidth: w, pxHeight: h };
  }

  async function convert() {
    if (items.length === 0) return;
    convertBtn.disabled = true;
    statusEl?.classList.remove("hidden");
    errorEl?.classList.add("hidden");
    invalidateResult();

    try {
      const pages: ImagePage[] = [];
      for (const item of items) {
        pages.push(await rasterize(item));
      }

      const result = buildImagesPdf(pages, {
        pageSize: (pageSizeSel?.value as PageSizeId) ?? "fit",
        orientation: (orientationSel?.value as PageOrientation) ?? "auto",
        marginPt: Number(marginSel?.value) || 0,
      });

      if (!result.ok || !result.pdf) {
        errorEl?.classList.remove("hidden");
        return;
      }

      if (blobUrl) URL.revokeObjectURL(blobUrl);
      // Copy into a fresh ArrayBuffer-backed view so Blob typing is happy across TS lib versions.
      const bytes = new Uint8Array(result.pdf);
      blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = outputFilename(items.map((i) => i.file.name));
      }
      if (resultPages) resultPages.textContent = formatInt(result.pageCount);
      if (resultSize) resultSize.textContent = formatBytes(bytes.length);
      resultEl?.classList.remove("hidden");
    } catch {
      errorEl?.classList.remove("hidden");
    } finally {
      statusEl?.classList.add("hidden");
      convertBtn.disabled = false;
    }
  }

  dropzone.addEventListener("click", () => fileInput.click());
  addBtn?.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    if (fileInput.files?.length) addFiles(fileInput.files);
    fileInput.value = "";
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    if (e.dataTransfer?.files.length) addFiles(e.dataTransfer.files);
  });

  pageSizeSel?.addEventListener("change", () => {
    if (orientationSel) orientationSel.disabled = pageSizeSel.value === "fit";
    invalidateResult();
  });
  orientationSel?.addEventListener("change", invalidateResult);
  marginSel?.addEventListener("change", invalidateResult);
  convertBtn.addEventListener("click", convert);

  if (orientationSel && pageSizeSel) orientationSel.disabled = pageSizeSel.value === "fit";
}
