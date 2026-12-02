import {
  type ParsedFormat,
  calcAspectRatio,
  evenSize,
  fitToFormat,
  isPixelSize,
  parseFormat,
  parseSide,
} from "@belun/tool-engines/math/aspect-ratio-calculator";
import { bindCopy } from "../../lib/copy";
import {
  bindArrowStep,
  formatNumber,
  formatPercent,
  pageLang,
  readNum,
  writeNum,
} from "../../lib/num";
import { plural } from "../../lib/plural";

/** Sentences built from numbers; every other string is in the markup. */
const TEXT = {
  en: {
    mp: (n: string) => `${n} MP`,
    exact: (n: string) => `exactly ${n} px`,
    tooSmall: "less than one pixel",
    video: (s: string) => `for video (even sides): ${s}`,
    needSource: "Enter the original size above first.",
    badTarget: "Not a format. Try 9:16, 1:1 or 1080x1920",
    same: "The shape already matches: no crop and no bars needed.",
    lostWidth: (px: string, share: string) => `${px} px of width cut off, ${share}`,
    lostHeight: (px: string, share: string) => `${px} px of height cut off, ${share}`,
    lostShare: (share: string) => `${share} of the picture is cut off`,
    enlarge: (size: string, k: string) => `then enlarge ${k} to reach ${size}`,
    reduce: (size: string) => `then reduce to ${size}`,
    canvas: (s: string) => `canvas ${s}`,
    frame: (s: string) => `frame ${s}`,
    barsSides: (a: string) => `bars of ${a} px on the left and right`,
    barsTop: (a: string) => `bars of ${a} px at the top and bottom`,
    barsSidesOdd: (a: string, b: string) => `bars of ${a} px on the left, ${b} px on the right`,
    barsTopOdd: (a: string, b: string) => `bars of ${a} px at the top, ${b} px at the bottom`,
    barsShareSides: (share: string) => `bars on the sides take ${share} of the canvas`,
    barsShareTop: (share: string) => `bars above and below take ${share} of the canvas`,
    wider: (k: string) => `${k} wider`,
    narrower: (k: string) => `${k} narrower`,
    distort: "circles turn into ovals",
  },
  ru: {
    mp: (n: string) => `${n} Мп`,
    exact: (n: string) => `точно ${n} px`,
    tooSmall: "меньше одного пикселя",
    video: (s: string) => `для видео (чётные стороны): ${s}`,
    needSource: "Сначала введите исходный размер выше.",
    badTarget: "Не похоже на формат. Примеры: 9:16, 1:1, 1080×1920",
    same: "Форма уже совпадает: ни обрезка, ни поля не нужны.",
    lostWidth: (px: string, share: string) => `уходит ${px} px ширины, ${share}`,
    lostHeight: (px: string, share: string) => `уходит ${px} px высоты, ${share}`,
    lostShare: (share: string) => `уходит ${share} кадра`,
    enlarge: (size: string, k: string) => `до ${size} увеличить в ${k}`,
    reduce: (size: string) => `затем уменьшить до ${size}`,
    canvas: (s: string) => `холст ${s}`,
    frame: (s: string) => `кадр ${s}`,
    barsSides: (a: string) => `поля по ${a} px слева и справа`,
    barsTop: (a: string) => `поля по ${a} px сверху и снизу`,
    barsSidesOdd: (a: string, b: string) => `поля ${a} px слева и ${b} px справа`,
    barsTopOdd: (a: string, b: string) => `поля ${a} px сверху и ${b} px снизу`,
    barsShareSides: (share: string) => `поля по бокам займут ${share} холста`,
    barsShareTop: (share: string) => `поля сверху и снизу займут ${share} холста`,
    wider: (k: string) => `шире в ${k}`,
    narrower: (k: string) => `уже в ${k}`,
    distort: "круги станут овалами",
  },
};

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector);

  const origWidthEl = get<HTMLInputElement>("[data-orig-width]");
  const origHeightEl = get<HTMLInputElement>("[data-orig-height]");
  if (!origWidthEl || !origHeightEl) return;
  // The narrowed types do not reach the closures below.
  const widthEl = origWidthEl;
  const heightEl = origHeightEl;

  const newWidthEl = get<HTMLInputElement>("[data-new-width]");
  const newHeightEl = get<HTMLInputElement>("[data-new-height]");
  const formatEl = get<HTMLInputElement>("[data-format-text]");
  const formatErrorEl = get("[data-format-error]");
  const targetEl = get<HTMLInputElement>("[data-target]");

  const cardEl = get("[data-result-card]");
  const ratioEl = get("[data-ratio]");
  // Under the reduced ratio: "≈ 21:9 · 2.37:1".
  const ratioApproxEl = get("[data-ratio-approx]");
  const megapixelsEl = get("[data-megapixels]");
  const shapeEl = get("[data-shape]");
  const scaledHeightEl = get("[data-scaled-height]");
  const scaledWidthEl = get("[data-scaled-width]");
  const heightNoteEl = get("[data-height-note]");
  const widthNoteEl = get("[data-width-note]");
  const sizeErrorEl = get("[data-size-error]");
  const fitMessageEl = get("[data-fit-message]");
  const fitResultsEl = get("[data-fit-results]");

  const lang = pageLang();
  const t = TEXT[lang];
  /** Plain pixel counts, no grouping: they are copied into editors. */
  const px = (n: number) => formatNumber(n, { maxDecimals: 2, grouping: false });
  const size = (w: number, h: number) => `${px(w)}×${px(h)}`;
  const share = (part: number) => formatPercent(part * 100, { maxDecimals: 1 });
  /** "1.78×" / "1,78 раза", "5 раз". */
  const factor = (k: number) => {
    const n = formatNumber(k, { maxDecimals: 2 });
    if (lang === "en") return `${n}×`;
    return `${n} ${plural(Math.round(k * 100) / 100, "раз|раза|раз")}`;
  };

  const set = (el: HTMLElement | null, text: string) => {
    if (el && el.textContent !== text) el.textContent = text;
  };

  function num(el: HTMLInputElement | null): number | null {
    return el ? parseSide(el.value, lang) : null;
  }

  /** "≈ 21:9 · 2,37:1" (RU) / "= 16:10 · 1.6:1" / "1.85:1"; empty for 1:1 and invalid input. */
  function approx(result: ReturnType<typeof calcAspectRatio>): string {
    const d = result.decimal;
    if (!(d > 0) || result.ratioString === "1:1") return "";
    const dec = (n: number) => formatNumber(n, { maxDecimals: 2 });
    const decimal = d >= 1 ? `${dec(d)}:1` : `1:${dec(1 / d)}`;
    if (!result.nearest) return decimal;
    const label = lang === "ru" ? result.nearest.label.replace(".", ",") : result.nearest.label;
    return `${result.nearest.exact ? "=" : "≈"} ${label} · ${decimal}`;
  }

  /** The exact value when the pixel count was rounded, and an even size for video. */
  function scaleNote(
    exact: number,
    rounded: number | null,
    given: number,
    even: { width: number; height: number } | null,
  ): string {
    if (!even) return "";
    if (rounded === null) return t.tooSmall;
    const parts: string[] = [];
    if (Math.abs(exact - rounded) > 1e-6) parts.push(t.exact(px(exact)));
    if (given >= 1 && (!Number.isInteger(given) || given % 2 !== 0 || rounded % 2 !== 0)) {
      parts.push(t.video(size(even.width, even.height)));
    }
    return parts.join(" · ");
  }

  function drawShape(w: number | null, h: number | null) {
    if (!shapeEl) return;
    shapeEl.hidden = !w || !h;
    if (!w || !h) return;
    const k = Math.min(112 / w, 80 / h);
    shapeEl.style.width = `${Math.max(3, Math.round(w * k))}px`;
    shapeEl.style.height = `${Math.max(3, Math.round(h * k))}px`;
  }

  function fitPart(key: string, value: string, note: string) {
    set(get(`[data-fit="${key}"]`), value);
    set(get(`[data-fit-note="${key}"]`), note);
  }

  function updateFit(w: number | null, h: number | null) {
    if (!targetEl || !fitResultsEl) return;
    const text = targetEl.value.trim();
    const target = text ? parseFormat(text, lang) : null;
    const result = w && h && target ? fitToFormat(w, h, target) : null;
    fitResultsEl.hidden = !result || result.same;
    if (!text) return set(fitMessageEl, "");
    if (!target) return set(fitMessageEl, t.badTarget);
    if (!w || !h || !result) return set(fitMessageEl, t.needSource);
    if (result.same) return set(fitMessageEl, t.same);
    set(fitMessageEl, "");

    const { crop, pad, stretch, cropScale } = result;
    // 16 × 9 typed as a source is a shape, not 16 pixels: percentages only.
    const pixels = isPixelSize(w, h);
    if (pixels) {
      const lost = crop.axis === "width" ? t.lostWidth : t.lostHeight;
      const notes = [lost(px(crop.removed), share(crop.lost))];
      if (cropScale !== null && Math.abs(cropScale - 1) > 0.005) {
        const to = size(target.width, target.height);
        notes.push(cropScale > 1 ? t.enlarge(to, factor(cropScale)) : t.reduce(to));
      }
      fitPart("crop", size(crop.width, crop.height), notes.join("; "));
    } else {
      fitPart("crop", `−${share(crop.lost)}`, t.lostShare(share(crop.lost)));
    }

    const sides = pad.bars === "sides";
    if (pixels || target.kind === "size") {
      const a = px(pad.before);
      const b = px(pad.after);
      const odd = pad.before !== pad.after;
      const bars = sides
        ? odd
          ? t.barsSidesOdd(a, b)
          : t.barsSides(a)
        : odd
          ? t.barsTopOdd(a, b)
          : t.barsTop(a);
      const value =
        target.kind === "size"
          ? t.frame(size(pad.frameWidth, pad.frameHeight))
          : t.canvas(size(pad.canvasWidth, pad.canvasHeight));
      fitPart("pad", value, pad.bars ? bars : "");
    } else {
      // Free part of the canvas: the same share a crop would remove the other way round.
      const k = (target.width * h) / (target.height * w);
      const free = share(k > 1 ? 1 - 1 / k : 1 - k);
      fitPart("pad", free, sides ? t.barsShareSides(free) : t.barsShareTop(free));
    }

    fitPart(
      "stretch",
      stretch > 1 ? t.wider(factor(stretch)) : t.narrower(factor(1 / stretch)),
      t.distort,
    );
  }

  function update() {
    const ow = num(widthEl);
    const oh = num(heightEl);
    const nw = num(newWidthEl);
    const nh = num(newHeightEl);
    const w = ow ?? 0;
    const h = oh ?? 0;

    const result = calcAspectRatio(w, h, nw, nh);
    checkSides(false);

    set(ratioEl, result.ratioString);
    set(ratioApproxEl, approx(result));
    set(
      megapixelsEl,
      isPixelSize(w, h)
        ? `${size(w, h)} · ${t.mp(formatNumber((w * h) / 1e6, { maxDecimals: 2 }))}`
        : "",
    );
    drawShape(ow, oh);

    set(scaledHeightEl, result.scaledHeight !== null ? String(result.scaledHeight) : "—");
    set(scaledWidthEl, result.scaledWidth !== null ? String(result.scaledWidth) : "—");
    set(
      heightNoteEl,
      nw && w && h
        ? scaleNote((nw * h) / w, result.scaledHeight, nw, evenSize(w, h, { width: nw }))
        : sideError(newWidthEl),
    );
    set(
      widthNoteEl,
      nh && w && h
        ? scaleNote((nh * w) / h, result.scaledWidth, nh, evenSize(w, h, { height: nh }))
        : sideError(newHeightEl),
    );
    updateFit(ow, oh);
  }

  const unreadable = (el: HTMLInputElement | null) =>
    el !== null && el.value.trim() !== "" && num(el) === null;

  /** The message waits for blur or Enter (final); typing on only takes it away. */
  function checkSides(final: boolean) {
    let bad = false;
    for (const el of [widthEl, heightEl]) {
      if (!unreadable(el)) el.removeAttribute("aria-invalid");
      else if (final) el.setAttribute("aria-invalid", "true");
      bad ||= el.hasAttribute("aria-invalid");
    }
    set(sizeErrorEl, bad ? (container.dataset.sideError ?? "") : "");
  }

  function sideError(el: HTMLInputElement | null): string {
    return el?.hasAttribute("aria-invalid") ? (container.dataset.sideError ?? "") : "";
  }

  function clearFormatText() {
    if (formatEl) formatEl.value = "";
    formatEl?.removeAttribute("aria-invalid");
    set(formatErrorEl, "");
  }

  function setSize(w: number, h: number) {
    writeNum(widthEl, w);
    writeNum(heightEl, h);
    update();
  }

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-btn-preset]")) {
    btn.addEventListener("click", () => {
      clearFormatText();
      setSize(Number(btn.dataset.w), Number(btn.dataset.h));
    });
  }

  formatEl?.addEventListener("input", () => {
    const text = formatEl.value.trim();
    const parsed = text ? parseFormat(text, lang) : null;
    // While typing "1920x" nothing is wrong yet: the message waits for blur or Enter.
    if (parsed || !text) {
      formatEl.removeAttribute("aria-invalid");
      set(formatErrorEl, "");
    }
    if (parsed) setSize(parsed.width, parsed.height);
  });
  formatEl?.addEventListener("change", () => {
    const text = formatEl.value.trim();
    const bad = text !== "" && !parseFormat(text, lang);
    if (bad) formatEl.setAttribute("aria-invalid", "true");
    set(formatErrorEl, bad ? (formatErrorEl?.dataset.message ?? "") : "");
  });

  // "1920×1080" pasted into one of the two fields fills both.
  for (const el of [widthEl, heightEl]) {
    el.addEventListener("paste", (e) => {
      const text = e.clipboardData?.getData("text") ?? "";
      if (!/[:/×*xх]/i.test(text)) return;
      const parsed: ParsedFormat | null = parseFormat(text, lang);
      if (!parsed) return;
      e.preventDefault();
      clearFormatText();
      setSize(parsed.width, parsed.height);
    });
  }

  get("[data-btn-swap]")?.addEventListener("click", () => {
    const w = widthEl.value;
    widthEl.value = heightEl.value;
    heightEl.value = w;
    clearFormatText();
    update();
    checkSides(true);
  });

  bindCopy(get("[data-btn-copy]"), () => {
    const w = num(widthEl);
    const h = num(heightEl);
    if (!w || !h) return "";
    const result = calcAspectRatio(w, h);
    const extra = approx(result).replace(/ /g, " ");
    return `${size(w, h)} = ${result.ratioString}${extra ? ` (${extra})` : ""}`;
  });

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-btn-target]")) {
    btn.addEventListener("click", () => {
      if (!targetEl) return;
      targetEl.value = btn.dataset.btnTarget ?? "";
      update();
    });
  }
  targetEl?.addEventListener("input", update);

  // Sizes in the tables below the tool are buttons that load the size.
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-use-size]")) {
    btn.addEventListener("click", () => {
      clearFormatText();
      setSize(Number(btn.dataset.w), Number(btn.dataset.h));
      cardEl?.focus({ preventScroll: true });
      container.scrollIntoView({ block: "start" });
    });
  }

  for (const el of [widthEl, heightEl, newWidthEl, newHeightEl]) {
    // The arrows step a bare number: "1080px" becomes 1080 first.
    el?.addEventListener("keydown", (e) => {
      const value = num(el);
      if (/^Arrow(Up|Down)$/.test(e.key) && value !== null && Number.isNaN(readNum(el))) {
        writeNum(el, value);
      }
    });
    bindArrowStep(el, { min: 0 });
  }
  for (const el of [widthEl, heightEl]) {
    el.addEventListener("input", () => {
      clearFormatText();
      update();
    });
  }
  // A whole size typed into one field ("1920x1080") fills both; anything else gets a message.
  for (const el of [widthEl, heightEl]) {
    el.addEventListener("change", () => {
      const pair = unreadable(el) ? parseFormat(el.value, lang) : null;
      if (pair) setSize(pair.width, pair.height);
      checkSides(true);
    });
  }
  for (const el of [newWidthEl, newHeightEl]) {
    el?.addEventListener("input", () => {
      el.removeAttribute("aria-invalid");
      update();
    });
    el?.addEventListener("change", () => {
      if (!unreadable(el)) return;
      el.setAttribute("aria-invalid", "true");
      update();
    });
  }

  update();
}
