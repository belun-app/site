import {
  type OcrLayout,
  type OcrPageResult,
  TESSERACT_SCRIPT_URL,
  averageConfidence,
  cleanOcrText,
  confidenceBand,
  joinOcrPages,
  layoutToPsm,
  looksLightOnDark,
  luminanceHistogram,
  ocrFileName,
  ocrLanguageParam,
  planOcrScale,
  preprocessPixels,
  summarizeOcrText,
} from "@belun/tool-engines/image/image-to-text-ocr";
import { bindCopy } from "../../lib/copy";

/** Minimal shape of the bits of the Tesseract.js UMD global this tool touches. */
interface TesseractWorker {
  setParameters(params: Record<string, string>): Promise<unknown>;
  recognize(image: HTMLCanvasElement): Promise<{ data: { text: string; confidence: number } }>;
  terminate(): Promise<unknown>;
}

interface TesseractGlobal {
  createWorker(
    langs: string,
    oem: number,
    options: { logger?: (m: { status: string; progress: number }) => void },
  ): Promise<TesseractWorker>;
}

declare global {
  interface Window {
    Tesseract?: TesseractGlobal;
  }
}

interface Item {
  name: string;
  image: HTMLImageElement;
  /** Object URL behind both the thumbnail and the decoded image — revoked on remove. */
  url: string;
  width: number;
  height: number;
  /** Raw Tesseract output, kept so the cleanup toggles can re-render without re-running. */
  raw: string | null;
  confidence: number;
}

const MAX_ITEMS = 25;

let scriptPromise: Promise<TesseractGlobal> | null = null;

/**
 * Loads the Tesseract UMD bundle once per page. The bundle picks up its own worker,
 * WASM core and language data from the same CDN, so nothing else has to be configured.
 */
