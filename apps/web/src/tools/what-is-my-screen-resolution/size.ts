import {
  CARD_MM,
  devicePanel,
  diagonalFromCard,
  isScreenDiagonal,
  marketedDiagonal,
  nativeCheck,
  panelWithDiagonal,
  physicalSize,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";
import { formatNumber, readNum, writeNum } from "../../lib/num";
import { type ScreenStrings, fixKey } from "../../lib/screen-strings";
import { appleMatches, knownDevices } from "./device";
import type { Reading } from "./mount";

/** CSS pixels per inch a fresh card is drawn at: the CSS reference on a computer. */
const CSS_PPI = 96;
/** Phones pack about 150 CSS pixels into an inch. */
const PHONE_CSS_PPI = 150;
/** Below this width the long edge of a card does not fit, so the short one is measured. */
const NARROW_PX = 520;

/** Diagonal, PPI and native-resolution panels. */
export function createSizePanel(
  root: HTMLElement,
  t: ScreenStrings,
  getReading: () => Reading | null,
): { update(): void } {
  const input = root.querySelector<HTMLInputElement>("[data-diagonal]");
  const out = root.querySelector<HTMLElement>("[data-size-out]");
  const slider = root.querySelector<HTMLInputElement>("[data-card-range]");
  const card = root.querySelector<HTMLElement>("[data-card]");
  const stage = root.querySelector<HTMLElement>("[data-card-stage]");
  const cardNote = root.querySelector<HTMLElement>("[data-card-note]");
  const measured = root.querySelector<HTMLElement>("[data-card-out]");
  const native = root.querySelector<HTMLSelectElement>("[data-native]");
  const nativeOut = root.querySelector<HTMLElement>("[data-native-out]");

  let edge: "long" | "short" = "long";
  let cardTouched = false;
  let diagonalTouched = false;

  function showSize() {
    const reading = getReading();
    if (!out || !input || !reading) return;
    const text = input.value.trim();
    if (!text) {
      out.textContent = "";
      return;
    }
    const inches = readNum(input);
    let { physicalWidth: w, physicalHeight: h } = reading.info;
    let diagonal = inches;
    // A known device has a known panel, so the PPI is the one in the device line above.
    const panel = panelWithDiagonal(knownDevices(reading), inches);
    if (panel) {
      const turned = w > h !== panel.width > panel.height;
      w = turned ? panel.height : panel.width;
      h = turned ? panel.width : panel.height;
      diagonal = panel.inches;
    }
    const p = isScreenDiagonal(inches) ? physicalSize(w, h, diagonal) : null;
    if (!p) {
      out.textContent = t.badDiagonal;
      return;
    }
    const pair = (a: number, b: number) =>
      `${formatNumber(a, { maxDecimals: 1 })} × ${formatNumber(b, { maxDecimals: 1 })}`;
    out.textContent = t.size({
      ppi: formatNumber(p.ppi, { maxDecimals: 0 }),
      cm: pair(p.widthMm / 10, p.heightMm / 10),
      inch: pair(p.widthMm / 25.4, p.heightMm / 25.4),
      pitch: formatNumber(p.pitchMm, { maxDecimals: 3 }),
      sharp: formatNumber(p.sharpCm, { maxDecimals: 0 }),
    });
  }

  function drawCard() {
    if (!slider || !card) return;
    const px = Number(slider.value);
    const ratio = CARD_MM.long / CARD_MM.short;
    // The measured edge lies horizontally, under the ruler the visitor reads.
    card.style.width = `${px}px`;
    card.style.height = `${edge === "long" ? px / ratio : Math.min(px * ratio, 260)}px`;
    if (cardNote) cardNote.textContent = t.cardMm(formatNumber(px, { maxDecimals: 1 }), edge);
  }

  function measure() {
    const reading = getReading();
    if (!slider || !measured || !reading) return;
    const { physicalWidth, physicalHeight } = reading.info;
    const inches = diagonalFromCard(
      physicalWidth,
      physicalHeight,
      Number(slider.value) * reading.pagePixelRatio,
      CARD_MM[edge],
    );
    if (!(inches > 0)) {
      measured.textContent = "";
      return;
    }
    const sold = marketedDiagonal(inches);
    measured.textContent = t.measured(
      formatNumber(inches, { maxDecimals: 1 }),
      formatNumber(inches * 2.54, { maxDecimals: 1 }),
      sold ? formatNumber(sold, { maxDecimals: 1 }) : "",
    );
    if (input) {
      writeNum(input, Math.round(inches * 10) / 10, 1);
      diagonalTouched = true;
      showSize();
    }
  }

  /** Fits the slider to the room there is; a visitor's own setting is kept. */
  function fitCard() {
    if (!slider || !stage) return;
    const room = Math.floor(stage.clientWidth);
    if (room <= 0) return;
    const next = room < NARROW_PX ? "short" : "long";
    const changed = next !== edge;
    edge = next;
    slider.max = String(room);
    if (!cardTouched || changed) {
      const ppi = edge === "short" ? PHONE_CSS_PPI : CSS_PPI;
      slider.value = String(Math.min(room, Math.round((CARD_MM[edge] / 25.4) * ppi)));
      cardTouched = false;
      if (changed && measured) measured.textContent = "";
    }
    root.dataset.cardEdge = edge;
    for (const el of root.querySelectorAll<HTMLElement>("[data-edge-text]")) {
      el.hidden = el.dataset.edgeText !== edge;
    }
    drawCard();
  }

  function showNative() {
    const reading = getReading();
    if (!native || !nativeOut || !reading) return;
    const [w = 0, h = 0] = native.value.split("x").map(Number);
    const current = {
      width: reading.info.physicalWidth,
      height: reading.info.physicalHeight,
    };
    const check = w > 0 ? nativeCheck(current, { width: w, height: h }) : null;
    if (!check) {
      nativeOut.textContent = "";
      return;
    }
    const verdict = t.native(check, `${w} × ${h}`, `${current.width} × ${current.height}`);
    const fix =
      check.state === "below" || check.state === "shape"
        ? ` ${t.fix[fixKey(reading.platform.os)]}`
        : "";
    nativeOut.textContent = verdict + fix;
    nativeOut.dataset.state = check.state;
  }

  input?.addEventListener("input", () => {
    diagonalTouched = true;
    if (measured) measured.textContent = "";
    showSize();
  });
  slider?.addEventListener("input", () => {
    cardTouched = true;
    drawCard();
    measure();
  });
  native?.addEventListener("change", showNative);

  return {
    update() {
      const reading = getReading();
      if (!reading) return;
      // An iPhone or iPad with one possible screen fills the diagonal in by itself.
      const [device, ...others] = appleMatches(reading);
      if (device && others.length === 0 && !diagonalTouched && input) {
        writeNum(input, Math.round(devicePanel(device).inches * 100) / 100, 2);
      }
      fitCard();
      if (cardTouched) measure();
      showSize();
      showNative();
    },
  };
}
