import { findMacros } from "@belun/tool-engines/seo/utm-campaign-url-builder";
import { saveBlob } from "./download";
import type { FormApi } from "./mount";

const QUIET = 4;
const SCALE = 12;

/** The QR code of the finished link: the encoder loads on the first click. */
export function mountQr(container: HTMLElement, form: FormApi, currentUrl: () => string): void {
  const $ = <T extends HTMLElement = HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`);
  const { labels } = form;
  const btn = $<HTMLButtonElement>("data-qr");
  const block = $("data-qr-block");
  const canvas = $<HTMLCanvasElement>("data-qr-canvas");
  const note = $("data-note");
  if (!btn || !block || !canvas) return;

  let open = false;
  let matrix: boolean[][] = [];

  function close() {
    open = false;
    if (block) block.hidden = true;
    btn?.setAttribute("aria-expanded", "false");
  }

  function draw() {
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const total = (matrix.length + QUIET * 2) * SCALE;
    canvas.width = total;
    canvas.height = total;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = "#000";
    matrix.forEach((row, r) => {
      row.forEach((on, c) => {
        if (on) ctx.fillRect((c + QUIET) * SCALE, (r + QUIET) * SCALE, SCALE, SCALE);
      });
    });
  }

  async function refresh() {
    const url = currentUrl();
    if (!url) {
      close();
      return;
    }
    let message = "";
    if (findMacros(url).length) message = labels.qrMacro ?? "";
    else {
      const { generateQrCode } = await import("@belun/tool-engines/utility/qr-code-generator");
      // The link may have changed while the encoder was loading.
      if (!open) return;
      const qr = generateQrCode(currentUrl());
      if (qr.error || !qr.matrix.length) message = labels.qrLong ?? "";
      else matrix = qr.matrix;
    }
    if (message) {
      close();
      if (note) note.textContent = message;
      return;
    }
    if (block) block.hidden = false;
    btn?.setAttribute("aria-expanded", "true");
    draw();
  }

  btn.addEventListener("click", () => {
    if (open) {
      close();
      return;
    }
    open = true;
    if (note) note.textContent = "";
    void refresh();
  });

  form.onChange(() => {
    btn.disabled = !currentUrl();
    if (open) void refresh();
  });

  const name = () => labels.qrName ?? "utm-qr";
  $("data-qr-png")?.addEventListener("click", () => {
    canvas.toBlob((blob) => {
      if (blob) saveBlob(blob, `${name()}.png`);
    }, "image/png");
  });
  $("data-qr-svg")?.addEventListener("click", () => {
    const total = matrix.length + QUIET * 2;
    let path = "";
    matrix.forEach((row, r) => {
      row.forEach((on, c) => {
        if (on) path += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
      });
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${total}v${total}H0z"/><path d="${path}"/></svg>`;
    saveBlob(new Blob([svg], { type: "image/svg+xml" }), `${name()}.svg`);
  });
}
