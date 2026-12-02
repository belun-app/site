import {
  type RotateFormat,
  type RotateLang,
  type TransformState,
  describeTransform,
  getDrawPlan,
  getFormatInfo,
  getRotatedFilename,
  identityState,
  isIdentity,
  needsBackground,
  normalizeHexColor,
  rotateBy,
  setAngle,
  snapAngle,
  toggleFlipH,
  toggleFlipV,
} from "@belun/tool-engines/image/rotate-flip-image";
import { formatBytes } from "../../lib/bytes";
import { bindArrowStep, formatNumber, readNum } from "../../lib/num";

const ACTIVE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 transition-colors";
const IDLE_BTN =
  "px-3 py-1.5 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";

export function mount(container: HTMLElement): void {
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const filenameEl = container.querySelector<HTMLElement>("[data-filename]");
  const changeBtn = container.querySelector<HTMLButtonElement>("[data-change-btn]");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const origDims = container.querySelector<HTMLElement>("[data-orig-dims]");
  const outDims = container.querySelector<HTMLElement>("[data-out-dims]");
  const rotationLabel = container.querySelector<HTMLElement>("[data-rotation-label]");
  const flipLabel = container.querySelector<HTMLElement>("[data-flip-label]");
  const angleSlider = container.querySelector<HTMLInputElement>("[data-angle-slider]");
  const angleInput = container.querySelector<HTMLInputElement>("[data-angle-input]");
  const bgRow = container.querySelector<HTMLElement>("[data-bg-row]");
  const bgColor = container.querySelector<HTMLInputElement>("[data-bg-color]");
  const bgTransparent = container.querySelector<HTMLInputElement>("[data-bg-transparent]");
  const formatBtns = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const actionBtns = container.querySelectorAll<HTMLButtonElement>("[data-action]");
  const downloadLink = container.querySelector<HTMLAnchorElement>("[data-download-link]");
  const outputSize = container.querySelector<HTMLElement>("[data-output-size]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!dropzone || !fileInput || !workspace || !canvas) return;

  const lang: RotateLang = container.dataset.lang === "ru" ? "ru" : "en";
  const t =
    lang === "ru"
      ? {
          download: "Скачать",
          notImage: "Выберите файл изображения.",
          noDecode: "Это изображение не удалось декодировать. Попробуйте JPG, PNG или WebP.",
          noCanvas: "Браузер не смог создать холст для изображения.",
          noEncode: "Не удалось сохранить изображение в этом формате. Попробуйте PNG.",
        }
      : {
          download: "Download",
          notImage: "Please choose an image file.",
          noDecode: "That image could not be decoded. Try a JPG, PNG, or WebP file.",
          noCanvas: "This browser could not open a canvas for the image.",
          noEncode: "Could not encode the image in that format. Try PNG.",
        };

  let bitmap: ImageBitmap | null = null;
  let fileName = "image.jpg";
  let state: TransformState = identityState();
  let format: RotateFormat = "jpeg";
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

  function backgroundFill(): string | null {
    if (!needsBackground(state, format)) return null;
    // Transparent is only an option where the format can store an alpha channel.
    if (bgTransparent?.checked && getFormatInfo(format).supportsAlpha) return null;
    return normalizeHexColor(bgColor?.value ?? "#ffffff");
  }

  function syncControls() {
    const labels = describeTransform(state, lang);
    if (rotationLabel) rotationLabel.textContent = labels.rotation;
    if (flipLabel) flipLabel.textContent = labels.flip;
    if (angleSlider) angleSlider.value = String(state.angle);
    if (angleInput && document.activeElement !== angleInput) {
      angleInput.value = formatNumber(state.angle, { maxDecimals: 1, grouping: false });
    }
    for (const btn of formatBtns) {
      btn.className = btn.dataset.format === format ? ACTIVE_BTN : IDLE_BTN;
    }
    for (const btn of actionBtns) {
      if (btn.dataset.action === "flip-h") btn.className = state.flipH ? ACTIVE_BTN : IDLE_BTN;
      if (btn.dataset.action === "flip-v") btn.className = state.flipV ? ACTIVE_BTN : IDLE_BTN;
    }
    // The background picker only matters when corners are exposed or alpha is lost.
    bgRow?.classList.toggle("hidden", !needsBackground(state, format));
    if (bgTransparent) bgTransparent.disabled = !getFormatInfo(format).supportsAlpha;
  }

  async function render() {
    if (!bitmap) return;
    const token = ++renderToken;
    const plan = getDrawPlan(bitmap.width, bitmap.height, state);
    canvas.width = plan.canvas.width;
    canvas.height = plan.canvas.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      showError(t.noCanvas);
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const fill = backgroundFill();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.setTransform(...plan.matrix);
    ctx.drawImage(bitmap, plan.drawX, plan.drawY, bitmap.width, bitmap.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (outDims) outDims.textContent = `${plan.canvas.width} × ${plan.canvas.height} px`;
    syncControls();
    await updateDownload(token);
  }

  async function updateDownload(token: number) {
    const info = getFormatInfo(format);
    const quality = info.value === "png" ? undefined : 0.92;
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("toBlob returned null"))),
          info.mime,
          quality,
        );
      });
      // A newer render started while this one encoded — drop the stale blob.
      if (token !== renderToken) return;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);
      if (downloadLink) {
        downloadLink.href = blobUrl;
        downloadLink.download = `${getRotatedFilename(fileName, state)}.${info.ext}`;
        downloadLink.textContent = `${t.download} ${info.label}`;
      }
      if (outputSize) outputSize.textContent = formatBytes(blob.size);
      hideError();
    } catch {
      showError(t.noEncode);
    }
  }

  async function loadFile(file: File) {
    if (!file.type.startsWith("image/")) {
      showError(t.notImage);
      return;
    }
    try {
      const next = await createImageBitmap(file);
      bitmap?.close();
      bitmap = next;
    } catch {
      showError(t.noDecode);
      return;
    }
    fileName = file.name;
    state = identityState();
    if (filenameEl) filenameEl.textContent = file.name;
    if (origDims) origDims.textContent = `${bitmap.width} × ${bitmap.height} px`;
    dropzone?.classList.add("hidden");
    workspace?.classList.remove("hidden");
    hideError();
    await render();
  }

  function apply(next: TransformState) {
    state = next;
    void render();
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file);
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
    if (file) void loadFile(file);
  });
  changeBtn?.addEventListener("click", () => fileInput.click());

  for (const btn of actionBtns) {
    btn.addEventListener("click", () => {
      switch (btn.dataset.action) {
        case "left":
          apply(rotateBy(state, -90));
          break;
        case "right":
          apply(rotateBy(state, 90));
          break;
        case "half":
          apply(rotateBy(state, 180));
          break;
        case "flip-h":
          apply(toggleFlipH(state));
          break;
        case "flip-v":
          apply(toggleFlipV(state));
          break;
        case "reset":
          apply(identityState());
          break;
      }
    });
  }

  angleSlider?.addEventListener("input", () => {
    apply(setAngle(state, Number.parseFloat(angleSlider.value)));
  });
  angleSlider?.addEventListener("change", () => {
    // Snap to a clean 90° once the handle is released, so 89.4 lands on 90.
    apply(setAngle(state, snapAngle(Number.parseFloat(angleSlider.value))));
  });
  bindArrowStep(angleInput, { step: 0.5, min: -360, max: 360 });
  angleInput?.addEventListener("input", () => {
    const raw = readNum(angleInput);
    if (Number.isFinite(raw)) apply(setAngle(state, raw));
  });

  for (const btn of formatBtns) {
    btn.addEventListener("click", () => {
      format = (btn.dataset.format as RotateFormat) ?? "jpeg";
      void render();
    });
  }

  bgColor?.addEventListener("input", () => {
    if (bgTransparent) bgTransparent.checked = false;
    void render();
  });
  bgTransparent?.addEventListener("change", () => void render());

  document.addEventListener("keydown", (e) => {
    if (!bitmap || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (e.key === "[") apply(rotateBy(state, -90));
    else if (e.key === "]") apply(rotateBy(state, 90));
    else if (e.key.toLowerCase() === "h") apply(toggleFlipH(state));
    else if (e.key.toLowerCase() === "v") apply(toggleFlipV(state));
    else if (e.key === "0" && !isIdentity(state)) apply(identityState());
  });

  syncControls();
}
