import {
  FAVICON_SIZES,
  ICO_SIZES,
  OPAQUE_SIZES,
  buildFaviconBundle,
  getInitials,
  pickTextColor,
} from "@belun/tool-engines/dev/favicon-generator";
import { bindCopy } from "../../lib/copy";
import { plural } from "../../lib/plural";

type Mode = "text" | "image";
type Shape = "square" | "rounded" | "circle";

interface Design {
  mode: Mode;
  text: string;
  bg: string;
  shape: Shape;
  image: HTMLImageElement | null;
}

const ACTIVE_CLS = [
  "bg-zinc-900",
  "dark:bg-zinc-100",
  "text-white",
  "dark:text-zinc-900",
  "border-transparent",
];
const INACTIVE_CLS = [
  "border-zinc-200",
  "dark:border-zinc-700",
  "text-zinc-600",
  "dark:text-zinc-400",
  "hover:bg-zinc-100",
  "dark:hover:bg-zinc-800",
];

function setActive(group: Element, value: string) {
  for (const btn of group.querySelectorAll<HTMLButtonElement>("[data-value]")) {
    const active = btn.dataset.value === value;
    for (const c of ACTIVE_CLS) btn.classList.toggle(c, active);
    for (const c of INACTIVE_CLS) btn.classList.toggle(c, !active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

/**
 * How one size is drawn. The favicon sizes follow the chosen shape; the iPhone icon and
 * the maskable Android icon are opaque full squares (iOS paints transparent corners black,
 * Android cuts the maskable icon itself). `safe` is the diameter of the circle the content
 * must stay inside, as a share of the side: 0.8 for the maskable icon (the W3C safe zone),
 * 1 where nothing is cut.
 */
interface Variant {
  opaque: boolean;
  safe: number;
}
const SHAPED: Variant = { opaque: false, safe: 1 };
function variantFor(size: number): Variant {
  if (!OPAQUE_SIZES.includes(size)) return SHAPED;
  return { opaque: true, safe: size === 512 ? 0.8 : 1 };
}

function tracePath(ctx: CanvasRenderingContext2D, size: number, shape: Shape) {
  ctx.beginPath();
  if (shape === "circle") {
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    return;
  }
  if (shape === "rounded") {
    const r = size * 0.2;
    ctx.moveTo(r, 0);
    ctx.arcTo(size, 0, size, size, r);
    ctx.arcTo(size, size, 0, size, r);
    ctx.arcTo(0, size, 0, 0, r);
    ctx.arcTo(0, 0, size, 0, r);
    ctx.closePath();
    return;
  }
  ctx.rect(0, 0, size, size);
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  size: number,
  design: Design,
  variant: Variant = SHAPED,
) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  if (!variant.opaque) {
    tracePath(ctx, size, design.shape);
    ctx.clip();
  }

  if (design.mode === "image" && design.image) {
    const img = design.image;
    if (variant.opaque) {
      // A logo with transparency gets a white plate; the whole logo stays visible. In the
      // maskable icon the logo's box must fit inside the safe-zone circle, so its side is
      // the circle's diameter / √2; elsewhere it keeps a 5% margin on each side.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      const box = variant.safe < 1 ? (size * variant.safe) / Math.SQRT2 : size * 0.9;
      const scale = Math.min(box / img.width, box / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    } else {
      const scale = Math.max(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    }
  } else {
    ctx.fillStyle = design.bg;
    ctx.fillRect(0, 0, size, size);

    const initials = getInitials(design.text) || "A";
    const fontSize = Math.round(
      size *
        variant.safe *
        ([...initials].length >= 2 && !/\p{Extended_Pictographic}/u.test(initials) ? 0.44 : 0.6),
    );
    ctx.fillStyle = pickTextColor(design.bg);
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, size / 2, size / 2 + size * 0.03);
  }

  ctx.restore();
}

function renderToPng(size: number, design: Design): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(new Uint8Array());
  drawTile(ctx, size, design, variantFor(size));
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(new Uint8Array());
        return;
      }
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
    }, "image/png");
  });
}

