import {
  ADDON_SYMBOLOGIES,
  BARCODE_SAMPLES,
  type BarcodeOptions,
  type BarcodeResult,
  type BarcodeSymbology,
  type Code128Set,
  type Drawing,
  PRINT_SPECS,
  WEIGHT_FIELDS,
  type WeightLayout,
  barcodePdf,
  code128FontText,
  detectSymbology,
  drawBarcode,
  drawingToSvg,
  explainCode128,
  generateBarcode,
  numberFacts,
  priceCheckDigit,
  printVerdict,
  randomBarcodeValue,
  readBack,
  scanContrast,
  snapModule,
  weightLabel,
} from "@belun/tool-engines/utility/barcode-generator";
import { bindCopy, showCopyResult } from "../../lib/copy";
import { formatNumber, parseNum } from "../../lib/num";
import { type Labels, fill } from "./labels";
import { mountMany } from "./many";
import { mountRead } from "./read";
import { printSvg, saveBytes, textMasks, toPng } from "./render";

const CONTROL = "NUL SOH STX ETX EOT ENQ ACK BEL BS TAB LF VT FF CR SO SI".split(" ");

/** Control characters made visible: "[TAB]", "[FNC1]". */
export function visible(text: string): string {
  return [...text]
    .map((c) => {
      const code = c.charCodeAt(0);
      if (code === 29) return "[FNC1]";
      if (code < 16) return `[${CONTROL[code]}]`;
      if (code < 32 || code === 127) return `[x${code.toString(16).padStart(2, "0")}]`;
      return c;
    })
    .join("");
}

/** What the panels share. */
export interface BarcodeApi {
  labels: Labels;
  names: Record<string, string>;
  lang: "en" | "ru";
  /** Puts a value into the form and shows it. */
  load: (symbology: BarcodeSymbology, value: string, scroll?: boolean) => void;
  color: () => { color: string; background: string | null };
}

function readJson<T>(raw: string | undefined, fallback: T): T {
  try {
    return JSON.parse(raw ?? "") as T;
  } catch {
    return fallback;
  }
}

/** Reads a number field; an emptied field falls back to the default instead of 0. */
function fieldNumber(el: HTMLInputElement | null): number {
  const raw = el?.value.trim() ?? "";
  return raw === "" ? Number.NaN : Number(raw);
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeFilename(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9-_]+/g, "-").slice(0, 40);
  return cleaned || "barcode";
}

/** Default bar width and height in mm: the GS1 target, or a size any hand scanner reads. */
function defaultMm(symbology: BarcodeSymbology): [number, number] {
  const spec = PRINT_SPECS[symbology];
  return spec ? [spec.target, spec.heights[1]] : [0.33, 15];
}

const listItem = (sign: string, text: string, tone: "ok" | "warn" | "note"): HTMLLIElement => {
  const li = document.createElement("li");
  li.className = `flex flex-wrap items-baseline gap-x-2 ${
    tone === "warn" ? "text-amber-800 dark:text-amber-400" : ""
  }`;
  const mark = document.createElement("span");
  mark.setAttribute("aria-hidden", "true");
  mark.className = "w-4 flex-none font-bold";
  mark.textContent = sign;
  const span = document.createElement("span");
  span.className = "min-w-0 flex-1 break-words";
  span.textContent = text;
  li.append(mark, span);
  return li;
};

