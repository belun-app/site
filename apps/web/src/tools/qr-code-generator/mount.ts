import { generateQrCode } from "@belun/tool-engines/utility/qr-code-generator";

interface QrStyle {
  fg: string;
  bg: string;
  dotStyle: "square" | "rounded" | "dot";
  finderStyle: "square" | "rounded";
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
  "dark:hover:bg-zinc-700",
];

function setActive(group: Element, value: string) {
  for (const btn of group.querySelectorAll<HTMLButtonElement>("[data-value]")) {
    const active = btn.dataset.value === value;
    for (const c of ACTIVE_CLS) btn.classList.toggle(c, active);
    for (const c of INACTIVE_CLS) btn.classList.toggle(c, !active);
  }
}

function renderSvg(matrix: boolean[][], size: number, style: QrStyle): string {
  const scale = 10;
  const quiet = 4;
  const total = (size + quiet * 2) * scale;

  function isFinderRegion(r: number, c: number): boolean {
    if (r <= 6 && c <= 6) return true;
    if (r <= 6 && c >= size - 7) return true;
    if (r >= size - 7 && c <= 6) return true;
    return false;
  }

  const dots: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinderRegion(r, c) || !matrix[r][c]) continue;
      const x = (c + quiet) * scale;
      const y = (r + quiet) * scale;
      if (style.dotStyle === "dot") {
        dots.push(`<circle cx="${x + scale / 2}" cy="${y + scale / 2}" r="${scale * 0.44}"/>`);
      } else {
        const rx = style.dotStyle === "rounded" ? scale * 0.32 : 0;
        dots.push(
          `<rect x="${x}" y="${y}" width="${scale}" height="${scale}"${rx ? ` rx="${rx}"` : ""}/>`,
        );
      }
    }
  }

  const finders: string[] = [];
  for (const [fr, fc] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ]) {
    const x = (fc + quiet) * scale;
    const y = (fr + quiet) * scale;
    const w = 7 * scale;
    const rounded = style.finderStyle === "rounded";
    const r1 = rounded ? scale * 1.6 : 0;
    const r2 = rounded ? scale * 0.9 : 0;
    finders.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${w}"${r1 ? ` rx="${r1}"` : ""} fill="${style.fg}"/>` +
        `<rect x="${x + scale}" y="${y + scale}" width="${5 * scale}" height="${5 * scale}"${r2 ? ` rx="${r2}"` : ""} fill="${style.bg}"/>` +
        `<rect x="${x + 2 * scale}" y="${y + 2 * scale}" width="${3 * scale}" height="${3 * scale}"${r2 ? ` rx="${r2}"` : ""} fill="${style.fg}"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}"><rect width="${total}" height="${total}" fill="${style.bg}"/><g fill="${style.fg}">${dots.join("")}</g>${finders.join("")}</svg>`;
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportRaster(svg: string, format: "png" | "jpeg", filename: string) {
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const px = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, px, px);
    URL.revokeObjectURL(url);
    canvas.toBlob(
      (b) => {
        if (!b) return;
        triggerDownload(URL.createObjectURL(b), filename);
      },
      `image/${format}`,
      0.95,
    );
  };
  img.src = url;
}

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>("[data-input]");
  const btnGenerate = container.querySelector<HTMLButtonElement>("[data-btn-generate]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const downloadRow = container.querySelector<HTMLElement>("[data-download-row]");
  const fgInput = container.querySelector<HTMLInputElement>("[data-fg]");
  const bgInput = container.querySelector<HTMLInputElement>("[data-bg]");
  const dotGroup = container.querySelector("[data-dot-style]");
  const finderGroup = container.querySelector("[data-finder-style]");

  if (!input || !btnGenerate || !output || !errorEl || !downloadRow) return;

  const out = output;
  const err = errorEl;
  const dl = downloadRow;

  let lastMatrix: boolean[][] | null = null;
  let lastSize = 0;
  const style: QrStyle = {
    fg: "#000000",
    bg: "#ffffff",
    dotStyle: "square",
    finderStyle: "square",
  };

  function redraw() {
    if (!lastMatrix) return;
    out.innerHTML = renderSvg(lastMatrix, lastSize, style);
    out.style.background = style.bg;
  }

  dotGroup?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (!btn?.dataset.value) return;
    style.dotStyle = btn.dataset.value as QrStyle["dotStyle"];
    setActive(dotGroup, btn.dataset.value);
    redraw();
  });

  finderGroup?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-value]");
    if (!btn?.dataset.value) return;
    style.finderStyle = btn.dataset.value as QrStyle["finderStyle"];
    setActive(finderGroup, btn.dataset.value);
    redraw();
  });

  fgInput?.addEventListener("input", () => {
    style.fg = fgInput.value;
    redraw();
  });

  bgInput?.addEventListener("input", () => {
    style.bg = bgInput.value;
    out.style.background = style.bg;
    redraw();
  });

  function generate() {
    const text = input.value.trim();
    if (!text) {
      out.innerHTML = "";
      out.style.background = "";
      err.textContent = "";
      dl.classList.add("hidden");
      lastMatrix = null;
      return;
    }
    const result = generateQrCode(text);
    if (result.error) {
      err.textContent = result.error;
      out.innerHTML = "";
      dl.classList.add("hidden");
      lastMatrix = null;
      return;
    }
    err.textContent = "";
    lastMatrix = result.matrix;
    lastSize = result.size;
    redraw();
    dl.classList.remove("hidden");
  }

  btnGenerate.addEventListener("click", generate);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") generate();
  });

  container.querySelector("[data-btn-svg]")?.addEventListener("click", () => {
    if (!lastMatrix) return;
    const svg = renderSvg(lastMatrix, lastSize, style);
    triggerDownload(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), "qrcode.svg");
  });

  container.querySelector("[data-btn-png]")?.addEventListener("click", () => {
    if (!lastMatrix) return;
    exportRaster(renderSvg(lastMatrix, lastSize, style), "png", "qrcode.png");
  });

  container.querySelector("[data-btn-jpg]")?.addEventListener("click", () => {
    if (!lastMatrix) return;
    exportRaster(renderSvg(lastMatrix, lastSize, style), "jpeg", "qrcode.jpg");
  });
}
