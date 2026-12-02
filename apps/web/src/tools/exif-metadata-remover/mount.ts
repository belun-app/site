import { getCleanFilename, stripMetadata } from "@belun/tool-engines/image/exif-metadata-remover";
import { formatBytes } from "../../lib/bytes";

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const originalSizeEl = container.querySelector<HTMLElement>("[data-original-size]");
  const gpsWarning = container.querySelector<HTMLElement>("[data-gps-warning]");
  const fieldsWrap = container.querySelector<HTMLElement>("[data-fields-wrap]");
  const fieldsEl = container.querySelector<HTMLElement>("[data-fields]");
  const removedWrap = container.querySelector<HTMLElement>("[data-removed-wrap]");
  const removedEl = container.querySelector<HTMLElement>("[data-removed]");
  const noneEl = container.querySelector<HTMLElement>("[data-none]");
  const savedEl = container.querySelector<HTMLElement>("[data-saved]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change-btn]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace) return;

  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }
  const label = (key: string) => labels[key] ?? key;

  let blobUrl: string | null = null;

  function showError(kind: string) {
    if (!errorEl) return;
    const message =
      kind === "unsupported"
        ? (errorEl.dataset.msgUnsupported ?? "")
        : (errorEl.dataset.msgCorrupt ?? "");
    errorEl.textContent = message;
    errorEl.classList.remove("hidden");
  }

  async function processFile(file: File) {
    errorEl?.classList.add("hidden");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = stripMetadata(bytes);

    if (!result.ok || !result.cleaned) {
      workspace?.classList.add("hidden");
      dropzone?.classList.remove("hidden");
      showError(result.error);
      return;
    }

    if (filenameEl) filenameEl.textContent = file.name;
    if (originalSizeEl) originalSizeEl.textContent = formatBytes(result.originalBytes);

    gpsWarning?.classList.toggle("hidden", !result.hadGps);

    if (fieldsEl) {
      fieldsEl.innerHTML = "";
      for (const field of result.fields) {
        const row = document.createElement("div");
        row.className = "flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-1.5";
        const keyEl = document.createElement("span");
        keyEl.className = "text-zinc-500 dark:text-zinc-400";
        keyEl.textContent = label(field.key);
        const valueEl = document.createElement("span");
        valueEl.className =
          field.key === "gps"
            ? "font-medium text-amber-600 dark:text-amber-400"
            : "font-medium text-zinc-900 dark:text-zinc-100";
        valueEl.textContent = field.value;
        row.append(keyEl, valueEl);
        fieldsEl.appendChild(row);
      }
    }
    fieldsWrap?.classList.toggle("hidden", result.fields.length === 0);

    if (removedEl) {
      removedEl.innerHTML = "";
      for (const key of result.removed) {
        const chip = document.createElement("span");
        chip.className =
          "inline-flex items-center rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300";
        chip.textContent = label(key);
        removedEl.appendChild(chip);
      }
    }
    removedWrap?.classList.toggle("hidden", result.removed.length === 0);
    noneEl?.classList.toggle("hidden", result.removed.length > 0);

    if (savedEl) {
      savedEl.textContent = `${formatBytes(result.cleanedBytes)} (−${formatBytes(
        result.originalBytes - result.cleanedBytes,
      )})`;
    }

    if (blobUrl) URL.revokeObjectURL(blobUrl);
    const mime = result.format === "png" ? "image/png" : "image/jpeg";
    // Copy into a fresh ArrayBuffer-backed view so Blob typing is happy across TS lib versions.
    const cleanedCopy = new Uint8Array(result.cleaned);
    blobUrl = URL.createObjectURL(new Blob([cleanedCopy], { type: mime }));
    if (downloadLink) {
      downloadLink.href = blobUrl;
      downloadLink.download = getCleanFilename(file.name);
    }

    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
  }

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) processFile(file);
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    const file = e.dataTransfer?.files[0];
    if (file) processFile(file);
  });

  changeBtn?.addEventListener("click", () => fileInput.click());
}