function triggerDownload(data: Uint8Array, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mount(container: HTMLElement): void {
  const preview = container.querySelector<HTMLCanvasElement>("[data-preview]");
  const textInput = container.querySelector<HTMLInputElement>("[data-text]");
  const bgInput = container.querySelector<HTMLInputElement>("[data-bg]");
  const shapeGroup = container.querySelector("[data-shape]");
  const modeGroup = container.querySelector("[data-mode]");
  const textControls = container.querySelector<HTMLElement>("[data-text-controls]");
  const imageControls = container.querySelector<HTMLElement>("[data-image-controls]");
  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file]");
  const fileHint = container.querySelector<HTMLElement>("[data-file-hint]");
  const siteNameInput = container.querySelector<HTMLInputElement>("[data-site-name]");
  const btnGenerate = container.querySelector<HTMLButtonElement>("[data-btn-generate]");
  const btnIco = container.querySelector<HTMLButtonElement>("[data-btn-ico]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const htmlBox = container.querySelector<HTMLElement>("[data-html]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy-html]");

  if (!preview || !textInput || !bgInput) return;

  /** Status texts come from the page (`data-msg-*`), so the RU page speaks Russian. */
  const ds = container.dataset;
  const msg = (key: string, fallback: string) => ds[key] || fallback;

  const design: Design = {
    mode: "text",
    text: textInput.value || "B",
    bg: bgInput.value || "#2563eb",
    shape: "rounded",
    image: null,
  };

  const previewCtx = preview.getContext("2d");

  function renderPreview() {
    if (!previewCtx || !preview) return;
    drawTile(previewCtx, preview.width, design);
  }

  function canGenerate(): boolean {
    if (design.mode === "image") return design.image !== null;
    return design.text.trim().length > 0;
  }

  function refreshButtons() {
    const ok = canGenerate();
    if (btnGenerate) btnGenerate.disabled = !ok;
    if (btnIco) btnIco.disabled = !ok;
  }

  function setStatus(msg: string) {
    if (status) status.textContent = msg;
  }

  textInput.addEventListener("input", () => {
    design.text = textInput.value;
    renderPreview();
    refreshButtons();
  });

  bgInput.addEventListener("input", () => {
    design.bg = bgInput.value;
    renderPreview();
  });

  shapeGroup?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (!btn?.dataset.value) return;
    design.shape = btn.dataset.value as Shape;
    setActive(shapeGroup, btn.dataset.value);
    renderPreview();
  });

  modeGroup?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (!btn?.dataset.value) return;
    design.mode = btn.dataset.value as Mode;
    setActive(modeGroup, btn.dataset.value);
    textControls?.classList.toggle("hidden", design.mode !== "text");
    imageControls?.classList.toggle("hidden", design.mode !== "image");
    renderPreview();
    refreshButtons();
  });

  function loadImage(file: File) {
    if (!file.type.startsWith("image/")) {
      setStatus(msg("msgNotImage", "Please choose an image file (PNG, JPG, SVG, WebP)."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      design.image = img;
      URL.revokeObjectURL(url);
      setStatus("");
      if (fileHint) fileHint.textContent = `${file.name} — ${img.width}×${img.height}px`;
      renderPreview();
      refreshButtons();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus(msg("msgBadImage", "Could not read that image. Try a PNG or JPG."));
    };
    img.src = url;
  }

  dropzone?.addEventListener("click", () => fileInput?.click());
  // The drop zone is a button for the keyboard too: Enter or Space opens the file picker.
  dropzone?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput?.click();
    }
  });
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadImage(file);
  });
  dropzone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-zinc-500");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("border-zinc-500"));
  dropzone?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-zinc-500");
    const file = e.dataTransfer?.files[0];
    if (file) loadImage(file);
  });

  async function renderAll(sizes: number[]): Promise<Map<number, Uint8Array>> {
    const pngs = new Map<number, Uint8Array>();
    for (const size of sizes) {
      pngs.set(size, await renderToPng(size, design));
    }
    return pngs;
  }

  /** The app name for the manifest: the site-name field, else the favicon text. */
  function siteName(): string {
    return siteNameInput?.value.trim() || (design.mode === "text" ? design.text : "") || "My Site";
  }

  const themeColor = () => (design.mode === "text" ? design.bg : "#ffffff");

  btnGenerate?.addEventListener("click", async () => {
    if (!canGenerate()) return;
    setStatus(msg("msgRendering", "Rendering all sizes…"));
    btnGenerate.disabled = true;
    try {
      const pngs = await renderAll(FAVICON_SIZES.map((s) => s.size));
      const bundle = buildFaviconBundle(pngs, siteName(), themeColor());
      triggerDownload(bundle.zip, "favicons.zip", "application/zip");
      const n = bundle.files.length;
      setStatus(
        msg(
          "msgZipDone",
          "Downloaded favicons.zip — {count} files, ready to drop into your site root.",
        )
          .replace("{count}", String(n))
          .replace("{files}", plural(n, ds.formsFiles)),
      );
    } finally {
      btnGenerate.disabled = !canGenerate();
    }
  });

  btnIco?.addEventListener("click", async () => {
    if (!canGenerate()) return;
    setStatus(msg("msgBuildingIco", "Building favicon.ico…"));
    btnIco.disabled = true;
    try {
      // The .ico holds 16, 32 and 48 only: no need to draw the other sizes.
      const pngs = await renderAll(ICO_SIZES);
      const bundle = buildFaviconBundle(pngs, siteName(), themeColor());
      triggerDownload(bundle.ico, "favicon.ico", "image/x-icon");
      setStatus(msg("msgIcoDone", "Downloaded favicon.ico (16 + 32 + 48 px)."));
    } finally {
      btnIco.disabled = !canGenerate();
    }
  });

  for (const group of [modeGroup, shapeGroup]) {
    const on = group?.querySelector<HTMLElement>("[data-value].bg-zinc-900");
    if (group && on?.dataset.value) setActive(group, on.dataset.value);
  }

  bindCopy(copyBtn, () => htmlBox?.textContent ?? "");

  renderPreview();
  refreshButtons();
}
