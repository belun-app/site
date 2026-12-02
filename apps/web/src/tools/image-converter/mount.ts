// _zip is not a package export; the HEIC engine re-exports it (tree-shaken).
import { buildZip } from "@belun/tool-engines/image/heic-to-jpg-converter";
import {
  DEFAULT_QUALITY,
  FORMAT_OPTIONS,
  type OutputFormat,
  classifyInput,
  formatOption,
  getOutputFilename,
  isEncodedAs,
  uniqueNames,
} from "@belun/tool-engines/image/image-converter";
import { formatBytes } from "../../lib/bytes";
import { formatPercent } from "../../lib/num";

interface Item {
  file: File;
  originalUrl: string;
  blob: Blob | null;
  blobUrl: string;
  outName: string;
  error: string;
}

const BTN_ACTIVE =
  "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors";
const BTN_IDLE =
  "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";

export function mount(container: HTMLElement): void {
  const d = container.dataset;
  const msg = {
    smaller: d.msgSmaller ?? "{percent} smaller",
    larger: d.msgLarger ?? "{percent} larger",
    download: d.msgDownload ?? "Download {format}",
    notImage: d.msgNotImage ?? "{name} is not an image — skipped.",
    heic: d.msgHeic ?? "{name} is HEIC: use the HEIC to JPG converter for iPhone photos.",
    readFailed: d.msgReadFailed ?? "Could not read this image.",
    unsupported: d.msgUnsupported ?? "This browser cannot save {format}.",
    progress: d.msgProgress ?? "Converting {n} of {total}…",
    zip: d.msgZip ?? "Download all ({count}) as ZIP",
    zipName: d.msgZipName ?? "converted-images.zip",
  };
  const q = <T extends Element>(sel: string) => container.querySelector<T>(sel);
  const dropzone = q<HTMLElement>("[data-dropzone]");
  const fileInput = q<HTMLInputElement>("[data-file-input]");
  const workspace = q<HTMLElement>("[data-workspace]");
  const filenameEl = q<HTMLElement>("[data-filename]");
  const changeBtn = q<HTMLButtonElement>("[data-change-btn]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const qualityGroup = q<HTMLElement>("[data-quality-group]");
  const qualityRange = q<HTMLInputElement>("[data-quality]");
  const qualityLabel = q<HTMLElement>("[data-quality-label]");
  const originalImg = q<HTMLImageElement>("[data-original-img]");
  const originalSize = q<HTMLElement>("[data-original-size]");
  const convertedImg = q<HTMLImageElement>("[data-converted-img]");
  const convertedSize = q<HTMLElement>("[data-converted-size]");
  const convertingEl = q<HTMLElement>("[data-converting]");
  const progressEl = q<HTMLElement>("[data-progress]");
  const downloadArea = q<HTMLElement>("[data-download-area]");
  const downloadLink = q<HTMLAnchorElement>("[data-download-link]");
  const zipBtn = q<HTMLButtonElement>("[data-zip]");
  const list = q<HTMLElement>("[data-list]");
  const rowTemplate = q<HTMLTemplateElement>("[data-row-template]");
  const errorEl = q<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace) return;

  let items: Item[] = [];
  let selected = 0;
  let currentFormat: OutputFormat = "jpeg";
  let run = 0;
  let qualityTimer: ReturnType<typeof setTimeout> | null = null;

  // A canvas asked for a format it cannot encode returns a PNG instead of failing, so a
  // format is only offered once a 1×1 test encode comes back with the right MIME type.
  for (const option of FORMAT_OPTIONS) {
    if (option.universal) continue;
    const btn = [...formatBtns].find((b) => b.dataset.format === option.value);
    if (!btn) continue;
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    probe.toBlob((blob) => {
      if (blob && blob.size > 0 && isEncodedAs(option.value, blob.type)) {
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
        btn.querySelector("[data-probe-bar]")?.remove();
        btn.className = option.value === currentFormat ? BTN_ACTIVE : BTN_IDLE;
        btn.setAttribute("aria-pressed", String(option.value === currentFormat));
      } else {
        btn.remove();
      }
    }, option.mime);
  }

  const fill = (template: string, values: Record<string, string>) =>
    template.replace(/\{(\w+)\}/g, (m, key: string) => values[key] ?? m);

  function sizeDelta(original: number, converted: number): string {
    const pct = Math.round(((converted - original) / original) * 100);
    return pct <= 0
      ? fill(msg.smaller, { percent: formatPercent(Math.abs(pct)) })
      : fill(msg.larger, { percent: formatPercent(pct) });
  }

  function setError(text: string) {
    if (!errorEl) return;
    errorEl.textContent = text;
    errorEl.classList.toggle("hidden", text === "");
  }

  function setFormat(fmt: OutputFormat) {
    currentFormat = fmt;
    for (const btn of formatBtns) {
      if (btn.disabled) continue;
      const active = btn.dataset.format === fmt;
      btn.className = active ? BTN_ACTIVE : BTN_IDLE;
      btn.setAttribute("aria-pressed", String(active));
    }
    qualityGroup?.classList.toggle("hidden", !formatOption(fmt).supportsQuality);
    if (items.length) void convertAll();
  }

  function clearItems() {
    for (const item of items) {
      URL.revokeObjectURL(item.originalUrl);
      if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
    }
    items = [];
    selected = 0;
  }

  function loadFiles(files: FileList | File[] | null | undefined) {
    const picked = files ? [...files] : [];
    if (picked.length === 0) return;
    const problems: string[] = [];
    const accepted: File[] = [];
    for (const file of picked) {
      const kind = classifyInput(file.name, file.type);
      if (kind === "image") accepted.push(file);
      else problems.push(fill(kind === "heic" ? msg.heic : msg.notImage, { name: file.name }));
    }
    // A rejected pick never leaves the previous result on screen under the old name.
    run++;
    clearItems();
    setError(problems.join(" "));
    if (accepted.length === 0) {
      workspace?.classList.add("hidden");
      dropzone?.classList.remove("hidden");
      return;
    }
    items = accepted.map((file) => ({
      file,
      originalUrl: URL.createObjectURL(file),
      blob: null,
      blobUrl: "",
      outName: "",
      error: "",
    }));
    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
    render();
    void convertAll();
  }

  async function encode(item: Item, format: OutputFormat, quality: number | undefined) {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(item.file);
    } catch {
      return { error: msg.readFailed };
    }
    const option = formatOption(format);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { error: msg.readFailed };
    }
    if (!option.alpha) {
      // JPEG has no alpha channel: without a matte the transparent pixels turn black.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, option.mime, quality),
    );
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) return { error: msg.readFailed };
    if (!isEncodedAs(format, blob.type))
      return { error: fill(msg.unsupported, { format: option.label }) };
    return { blob };
  }

  async function convertAll() {
    const myRun = ++run;
    const format = currentFormat;
    const option = formatOption(format);
    const quality = option.supportsQuality
      ? Number(qualityRange?.value ?? DEFAULT_QUALITY) / 100
      : undefined;
    for (const item of items) {
      item.blob = null;
      item.error = "";
    }
    render();
    const batch = items;
    for (let i = 0; i < batch.length; i++) {
      if (progressEl && batch.length > 1) {
        progressEl.textContent = fill(msg.progress, {
          n: String(i + 1),
          total: String(batch.length),
        });
        progressEl.classList.remove("hidden");
      }
      const item = batch[i];
      const result = await encode(item, format, quality);
      if (myRun !== run) return; // a newer format, quality or file pick took over
      if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
      item.blobUrl = "";
      if ("blob" in result && result.blob) {
        item.blob = result.blob;
        item.blobUrl = URL.createObjectURL(result.blob);
        item.outName = getOutputFilename(item.file.name, format);
      } else {
        item.error = result.error ?? msg.readFailed;
      }
      render();
    }
    progressEl?.classList.add("hidden");
    const ready = items.filter((it) => it.blob);
    const names = uniqueNames(ready.map((it) => it.outName));
    ready.forEach((it, i) => {
      it.outName = names[i];
    });
    render();
  }

  function render() {
    const item = items[selected];
    if (!item) return;
    const busy = !item.blob && !item.error;
    if (filenameEl) filenameEl.textContent = item.file.name;
    if (originalImg && originalImg.src !== item.originalUrl) originalImg.src = item.originalUrl;
    if (originalSize) originalSize.textContent = formatBytes(item.file.size);
    convertingEl?.classList.toggle("hidden", !busy);
    convertedImg?.classList.toggle("opacity-30", busy || !!item.error);
    if (item.blob && convertedImg && convertedImg.src !== item.blobUrl) {
      convertedImg.src = item.blobUrl;
    }
    if (convertedSize) {
      convertedSize.textContent = item.blob
        ? `${formatBytes(item.blob.size)} · ${sizeDelta(item.file.size, item.blob.size)}`
        : item.error;
      convertedSize.classList.toggle("text-red-600", !!item.error);
      convertedSize.classList.toggle("dark:text-red-400", !!item.error);
    }
    if (downloadLink && item.blob) {
      downloadLink.href = item.blobUrl;
      downloadLink.download = item.outName;
      downloadLink.textContent = fill(msg.download, { format: formatOption(currentFormat).label });
    }
    downloadArea?.classList.toggle("hidden", !item.blob);

    const ready = items.filter((it) => it.blob).length;
    if (zipBtn) {
      zipBtn.classList.toggle("hidden", items.length < 2);
      zipBtn.disabled = ready < 2;
      zipBtn.textContent = fill(msg.zip, { count: String(ready) });
    }
    renderList();
  }

  function renderList() {
    if (!list || !rowTemplate) return;
    list.classList.toggle("hidden", items.length < 2);
    list.replaceChildren();
    if (items.length < 2) return;
    items.forEach((item, i) => {
      const node = rowTemplate.content.firstElementChild?.cloneNode(true) as HTMLElement | null;
      if (!node) return;
      const pick = node.querySelector<HTMLButtonElement>("[data-row-pick]");
      if (pick) {
        pick.textContent = item.file.name;
        pick.setAttribute("aria-current", String(i === selected));
        pick.classList.toggle("font-semibold", i === selected);
        pick.addEventListener("click", () => {
          selected = i;
          render();
        });
      }
      const meta = node.querySelector<HTMLElement>("[data-row-meta]");
      if (meta) {
        meta.textContent = item.blob
          ? `${formatBytes(item.file.size)} → ${formatBytes(item.blob.size)}`
          : item.error || "…";
        meta.classList.toggle("text-red-600", !!item.error);
      }
      const link = node.querySelector<HTMLAnchorElement>("[data-row-download]");
      if (link) {
        if (item.blob) {
          link.href = item.blobUrl;
          link.download = item.outName;
          link.setAttribute("aria-label", `${link.textContent?.trim()} ${item.outName}`);
        } else {
          link.remove();
        }
      }
      list.appendChild(node);
    });
  }

  zipBtn?.addEventListener("click", async () => {
    const ready = items.filter((it) => it.blob);
    if (ready.length < 2) return;
    const entries = await Promise.all(
      ready.map(async (it) => ({
        name: it.outName,
        data: new Uint8Array(await (it.blob as Blob).arrayBuffer()),
      })),
    );
    const url = URL.createObjectURL(
      new Blob([buildZip(entries) as BlobPart], { type: "application/zip" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = msg.zipName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    loadFiles(fileInput.files);
    fileInput.value = "";
  });
  for (const zone of [dropzone, workspace]) {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("border-zinc-500");
    });
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("border-zinc-500");
      loadFiles(e.dataTransfer?.files);
    });
  }
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  changeBtn?.addEventListener("click", () => fileInput.click());

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => {
      if (!btn.disabled) setFormat(btn.dataset.format as OutputFormat);
    });
  }

  qualityRange?.addEventListener("input", () => {
    if (qualityLabel) qualityLabel.textContent = `${qualityRange.value}%`;
    if (items.length) {
      if (qualityTimer) clearTimeout(qualityTimer);
      qualityTimer = setTimeout(() => void convertAll(), 400);
    }
  });

  setFormat("jpeg");
}