const smallBtn =
  "min-h-11 sm:min-h-8 px-3 py-1 text-sm font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const all = <T extends HTMLElement>(sel: string) => [...container.querySelectorAll<T>(sel)];

  const input = $<HTMLInputElement>("[data-input]");
  const symbologySelect = $<HTMLSelectElement>("[data-symbology]");
  const svgContainer = $("[data-svg-container]");
  if (!input || !symbologySelect || !svgContainer) return;

  const labels = readJson<Labels>(container.dataset.labels, {});
  const names = readJson<Record<string, string>>(container.dataset.names, {});
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const num = (n: number, digits = 2) => formatNumber(n, { maxDecimals: digits });
  const pct = (n: number) => `${Math.round(n * 100)}${lang === "ru" ? " " : ""}%`;

  const hint = $("[data-hint]");
  const status = $("[data-status]");
  const previewWrap = $("[data-preview-wrap]");
  const scaleInput = $<HTMLInputElement>("[data-scale]");
  const heightInput = $<HTMLInputElement>("[data-height]");
  const xMmInput = $<HTMLInputElement>("[data-x-mm]");
  const heightMmInput = $<HTMLInputElement>("[data-height-mm]");
  const dpiSelect = $<HTMLSelectElement>("[data-dpi]");
  const unitSelect = $<HTMLSelectElement>("[data-unit]");
  const showTextCheckbox = $<HTMLInputElement>("[data-show-text]");
  const colorInput = $<HTMLInputElement>("[data-color]");
  const bgInput = $<HTMLInputElement>("[data-background]");
  const transparentBox = $<HTMLInputElement>("[data-transparent]");
  const captionInput = $<HTMLInputElement>("[data-caption]");
  const setSelect = $<HTMLSelectElement>("[data-set]");
  const escapesBox = $<HTMLInputElement>("[data-escapes]");
  const check39Box = $<HTMLInputElement>("[data-check39]");
  const checkItfBox = $<HTMLInputElement>("[data-check-itf]");
  const fullAsciiBox = $<HTMLInputElement>("[data-full-ascii]");
  const addonInput = $<HTMLInputElement>("[data-addon]");
  const checks = $("[data-checks]");
  const facts = $<HTMLDetailsElement>("[data-facts]");
  const encoding = $<HTMLDetailsElement>("[data-encoding]");
  const weightBox = $<HTMLDetailsElement>("[data-weight]");
  const randomBtn = $<HTMLButtonElement>("[data-random]");
  const svgBtn = $<HTMLButtonElement>("[data-btn-download-svg]");
  const pngBtn = $<HTMLButtonElement>("[data-btn-download-png]");
  const pdfBtn = $<HTMLButtonElement>("[data-btn-pdf]");
  const copyBtn = $<HTMLButtonElement>("[data-btn-copy]");
  const printBtn = $<HTMLButtonElement>("[data-btn-print]");
  const fontBtn = $<HTMLButtonElement>("[data-copy-font]");

  interface Current {
    result: BarcodeResult;
    drawing: Drawing;
    svg: string;
    name: string;
    /** Millimetres per dot; 0 when the size is in pixels. */
    mmPerDot: number;
    dpi: number;
  }
  let current: Current | null = null;

  const symbology = () => symbologySelect.value as BarcodeSymbology;
  const inMm = () => unitSelect?.value === "mm";

  const options = (): BarcodeOptions => ({
    set: (setSelect?.value ?? "auto") as Code128Set,
    escapes: !!escapesBox?.checked,
    check: symbology() === "code39" ? !!check39Box?.checked : !!checkItfBox?.checked,
    fullAscii: !!fullAsciiBox?.checked,
    addon: ADDON_SYMBOLOGIES.includes(symbology()) ? (addonInput?.value ?? "") : "",
  });

  const colors = () => ({
    color: colorInput?.value ?? "#000000",
    background: transparentBox?.checked ? null : (bgInput?.value ?? "#ffffff"),
  });

  function message(result: BarcodeResult): string {
    const params = { ...result.errorParams };
    if (params.digit) params.to = params.digit;
    return (result.errorCode && fill(labels[result.errorCode], params)) || result.error || "";
  }

  interface SizeField {
    el: HTMLInputElement | null;
    min: number;
    max: number;
    /** What is typed (NaN when it is no number) and what is drawn instead. */
    typed: number;
    used: number;
    text: (n: number) => string;
  }

  /** The size fields in use, with the values the drawing takes from them. */
  function sizes(): [SizeField, SizeField] {
    const field = (
      el: HTMLInputElement | null,
      min: number,
      max: number,
      fallback: number,
      whole = false,
    ): SizeField => {
      const typed = whole ? fieldNumber(el) : parseNum(el?.value ?? "");
      const used = clampNumber(typed, min, max, fallback);
      return {
        el,
        min,
        max,
        typed,
        used: whole ? Math.round(used) : used,
        text: whole ? String : mmText,
      };
    };
    // Whole pixels: a 1.5 px bar would land on half pixels and blur its edges.
    if (!inMm()) return [field(scaleInput, 1, 10, 2, true), field(heightInput, 40, 300, 100, true)];
    const [dx, dh] = defaultMm(symbology());
    return [field(xMmInput, 0.05, 3, dx), field(heightMmInput, 2, 150, dh)];
  }

  /** Marks the fields whose value cannot be used; says what is drawn instead. */
  function sizeNotes(): HTMLLIElement[] {
    for (const el of [scaleInput, heightInput, xMmInput, heightMmInput])
      el?.removeAttribute("aria-invalid");
    return sizes().flatMap((f) => {
      // An emptied field is on its way to a new value.
      const empty = !f.el?.value.trim() && !f.el?.validity.badInput;
      if (empty || f.typed === f.used) return [];
      f.el?.setAttribute("aria-invalid", "true");
      const text = fill(labels["size-limit"], {
        field: f.el?.closest("label")?.textContent?.trim() ?? "",
        min: f.text(f.min),
        max: f.text(f.max),
        v: f.text(f.used),
      });
      return [listItem("!", text, "warn")];
    });
  }

  /** Draws with the sizes of the form. */
  function draw(result: BarcodeResult): Omit<Current, "svg" | "name"> {
    const showText = showTextCheckbox?.checked ?? true;
    const caption = captionInput?.value.trim() ?? "";
    const [width, height] = sizes();
    if (!inMm()) {
      const module = width.used;
      const barHeight = height.used;
      const drawing = drawBarcode(result, { module, barHeight, showText, caption });
      return { result, drawing, mmPerDot: 0, dpi: 0 };
    }
    const dpi = Number(dpiSelect?.value) || 300;
    const h = height.used;
    const { dots } = snapModule(width.used, dpi);
    const mmPerDot = 25.4 / dpi;
    const drawing = drawBarcode(result, {
      module: dots,
      barHeight: Math.round(h / mmPerDot),
      showText,
      caption,
      fontSize: Math.max(8, Math.round(2.8 / mmPerDot)),
    });
    return { result, drawing, mmPerDot, dpi };
  }

  function setButtons(on: boolean) {
    for (const btn of [svgBtn, pngBtn, pdfBtn, copyBtn, printBtn]) if (btn) btn.disabled = !on;
  }

  function showChecks(c: Current) {
    if (!checks) return;
    const items: HTMLLIElement[] = [];
    const { result, drawing } = c;
    const { color, background } = colors();
    const back = readBack(result, drawing, color, background ?? "#ffffff");
    items.push(
      back?.same
        ? listItem("✓", fill(labels["read-ok"], { text: visible(result.text) }), "ok")
        : listItem("!", labels["read-bad"] ?? "", "warn"),
      ...sizeNotes(),
    );
    if (c.mmPerDot) {
      const w = drawing.width * c.mmPerDot;
      const h = drawing.height * c.mmPerDot;
      const x = drawing.module * c.mmPerDot;
      items.push(
        listItem(
          "i",
          fill(labels["size-mm"], {
            w: num(w, 1),
            h: num(h, 1),
            wi: num(w / 25.4),
            hi: num(h / 25.4),
            x: num(x, 3),
            dots: String(drawing.module),
            dpi: String(c.dpi),
          }),
          "note",
        ),
      );
      const v = printVerdict(result.symbology, x, sizes()[1].used);
      if (v.verdict !== "none" && v.spec) {
        const key = v.verdict === "ok" ? `v-ok-${v.spec.use}` : `v-${v.verdict}`;
        items.push(
          listItem(
            v.verdict === "ok" ? "✓" : "!",
            fill(labels[key], {
              pct: pct(x / v.spec.target),
              min: num(v.spec.min, 3),
              max: num(v.spec.max, 3),
              h: num(v.minHeight, 1),
            }),
            v.verdict === "ok" ? "ok" : "warn",
          ),
        );
      }
      if (drawing.module === 1) items.push(listItem("!", labels["one-dot"] ?? "", "warn"));
    } else {
      items.push(
        listItem(
          "i",
          fill(labels["size-px"], {
            w: String(drawing.width),
            h: String(drawing.height),
            pw: String(drawing.width * 2),
            ph: String(drawing.height * 2),
          }),
          "note",
        ),
      );
    }
    if (color !== "#000000" || background !== "#ffffff") {
      const s = scanContrast(color, background ?? "#ffffff");
      const bad = s.reason ? labels[`contrast-${s.reason}`] : "";
      const weak = s.grade === "D" || s.grade === "F";
      items.push(
        bad
          ? listItem("!", bad, "warn")
          : listItem(
              weak ? "!" : "✓",
              fill(labels[weak ? "contrast-weak" : "contrast-ok"], {
                pct: pct(s.contrast),
                grade: s.grade,
              }),
              weak ? "warn" : "ok",
            ),
      );
      if (!background) items.push(listItem("i", labels.transparent ?? "", "note"));
    }
    if (result.symbology === "code128") {
      const v = result.text.toUpperCase();
      if (/^B0[A-Z0-9]{8}$/.test(v)) items.push(listItem("i", labels["hint-asin"] ?? "", "note"));
      else if (/^X0[A-Z0-9]{8}$/.test(v))
        items.push(listItem("i", labels["hint-fnsku"] ?? "", "note"));
      const better = detectSymbology(result.text);
      if (better !== "code128") {
        const li = listItem("i", fill(labels["hint-gtin"], { name: names[better] }), "note");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = smallBtn;
        btn.textContent = fill(labels.switch, { name: names[better] });
        btn.addEventListener("click", () => load(better, result.text, false));
        li.append(btn);
        items.push(li);
      }
    }
    checks.replaceChildren(...items);
  }

  function showFacts(result: BarcodeResult) {
    if (!facts) return;
    const f = numberFacts(result);
    facts.hidden = !f;
    if (!f) return;
    const forms = $("[data-forms]");
    const rows: Array<[string, string | null, BarcodeSymbology | null]> = [
      ["f-ean13", f.forms.ean13, "ean13"],
      ["f-upca", f.forms.upca, "upca"],
      ["f-upce", f.forms.upce, "upce"],
      ["f-ean8", f.forms.ean8, "ean8"],
      ["f-gtin14", f.forms.gtin14, f.forms.gtin14.startsWith("0") ? null : "itf14"],
      ["f-isbn10", f.forms.isbn10, null],
    ];
    forms?.replaceChildren(
      ...rows.flatMap(([key, value, target]) => {
        if (!value) return [];
        const dt = document.createElement("dt");
        dt.className = "text-zinc-600 dark:text-zinc-400 self-center";
        dt.textContent = labels[key] ?? "";
        const dd = document.createElement("dd");
        dd.className = "flex flex-wrap items-center gap-2 font-mono";
        const span = document.createElement("span");
        span.dataset.form = key;
        span.textContent = value;
        dd.append(span);
        if (target && target !== result.symbology) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `font-sans ${smallBtn}`;
          btn.textContent = `${labels.make ?? ""} ${names[target] ?? ""}`;
          btn.addEventListener("click", () => load(target, value, false));
          dd.append(btn);
        }
        return [dt, dd];
      }),
    );
    const prefix = $("[data-prefix]");
    if (prefix) {
      let regions = "";
      if (f.forms.info.regions.length) {
        try {
          const display = new Intl.DisplayNames([lang], { type: "region" });
          regions = f.forms.info.regions.map((r) => display.of(r) ?? r).join(", ");
        } catch {
          regions = f.forms.info.regions.join(", ");
        }
      }
      prefix.textContent = fill(labels[`p-${f.forms.info.kind}`], {
        prefix: f.forms.info.prefix,
        regions,
      });
    }
    const arith = $("[data-arith]");
    if (arith) {
      arith.textContent = fill(labels.arith, {
        sum: f.steps.map((s) => `${s.digit}×${s.weight}`).join(" + "),
        total: String(f.sum),
        ten: String(Math.ceil(f.sum / 10) * 10),
        check: String(f.check),
      });
    }
    const weightInfo = $("[data-weight-info]");
    if (weightInfo) {
      const upc = f.forms.upca ?? "";
      const price = upc.slice(7, 11);
      const isWeight = /^2/.test(upc) && String(priceCheckDigit(price)) === upc[6];
      weightInfo.textContent = isWeight
        ? fill(labels["weight-info"], {
            item: upc.slice(1, 6),
            price: num(Number(price) / 100),
            v: upc[6],
          })
        : "";
    }
  }

  function showEncoding(result: BarcodeResult) {
    if (!encoding) return;
    encoding.hidden = !result.symbols;
    if (!result.symbols || !encoding.open) return;
    const cell = (text: string, mono = false) => {
      const td = document.createElement("td");
      td.className = `py-1 pr-4 align-top ${mono ? "font-mono tabular-nums" : ""}`;
      td.textContent = text;
      return td;
    };
    const head = $("[data-encoding-head]");
    head?.replaceChildren(
      ...["e-pos", "e-value", "e-set", "e-means", "e-product"].map((k) => {
        const th = document.createElement("th");
        th.scope = "col";
        th.className = "py-1 pr-4 font-medium";
        th.textContent = labels[k] ?? "";
        return th;
      }),
    );
    const { steps, sum, check } = explainCode128(result.symbols);
    $("[data-encoding-rows]")?.replaceChildren(
      ...steps.map((s) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        const means =
          s.kind === "check" ? labels["e-check"] : s.kind === "stop" ? labels["e-stop"] : s.label;
        tr.append(
          cell(String(s.position), true),
          cell(String(s.value), true),
          cell(s.kind === "check" || s.kind === "stop" ? "" : s.set, true),
          cell(means ?? "", true),
          cell(s.weight ? `${s.value} × ${s.weight} = ${s.product}` : "", true),
        );
        return tr;
      }),
    );
    const total = $("[data-encoding-sum]");
    if (total)
      total.textContent = fill(labels["e-sum"], {
        sum: String(sum),
        check: String(check),
        n: String(steps.length),
        m: String(result.widths.reduce((a, b) => a + b, 0)),
      });
  }

  function render() {
    const s = symbology();
    const result = generateBarcode(input?.value ?? "", s, options());
    if (!result.ok) {
      current = null;
      const text = message(result);
      if (status) {
        status.textContent = text;
        status.classList.toggle("hidden", !text);
      }
      previewWrap?.classList.add("hidden");
      checks?.replaceChildren();
      if (facts) facts.hidden = true;
      if (encoding) encoding.hidden = true;
      setButtons(false);
      return;
    }
    if (status) {
      status.textContent = "";
      status.classList.add("hidden");
    }
    const drawn = draw(result);
    const svg = drawingToSvg(drawn.drawing, {
      ...colors(),
      label: `${labels.preview ?? "Barcode"}: ${visible(result.text)}`,
      mmPerDot: drawn.mmPerDot || undefined,
    });
    current = {
      ...drawn,
      svg,
      name: sanitizeFilename(`barcode-${s}-${result.text.replace(/^\W+|\W+$/g, "")}`),
    };
    if (svgContainer) {
      svgContainer.innerHTML = svg;
      // Fit the preview to the box on narrow screens; the downloaded file keeps its size.
      const el = svgContainer.querySelector("svg");
      if (el) {
        el.style.display = "block";
        el.style.maxWidth = "100%";
        el.style.height = "auto";
        el.style.margin = "0 auto";
        if (drawn.mmPerDot) el.style.width = `${drawn.drawing.width * drawn.mmPerDot}mm`;
      }
    }
    previewWrap?.classList.remove("hidden");
    setButtons(true);
    showChecks(current);
    showFacts(result);
    showEncoding(result);
  }

  let lastX = defaultMm("code128")[0];
  let lastHeight = defaultMm("code128")[1];
  const mmText = (n: number) => (lang === "ru" ? String(n).replace(".", ",") : String(n));

  /**
   * An untouched bar height follows the bar width: GS1 asks for higher bars when the printer's
   * dots make them wider than the target.
   */
  function followHeight() {
    if (!heightMmInput || parseNum(heightMmInput.value) !== lastHeight) return;
    const s = symbology();
    const spec = PRINT_SPECS[s];
    const x = clampNumber(parseNum(xMmInput?.value ?? ""), 0.05, 3, defaultMm(s)[0]);
    const snapped = snapModule(x, Number(dpiSelect?.value) || 300).xMm;
    lastHeight =
      spec?.use === "retail"
        ? Math.ceil(printVerdict(s, snapped, 999).minHeight * 10 - 0.01) / 10
        : defaultMm(s)[1];
    heightMmInput.value = mmText(lastHeight);
  }

  /** Hint, placeholder and the options that belong to the chosen format. */
  function applyFormat() {
    const s = symbology();
    if (input) input.placeholder = BARCODE_SAMPLES[s];
    if (hint) hint.textContent = labels[`hint-${s}`] ?? "";
    for (const el of all("[data-for]")) el.hidden = !(el.dataset.for ?? "").split(" ").includes(s);
    if (randomBtn) randomBtn.hidden = s === "isbn";
    if (weightBox) weightBox.hidden = s !== "upca" && s !== "ean13";
    const [nextX] = defaultMm(s);
    // A size the visitor typed stays; an untouched default follows the format.
    if (xMmInput && parseNum(xMmInput.value) === lastX) xMmInput.value = mmText(nextX);
    lastX = nextX;
    followHeight();
  }

  function showPanel(name: string) {
    for (const btn of all<HTMLButtonElement>("[data-tab]"))
      btn.setAttribute("aria-pressed", String(btn.dataset.tab === name));
    for (const panel of all("[data-panel]")) panel.hidden = panel.dataset.panel !== name;
    container.dispatchEvent(new CustomEvent("barcode:panel", { detail: name }));
  }

  function load(s: BarcodeSymbology, value: string, scroll = true) {
    showPanel("one");
    symbologySelect.value = s;
    if (input) input.value = value;
    if (addonInput) addonInput.value = "";
    // Values from tables and scans may hold control characters, written as escapes.
    if (escapesBox) escapesBox.checked = s === "code128" && /\\(t|r|n|x[0-9a-fA-F]{2})/.test(value);
    applyFormat();
    render();
    if (scroll) {
      container.scrollIntoView({ block: "start" });
      input?.focus({ preventScroll: true });
    }
  }

  const api: BarcodeApi = { labels, names, lang, load, color: colors };

  input.addEventListener("input", render);
  symbologySelect.addEventListener("change", () => {
    const sample = Object.values(BARCODE_SAMPLES).includes(input.value);
    // An untouched sample gives way to the sample of the new format.
    if (sample && !generateBarcode(input.value, symbology(), options()).ok)
      input.value = BARCODE_SAMPLES[symbology()];
    applyFormat();
    render();
  });
  // Before the listeners that draw.
  xMmInput?.addEventListener("input", followHeight);
  dpiSelect?.addEventListener("change", followHeight);
  for (const el of [
    scaleInput,
    heightInput,
    xMmInput,
    heightMmInput,
    captionInput,
    colorInput,
    bgInput,
    addonInput,
  ])
    el?.addEventListener("input", render);
  // On leaving a size field, what it holds becomes what is drawn.
  for (const el of [scaleInput, heightInput, xMmInput, heightMmInput])
    el?.addEventListener("change", () => {
      for (const f of sizes()) if (f.el === el && f.typed !== f.used) el.value = f.text(f.used);
      render();
    });
  for (const el of [
    dpiSelect,
    showTextCheckbox,
    transparentBox,
    setSelect,
    escapesBox,
    check39Box,
    checkItfBox,
    fullAsciiBox,
  ])
    el?.addEventListener("change", render);
  unitSelect?.addEventListener("change", () => {
    for (const el of all("[data-px-field]")) el.hidden = inMm();
    for (const el of all("[data-mm-field]")) el.hidden = !inMm();
    render();
  });
  encoding?.addEventListener("toggle", () => {
    if (current) showEncoding(current.result);
  });
  randomBtn?.addEventListener("click", () => {
    input.value = randomBarcodeValue(symbology());
    render();
  });
  for (const btn of all<HTMLButtonElement>("[data-tab]"))
    btn.addEventListener("click", () => showPanel(btn.dataset.tab ?? "one"));

  // --- downloads ---

  svgBtn?.addEventListener("click", () => {
    if (!current) return;
    saveBytes(new TextEncoder().encode(current.svg), `${current.name}.svg`, "image/svg+xml");
  });

  /** In pixels a PNG is twice the preview; in millimetres one pixel is one printer dot. */
  const png = (c: Current) =>
    toPng(c.drawing, {
      ...colors(),
      zoom: c.mmPerDot ? 1 : 2,
      dpi: c.dpi || undefined,
    });

  pngBtn?.addEventListener("click", async () => {
    const c = current;
    if (!c) return;
    const bytes = await png(c);
    if (bytes) saveBytes(bytes, `${c.name}.png`, "image/png");
    else if (status) {
      status.textContent = labels.failed ?? "";
      status.classList.remove("hidden");
    }
  });

  pdfBtn?.addEventListener("click", () => {
    const c = current;
    if (!c) return;
    // Pixels become CSS pixels (1/96 inch), as a browser would print them.
    const mmPerDot = c.mmPerDot || 25.4 / 96;
    const page = {
      width: c.drawing.width * mmPerDot,
      height: c.drawing.height * mmPerDot,
      items: [{ drawing: c.drawing, x: 0, y: 0, mmPerDot }],
    };
    const bytes = barcodePdf([page], {
      color: colors().color,
      masks: textMasks([c.drawing]),
    });
    saveBytes(bytes, `${c.name}.pdf`, "application/pdf");
  });

  copyBtn?.addEventListener("click", async () => {
    const c = current;
    if (!c) return;
    let ok = false;
    try {
      const bytes = await png(c);
      if (bytes && navigator.clipboard?.write && "ClipboardItem" in window) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": new Blob([bytes as BlobPart], { type: "image/png" }) }),
        ]);
        ok = true;
      }
    } catch {
      ok = false;
    }
    showCopyResult(copyBtn, ok);
  });

  printBtn?.addEventListener("click", () => {
    if (current) printSvg(current.svg);
  });

  if (fontBtn) {
    bindCopy(fontBtn, () =>
      current?.result.symbols ? code128FontText(current.result.symbols) : "",
    );
  }

  // --- random-weight label ---

  const layoutSelect = $<HTMLSelectElement>("[data-weight-layout]");
  const prefixField = $("[data-weight-prefix-field]");
  layoutSelect?.addEventListener("change", () => {
    if (prefixField) prefixField.hidden = layoutSelect.value === "upca";
  });
  $("[data-weight-make]")?.addEventListener("click", () => {
    const layout = (layoutSelect?.value ?? "upca") as WeightLayout;
    const made = weightLabel(
      layout,
      $<HTMLInputElement>("[data-weight-item]")?.value.trim() ?? "",
      $<HTMLInputElement>("[data-weight-field]")?.value.trim() ?? "",
      $<HTMLInputElement>("[data-weight-prefix]")?.value.trim() ?? "20",
    );
    const out = $("[data-weight-status]");
    if (out)
      out.textContent = made
        ? ""
        : fill(labels["weight-error"], {
            item: String(WEIGHT_FIELDS[layout].item),
            field: String(WEIGHT_FIELDS[layout].field),
          });
    if (made) load(made.symbology, made.digits, false);
  });

  // "Make" buttons in the tables of the page: data-barcode-load="ean13|4006381333931".
  document.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-barcode-load]");
    const [s, ...value] = (btn?.dataset.barcodeLoad ?? "").split("|");
    if (btn && s) load(s as BarcodeSymbology, value.join("|"));
  });

  mountMany(container, api);
  mountRead(container, api);
  if (!input.value) input.value = BARCODE_SAMPLES[symbology()];
  applyFormat();
  render();
}
