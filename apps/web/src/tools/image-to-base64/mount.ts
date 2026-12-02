import {
  base64Bytes,
  buildOutputs,
  encodedLength,
  parseDataUri,
  sizeIncreasePercent,
} from "@belun/tool-engines/dev/image-to-base64";
import type { ImageBase64Outputs } from "@belun/tool-engines/dev/image-to-base64";
import { formatBytes } from "../../lib/bytes";
import { bindCopy } from "../../lib/copy";
import { formatPercent } from "../../lib/num";

type OutputKey = keyof ImageBase64Outputs;

// 10 MB — Base64 data URIs balloon by a third and choke the page beyond this.
const MAX_BYTES = 10 * 1024 * 1024;

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const previewImg = container.querySelector<HTMLImageElement>("[data-preview]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-reset]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const originalSizeEl = container.querySelector<HTMLElement>("[data-original-size]");
  const encodedSizeEl = container.querySelector<HTMLElement>("[data-encoded-size]");
  const overheadEl = container.querySelector<HTMLElement>("[data-overhead]");
  // Error texts come from the page (EN defaults); {size} is the file size.
  const d = container.dataset;
  const msg = {
    notImage: d.msgNotImage ?? "Please choose an image file (PNG, JPG, GIF, SVG, WebP, or AVIF).",
    tooBig: d.msgTooBig ?? "That image is {size}. Please choose one under 10 MB.",
    unreadable: d.msgUnreadable ?? "Could not read that image. Try a different file.",
  };
  const mimeEl = container.querySelector<HTMLElement>("[data-mime]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace || !output) return;

  let outputs: ImageBase64Outputs | null = null;
  let currentFormat: OutputKey = "dataUri";

  function showError(msg: string) {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
  }

  function hideError() {
    errorEl?.classList.add("hidden");
  }

  function setFormat(fmt: OutputKey) {
    currentFormat = fmt;
    for (const btn of formatBtns) {
      const active = btn.dataset.format === fmt;
      btn.className = active
        ? "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors"
        : "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
    }
    if (outputs && output) output.value = outputs[fmt];
  }

  function loadFile(file: File) {
    if (!file.type.startsWith("image/")) {
      showError(msg.notImage);
      return;
    }
    if (file.size > MAX_BYTES) {
      showError(msg.tooBig.replace("{size}", formatBytes(file.size)));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === "string" ? reader.result : "";
      const parsed = parseDataUri(dataUri);
      if (!parsed) {
        showError(msg.unreadable);
        return;
      }

      outputs = buildOutputs(dataUri, "", file.name);
      if (previewImg) previewImg.src = dataUri;
      if (filenameEl) filenameEl.textContent = file.name;
      if (mimeEl) mimeEl.textContent = parsed.mime;

      const decodedBytes = base64Bytes(parsed.base64);
      const encodedChars = encodedLength(decodedBytes) || parsed.base64.length;
      if (originalSizeEl) originalSizeEl.textContent = formatBytes(file.size);
      if (encodedSizeEl) encodedSizeEl.textContent = formatBytes(dataUri.length);
      if (overheadEl) {
        overheadEl.textContent = `+${formatPercent(sizeIncreasePercent(decodedBytes, encodedChars))}`;
      }

      dropzone.classList.add("hidden");
      workspace.classList.remove("hidden");
      hideError();
      setFormat(currentFormat);
    };
    reader.onerror = () => showError(msg.unreadable);
    reader.readAsDataURL(file);
  }

  function reset() {
    outputs = null;
    fileInput.value = "";
    if (output) output.value = "";
    workspace.classList.add("hidden");
    dropzone.classList.remove("hidden");
    hideError();
  }

  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadFile(file);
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
    if (file) loadFile(file);
  });

  resetBtn?.addEventListener("click", reset);

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => setFormat((btn.dataset.format as OutputKey) ?? "dataUri"));
  }

  bindCopy(copyBtn, () => output.value);

  setFormat("dataUri");
}
