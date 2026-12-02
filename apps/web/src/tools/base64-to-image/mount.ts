import { decodeBase64Image, suggestFilename } from "@belun/tool-engines/convert/base64-to-image";
import type { DecodedBase64Image } from "@belun/tool-engines/convert/base64-to-image";
import { formatBytes } from "../../lib/bytes";
import { formatInt } from "../../lib/num";

type ExportFormat = "original" | "png" | "jpg";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const pasteBtn = container.querySelector<HTMLButtonElement>("[data-paste]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const previewImg = container.querySelector<HTMLImageElement>("[data-preview]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const formatEl = container.querySelector<HTMLElement>("[data-format]");
  const sizeEl = container.querySelector<HTMLElement>("[data-size]");
  const dimensionsEl = container.querySelector<HTMLElement>("[data-dimensions]");
  const mimeEl = container.querySelector<HTMLElement>("[data-mime]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-export]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download]");

  if (!input || !workspace || !previewImg) return;

  let current: DecodedBase64Image | null = null;
  let exportFormat: ExportFormat = "original";
  let objectUrl: string | null = null;

  function revoke() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }

  function showError(message: string) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.classList.toggle("hidden", !message);
  }

  function setExportActive() {
    for (const btn of formatBtns) {
      const active = btn.dataset.export === exportFormat;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
  }

  /**
   * Re-encode the decoded image through a canvas when the user wants a different
   * container. SVG and the original format skip the canvas entirely.
   */
  function updateDownload() {
    if (!current?.ok || !downloadLink) return;

    const canReencode =
      exportFormat !== "original" &&
      current.mime !== "image/svg+xml" &&
      previewImg.naturalWidth > 0;

    if (!canReencode) {
      revoke();
      downloadLink.href = current.dataUri;
      downloadLink.download = suggestFilename(current.extension);
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = previewImg.naturalWidth;
    canvas.height = previewImg.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // JPG has no alpha channel, so transparent pixels would go black without this.
    if (exportFormat === "jpg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(previewImg, 0, 0);

    const mime = exportFormat === "jpg" ? "image/jpeg" : "image/png";
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        revoke();
        objectUrl = URL.createObjectURL(blob);
        downloadLink.href = objectUrl;
        downloadLink.download = suggestFilename(exportFormat === "jpg" ? "jpg" : "png");
      },
      mime,
      0.92,
    );
  }

  function render() {
    const result = decodeBase64Image(input.value);
    current = result;

    if (!input.value.trim()) {
      workspace.classList.add("hidden");
      showError("");
      return;
    }

    if (!result.ok) {
      workspace.classList.add("hidden");
      showError(result.error || "Could not read that Base64 string.");
      return;
    }

    showError("");
    workspace.classList.remove("hidden");
    previewImg.src = result.dataUri;
    if (formatEl) formatEl.textContent = result.extension.toUpperCase();
    if (sizeEl) sizeEl.textContent = formatBytes(result.bytes);
    if (mimeEl) mimeEl.textContent = result.mime;
    if (dimensionsEl) dimensionsEl.textContent = "—";
    updateDownload();
  }

  previewImg.addEventListener("load", () => {
    if (dimensionsEl) {
      const { naturalWidth: w, naturalHeight: h } = previewImg;
      dimensionsEl.textContent = w && h ? `${formatInt(w)} × ${formatInt(h)}` : "—";
    }
    updateDownload();
  });

  previewImg.addEventListener("error", () => {
    workspace.classList.add("hidden");
    showError("The Base64 decoded, but the browser could not render it as an image.");
  });

  input.addEventListener("input", render);

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    revoke();
    render();
    input.focus();
  });

  pasteBtn?.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        input.value = text;
        render();
      }
    } catch {
      input.focus();
    }
  });

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      input.value = typeof reader.result === "string" ? reader.result : "";
      render();
    };
    reader.onerror = () => showError("Could not read that file.");
    reader.readAsText(file);
    fileInput.value = "";
  });

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => {
      exportFormat = (btn.dataset.export as ExportFormat) ?? "original";
      setExportActive();
      updateDownload();
    });
  }

  setExportActive();
  render();
}