function loadTesseract(): Promise<TesseractGlobal> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<TesseractGlobal>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TESSERACT_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error("tesseract-missing"));
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("tesseract-blocked"));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  const dropzone = container.querySelector<HTMLElement>("[data-dropzone]");
  const fileInput = container.querySelector<HTMLInputElement>("[data-file-input]");
  const workspace = container.querySelector<HTMLElement>("[data-workspace]");
  const thumbs = container.querySelector<HTMLElement>("[data-thumbs]");
  const canvas = container.querySelector<HTMLCanvasElement>("[data-canvas]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const noticeEl = container.querySelector<HTMLElement>("[data-notice]");

  const primarySelect = container.querySelector<HTMLSelectElement>("[data-lang-primary]");
  const secondarySelect = container.querySelector<HTMLSelectElement>("[data-lang-secondary]");
  const layoutSelect = container.querySelector<HTMLSelectElement>("[data-layout]");
  const upscaleInput = container.querySelector<HTMLInputElement>("[data-upscale]");
  const boostInput = container.querySelector<HTMLInputElement>("[data-boost]");
  const invertInput = container.querySelector<HTMLInputElement>("[data-invert]");

  const unwrapInput = container.querySelector<HTMLInputElement>("[data-unwrap]");
  const dehyphenateInput = container.querySelector<HTMLInputElement>("[data-dehyphenate]");
  const tidyInput = container.querySelector<HTMLInputElement>("[data-tidy]");

  const runBtn = container.querySelector<HTMLButtonElement>("[data-run]");
  const addMoreBtn = container.querySelector<HTMLButtonElement>("[data-add-more]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-download]");

  const progressWrap = container.querySelector<HTMLElement>("[data-progress]");
  const progressBar = container.querySelector<HTMLElement>("[data-progress-bar]");
  const progressLabel = container.querySelector<HTMLElement>("[data-progress-label]");

  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const resultPanel = container.querySelector<HTMLElement>("[data-result]");
  const statWords = container.querySelector<HTMLElement>("[data-stat-words]");
  const statChars = container.querySelector<HTMLElement>("[data-stat-chars]");
  const statLines = container.querySelector<HTMLElement>("[data-stat-lines]");
  const statConfidence = container.querySelector<HTMLElement>("[data-stat-confidence]");
  const confidenceNote = container.querySelector<HTMLElement>("[data-confidence-note]");

  if (!fileInput || !canvas || !output) return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  const t =
    lang === "ru"
      ? {
          notImage: "Это не изображение. Подойдут JPG, PNG, WebP, GIF, BMP или AVIF.",
          decodeFailed: (name: string) =>
            `Не удалось открыть «${name}». Файл может быть повреждён.`,
          tooMany: `Больше ${MAX_ITEMS} страниц за раз не обрабатываю — добавьте остальные следующей партией.`,
          blocked:
            "Не удалось загрузить движок распознавания с cdn.jsdelivr.net. Проверьте блокировщик рекламы, корпоративный прокси или VPN и попробуйте снова.",
          failed: "Распознавание прервалось. Попробуйте другой файл или перезагрузите страницу.",
          loadingEngine: "Загружаю движок распознавания…",
          loadingLang: "Загружаю языковые данные…",
          recognizing: "Распознаю текст…",
          page: (i: number, n: number) => `Страница ${i} из ${n}`,
          empty: "Текста не нашлось. Попробуйте «Разреженный текст» или включите инверсию.",
          dark: "Похоже, светлый текст на тёмном фоне — включил инверсию.",
          copy: "Копировать текст",
          run: "Распознать текст",
          rerun: "Распознать заново",
          working: "Работаю…",
          bands: {
            high: "высокая — текст можно брать почти как есть",
            medium: "средняя — вычитайте цифры и имена",
            low: "низкая — качество скана не хватает, перечитайте весь текст",
          },
        }
      : {
          notImage: "That is not an image. JPG, PNG, WebP, GIF, BMP, and AVIF all work.",
          decodeFailed: (name: string) => `Could not open "${name}". The file may be damaged.`,
          tooMany: `${MAX_ITEMS} pages at a time is the limit — run the rest as a second batch.`,
          blocked:
            "The recognition engine could not be downloaded from cdn.jsdelivr.net. Check an ad blocker, a corporate proxy, or a VPN, then try again.",
          failed: "Recognition stopped early. Try another file, or reload the page.",
          loadingEngine: "Loading the recognition engine…",
          loadingLang: "Downloading language data…",
          recognizing: "Reading the text…",
          page: (i: number, n: number) => `Page ${i} of ${n}`,
          empty: "No text found. Try the Sparse text layout, or switch on Invert.",
          dark: "This looks like light text on a dark background — Invert is on.",
          copy: "Copy text",
          run: "Extract text",
          rerun: "Run again",
          working: "Working…",
          bands: {
            high: "high — usable almost as it stands",
            medium: "medium — proofread the numbers and names",
            low: "low — the scan is not good enough, re-read the whole thing",
          },
        };

  const items: Item[] = [];
  let activeIndex = 0;
  let busy = false;
  let worker: TesseractWorker | null = null;
  let workerKey = "";
  let autoInverted = false;

  const numbers = new Intl.NumberFormat(lang);

  function setError(message: string) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.classList.toggle("hidden", message === "");
  }

  function setNotice(message: string) {
    if (!noticeEl) return;
    noticeEl.textContent = message;
    noticeEl.classList.toggle("hidden", message === "");
  }

  function setProgress(label: string, fraction: number | null) {
    if (!progressWrap) return;
    progressWrap.classList.toggle("hidden", label === "");
    if (progressLabel) progressLabel.textContent = label;
    if (progressBar) {
      const pct = fraction === null ? 0 : Math.round(Math.min(1, Math.max(0, fraction)) * 100);
      progressBar.style.width = `${pct}%`;
    }
  }

  function selectedLanguages(): string[] {
    const codes = [primarySelect?.value ?? "eng"];
    const second = secondarySelect?.value ?? "";
    if (second) codes.push(second);
    return codes;
  }

  function layout(): OcrLayout {
    const value = layoutSelect?.value ?? "auto";
    return value === "column" || value === "block" || value === "line" || value === "sparse"
      ? value
      : "auto";
  }

  /**
   * Draws `item` into `canvas` at the resolution Tesseract wants, applying the
   * preprocessing toggles. The same canvas is what the user sees and what gets read,
   * so there is no way for the preview to lie about the input.
   */
  function render(item: Item) {
    const plan = planOcrScale(item.width, item.height, {
      upscale: upscaleInput?.checked !== false,
    });
    canvas.width = plan.width;
    canvas.height = plan.height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, plan.width, plan.height);
    ctx.drawImage(item.image, 0, 0, plan.width, plan.height);

    const boost = boostInput?.checked === true;
    const invert = invertInput?.checked === true;
    if (!boost && !invert) return;

    const frame = ctx.getImageData(0, 0, plan.width, plan.height);
    preprocessPixels(frame.data, { boost, invert });
    ctx.putImageData(frame, 0, 0);
  }

  /** One-time guess at dark mode, so a pasted terminal screenshot works on first try. */
  function autoDetectInvert(item: Item) {
    if (autoInverted || !invertInput || invertInput.checked) return;
    const probe = document.createElement("canvas");
    const side = 240;
    const scale = Math.min(1, side / Math.max(item.width, item.height));
    probe.width = Math.max(1, Math.round(item.width * scale));
    probe.height = Math.max(1, Math.round(item.height * scale));
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    if (!pctx) return;
    pctx.drawImage(item.image, 0, 0, probe.width, probe.height);
    const frame = pctx.getImageData(0, 0, probe.width, probe.height);
    if (looksLightOnDark(luminanceHistogram(frame.data))) {
      invertInput.checked = true;
      autoInverted = true;
      setNotice(t.dark);
    }
  }

  function renderThumbs() {
    if (!thumbs) return;
    thumbs.replaceChildren();
    thumbs.classList.toggle("hidden", items.length < 2);
    items.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.title = item.name;
      button.setAttribute("aria-label", item.name);
      button.className = [
        "flex-none h-16 w-16 rounded-lg overflow-hidden border-2 transition-colors",
        index === activeIndex
          ? "border-zinc-900 dark:border-zinc-100"
          : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400",
      ].join(" ");
      const img = document.createElement("img");
      img.src = item.url;
      img.alt = "";
      img.className = "h-full w-full object-cover";
      button.appendChild(img);
      button.addEventListener("click", () => {
        activeIndex = index;
        renderThumbs();
        render(item);
      });
      thumbs.appendChild(button);
    });
  }

  /** Re-applies the cleanup options to the stored raw text — no second OCR pass. */
  function renderOutput() {
    const pages: OcrPageResult[] = items
      .filter((item) => item.raw !== null)
      .map((item) => ({
        name: item.name,
        confidence: item.confidence,
        text: cleanOcrText(item.raw ?? "", {
          unwrapLines: unwrapInput?.checked === true,
          dehyphenate: dehyphenateInput?.checked !== false,
          tidySpacing: tidyInput?.checked !== false,
        }),
      }));

    if (pages.length === 0) {
      resultPanel?.classList.add("hidden");
      return;
    }

    const text = joinOcrPages(pages);
    output.value = text;
    resultPanel?.classList.remove("hidden");

    const stats = summarizeOcrText(text);
    if (statWords) statWords.textContent = numbers.format(stats.words);
    if (statChars) statChars.textContent = numbers.format(stats.characters);
    if (statLines) statLines.textContent = numbers.format(stats.lines);

    const confidence = averageConfidence(pages);
    if (statConfidence) statConfidence.textContent = `${numbers.format(confidence)}%`;
    if (confidenceNote) confidenceNote.textContent = t.bands[confidenceBand(confidence)];

    if (stats.words === 0) setNotice(t.empty);
  }

  function decode(file: File): Promise<Item> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () =>
        resolve({
          name: file.name || "image",
          image,
          url,
          width: image.naturalWidth,
          height: image.naturalHeight,
          raw: null,
          confidence: 0,
        });
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(file.name));
      };
      image.src = url;
    });
  }

  async function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    const picked = [...files].filter(
      (f) => f.type.startsWith("image/") || /\.(bmp|avif)$/i.test(f.name),
    );
    const rejected = [...files].length - picked.length;
    setError(rejected > 0 ? t.notImage : "");
    if (picked.length === 0) return;

    const room = MAX_ITEMS - items.length;
    if (picked.length > room) setError(t.tooMany);

    for (const file of picked.slice(0, Math.max(0, room))) {
      try {
        const item = await decode(file);
        items.push(item);
      } catch (err) {
        setError(t.decodeFailed(err instanceof Error ? err.message : "?"));
      }
    }

    if (items.length === 0) return;

    workspace?.classList.remove("hidden");
    dropzone?.classList.add("hidden");
    activeIndex = Math.min(activeIndex, items.length - 1);
    autoDetectInvert(items[0]);
    renderThumbs();
    render(items[activeIndex]);
    if (runBtn) runBtn.textContent = t.run;
  }

  async function getWorker(): Promise<TesseractWorker> {
    const key = ocrLanguageParam(selectedLanguages());
    if (worker && workerKey === key) return worker;

    if (worker) {
      await worker.terminate().catch(() => undefined);
      worker = null;
    }

    const tesseract = await loadTesseract();
    setProgress(t.loadingEngine, 0.02);

    const created = await tesseract.createWorker(key, 1, {
      logger: (m) => {
        // Statuses come from Tesseract itself; only the two that take real time are
        // worth surfacing, the rest would just make the label flicker.
        if (m.status === "loading tesseract core" || m.status === "initializing tesseract") {
          setProgress(t.loadingEngine, m.progress);
        } else if (m.status === "loading language traineddata" || m.status === "initializing api") {
          setProgress(t.loadingLang, m.progress);
        } else if (m.status === "recognizing text") {
          setProgress(t.recognizing, m.progress);
        }
      },
    });

    worker = created;
    workerKey = key;
    return created;
  }

  async function run() {
    if (busy || items.length === 0) return;
    busy = true;
    setError("");
    setNotice("");
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = t.working;
    }

    try {
      const engine = await getWorker();
      await engine.setParameters({
        tessedit_pageseg_mode: layoutToPsm(layout()),
        // Keeps the column gaps in receipts and tables instead of collapsing them.
        preserve_interword_spaces: "1",
      });

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        activeIndex = i;
        renderThumbs();
        render(item);
        if (items.length > 1) setProgress(t.page(i + 1, items.length), null);

        const { data } = await engine.recognize(canvas);
        item.raw = data.text ?? "";
        item.confidence = typeof data.confidence === "number" ? data.confidence : 0;
        renderOutput();
      }

      setProgress("", null);
      if (runBtn) runBtn.textContent = t.rerun;
    } catch (err) {
      setProgress("", null);
      const code = err instanceof Error ? err.message : "";
      setError(code === "tesseract-blocked" || code === "tesseract-missing" ? t.blocked : t.failed);
      if (runBtn) runBtn.textContent = t.run;
    } finally {
      busy = false;
      if (runBtn) runBtn.disabled = false;
    }
  }

  function clearAll() {
    for (const item of items) URL.revokeObjectURL(item.url);
    items.length = 0;
    activeIndex = 0;
    autoInverted = false;
    output.value = "";
    setError("");
    setNotice("");
    setProgress("", null);
    resultPanel?.classList.add("hidden");
    workspace?.classList.add("hidden");
    dropzone?.classList.remove("hidden");
    thumbs?.replaceChildren();
    canvas.width = 0;
    canvas.height = 0;
    if (runBtn) runBtn.textContent = t.run;
    fileInput.value = "";
  }

  dropzone?.addEventListener("click", () => fileInput.click());
  addMoreBtn?.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    void addFiles(fileInput.files);
    fileInput.value = "";
  });

  for (const el of [dropzone, workspace]) {
    el?.addEventListener("dragover", (event) => {
      event.preventDefault();
      dropzone?.classList.add("border-zinc-400");
    });
    el?.addEventListener("dragleave", () => dropzone?.classList.remove("border-zinc-400"));
    el?.addEventListener("drop", (event) => {
      event.preventDefault();
      dropzone?.classList.remove("border-zinc-400");
      void addFiles(event.dataTransfer?.files ?? null);
    });
  }

  // Screenshots arrive on the clipboard far more often than as a file, so Ctrl+V has to
  // work. Typing inside the output box must still paste normally.
  document.addEventListener("paste", (event) => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    void addFiles(files);
  });

  for (const el of [upscaleInput, boostInput, invertInput]) {
    el?.addEventListener("change", () => {
      setNotice("");
      if (items[activeIndex]) render(items[activeIndex]);
    });
  }

  for (const el of [unwrapInput, dehyphenateInput, tidyInput]) {
    el?.addEventListener("change", renderOutput);
  }

  runBtn?.addEventListener("click", () => void run());
  clearBtn?.addEventListener("click", clearAll);

  bindCopy(copyBtn, () => output.value, { duration: 1600 });

  downloadBtn?.addEventListener("click", () => {
    if (!output.value) return;
    const name = items.length > 1 ? "ocr-text.txt" : ocrFileName(items[0]?.name ?? "ocr");
    const blob = new Blob([output.value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  if (runBtn) runBtn.textContent = t.run;
  if (copyBtn) copyBtn.textContent = t.copy;
}
