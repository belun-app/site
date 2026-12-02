import {
  type BarcodeSymbology,
  type Decoded,
  decodeImage,
  expandUpcE,
  splitGs1,
} from "@belun/tool-engines/utility/barcode-generator";
import { bindCopy } from "../../lib/copy";
import { onPageLeave, stopStream } from "../../lib/media";
import { fill } from "./labels";
import { type BarcodeApi, visible } from "./mount";

const MAX_SIDE = 1600;
const VIDEO_SIDE = 800;

const btnClass =
  "min-h-11 px-4 py-2 text-sm font-medium rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";

/** The form value that makes a decoded barcode again. */
function formValue(d: Decoded): { symbology: BarcodeSymbology; value: string } {
  if (d.format === "gs1128") {
    const parts = splitGs1(d.text);
    if (parts)
      return { symbology: "gs1128", value: parts.map((p) => `(${p.ai})${p.value}`).join("") };
    return { symbology: "code128", value: d.text.split("\u001d").join("") };
  }
  if (d.format === "itf")
    return { symbology: d.text.length === 14 ? "itf14" : "itf", value: d.text };
  if (d.format === "ean13" && /^97[89]/.test(d.text)) return { symbology: "isbn", value: d.text };
  if (d.format === "code128") {
    const control = [...d.text].some((c) => c.charCodeAt(0) < 32);
    if (!control) return { symbology: "code128", value: d.text };
    const value = [...d.text]
      .map((c) => {
        const code = c.charCodeAt(0);
        if (c === "\\") return "\\\\";
        if (c === "\t") return "\\t";
        if (c === "\r") return "\\r";
        if (c === "\n") return "\\n";
        return code < 32 ? `\\x${code.toString(16).padStart(2, "0")}` : c;
      })
      .join("");
    return { symbology: "code128", value };
  }
  return { symbology: d.format as BarcodeSymbology, value: d.text };
}

export function mountRead(container: HTMLElement, api: BarcodeApi): void {
  const $ = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[data-${attr}]`);
  const status = $("read-status");
  const results = $("read-results");
  const drop = $("drop");
  const file = $<HTMLInputElement>("read-file");
  const cameraBtn = $<HTMLButtonElement>("camera");
  const video = $<HTMLVideoElement>("video");
  const panel = container.querySelector<HTMLElement>('[data-panel="read"]');
  if (!results || !panel) return;
  const { labels, names } = api;

  function show(found: Decoded[]) {
    results?.replaceChildren(
      ...found.map((d) => {
        const li = document.createElement("li");
        li.className =
          "rounded-xl border border-zinc-200 dark:border-zinc-700 p-4 space-y-2 text-sm";
        const head = document.createElement("p");
        head.className = "text-zinc-600 dark:text-zinc-400";
        head.textContent = [
          names[d.format] ?? d.format,
          d.sets ? fill(labels["read-sets"], { sets: [...d.sets].join(" → ") }) : "",
        ]
          .filter(Boolean)
          .join(", ");
        const value = document.createElement("p");
        value.className = "font-mono text-base break-all";
        value.dataset.value = "";
        value.textContent = visible(d.text);
        li.append(head, value);
        const ais = d.format === "gs1128" ? splitGs1(d.text) : null;
        if (ais) {
          const dl = document.createElement("dl");
          dl.className = "grid grid-cols-[auto_1fr] gap-x-4 gap-y-1";
          for (const a of ais) {
            const dt = document.createElement("dt");
            dt.className = "text-zinc-600 dark:text-zinc-400";
            dt.textContent = `(${a.ai}) ${a.title}`;
            const dd = document.createElement("dd");
            dd.className = "font-mono break-all";
            dd.textContent = a.value;
            dl.append(dt, dd);
          }
          li.append(dl);
        }
        if (d.format === "upce") {
          const p = document.createElement("p");
          p.className = "font-mono text-zinc-600 dark:text-zinc-400";
          p.textContent = `UPC-A ${expandUpcE(d.text) ?? ""}`;
          li.append(p);
        }
        const row = document.createElement("div");
        row.className = "flex flex-wrap gap-2";
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = btnClass;
        copy.textContent = labels.copy ?? "";
        bindCopy(copy, () => d.text);
        const make = document.createElement("button");
        make.type = "button";
        make.className = btnClass;
        make.textContent = labels["read-make"] ?? "";
        make.addEventListener("click", () => {
          stopCamera();
          const { symbology, value: v } = formValue(d);
          api.load(symbology, v);
        });
        row.append(copy, make);
        li.append(row);
        return li;
      }),
    );
    if (status) {
      status.textContent = found.length
        ? fill(labels["read-found"], { n: String(found.length) })
        : (labels["read-none"] ?? "");
    }
  }

  function pixels(
    source: CanvasImageSource,
    width: number,
    height: number,
    max: number,
  ): ImageData | null {
    const k = Math.min(1, max / Math.max(width, height));
    const w = Math.max(1, Math.round(width * k));
    const h = Math.max(1, Math.round(height * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  let token = 0;

  async function readBlob(blob: Blob) {
    const mine = ++token;
    stopCamera();
    results?.replaceChildren();
    if (status) status.textContent = labels.working ?? "";
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (mine !== token) return;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      // A small SVG is drawn larger: its bars must be wider than a pixel.
      if (blob.type === "image/svg+xml" && w < 1200) {
        const k = 1200 / Math.max(1, w);
        w *= k;
        h *= k;
      }
      const data = pixels(img, w, h, MAX_SIDE);
      let found = data ? decodeImage(data, { lines: 64 }) : [];
      // A big photo with a small code in it: look again at the full picture's middle.
      if (!found.length && Math.max(w, h) > MAX_SIDE * 1.3) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(w / 2);
        canvas.height = Math.round(h / 2);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, -w / 4, -h / 4, w, h);
          const mid = pixels(canvas, canvas.width, canvas.height, MAX_SIDE * 1.5);
          if (mid) found = decodeImage(mid, { lines: 64 });
        }
      }
      if (mine === token) show(found);
    } catch {
      if (mine === token && status) status.textContent = labels["read-notimage"] ?? "";
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  file?.addEventListener("change", () => {
    const f = file.files?.[0];
    file.value = "";
    if (f) void readBlob(f);
  });
  drop?.addEventListener("dragover", (e) => e.preventDefault());
  drop?.addEventListener("drop", (e) => {
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (f) void readBlob(f);
  });
  document.addEventListener("paste", (e) => {
    if (panel.hidden) return;
    const item = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (!item) return;
    e.preventDefault();
    void readBlob(item);
  });

  // --- camera ---

  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let starting = 0;

  function stopCamera() {
    starting++;
    clearTimeout(timer);
    stopStream(stream);
    stream = null;
    if (video) {
      video.srcObject = null;
      video.hidden = true;
    }
    if (cameraBtn) cameraBtn.textContent = cameraBtn.dataset.start ?? "";
  }

  function loop() {
    if (!stream || !video) return;
    if (video.videoWidth) {
      const data = pixels(video, video.videoWidth, video.videoHeight, VIDEO_SIDE);
      const found = data ? decodeImage(data, { lines: 24 }) : [];
      if (found.length) {
        stopCamera();
        show(found);
        return;
      }
    }
    timer = setTimeout(loop, 120);
  }

  cameraBtn?.addEventListener("click", async () => {
    if (stream) {
      stopCamera();
      if (status) status.textContent = "";
      return;
    }
    stopCamera();
    const mine = starting;
    token++;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 } },
      });
      if (mine !== starting || panel.hidden || !video) {
        stopStream(s);
        return;
      }
      stream = s;
      video.srcObject = s;
      video.hidden = false;
      await video.play();
      cameraBtn.textContent = cameraBtn.dataset.stop ?? "";
      results?.replaceChildren();
      if (status) status.textContent = labels["read-wait"] ?? "";
      loop();
    } catch {
      if (mine !== starting) return;
      stopCamera();
      if (status) status.textContent = labels["read-nocam"] ?? "";
    }
  });

  container.addEventListener("barcode:panel", (e) => {
    if ((e as CustomEvent<string>).detail !== "read") stopCamera();
  });
  onPageLeave(stopCamera);
}
