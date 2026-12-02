import {
  type BorderRadiusCorners,
  buildBorderRadius,
} from "@belun/tool-engines/dev/css-border-radius-generator";
import { bindCopy } from "../../lib/copy";

const CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;
type Corner = (typeof CORNERS)[number];

const PX_MAX = 150;
const PERCENT_MAX = 50;

export function mount(container: HTMLElement): void {
  const previewBox = container.querySelector<HTMLElement>("[data-preview-box]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const linkBox = container.querySelector<HTMLInputElement>("[data-link]");
  const unitSelect = container.querySelector<HTMLSelectElement>("[data-unit]");

  const sliders = new Map<Corner, HTMLInputElement>();
  const labels = new Map<Corner, HTMLElement>();
  for (const corner of CORNERS) {
    const slider = container.querySelector<HTMLInputElement>(`[data-corner="${corner}"]`);
    const label = container.querySelector<HTMLElement>(`[data-corner-value="${corner}"]`);
    if (slider) sliders.set(corner, slider);
    if (label) labels.set(corner, label);
  }

  if (!previewBox || !output || sliders.size !== CORNERS.length) return;

  const state: BorderRadiusCorners = {
    topLeft: 24,
    topRight: 24,
    bottomRight: 24,
    bottomLeft: 24,
    unit: "px",
  };
  for (const corner of CORNERS) {
    const slider = sliders.get(corner);
    if (slider) state[corner] = Number(slider.value) || 0;
  }

  function setCorner(corner: Corner, value: number): void {
    state[corner] = value;
    const slider = sliders.get(corner);
    if (slider) slider.value = String(value);
    const label = labels.get(corner);
    if (label) label.textContent = `${value}${state.unit}`;
  }

  function update(): void {
    const result = buildBorderRadius(state);
    if (previewBox) previewBox.style.borderRadius = result.radius;
    if (output) output.textContent = result.css;
  }

  for (const corner of CORNERS) {
    sliders.get(corner)?.addEventListener("input", () => {
      const value = Number(sliders.get(corner)?.value) || 0;
      if (linkBox?.checked) {
        for (const c of CORNERS) setCorner(c, value);
      } else {
        setCorner(corner, value);
      }
      update();
    });
  }

  // Re-syncing all corners on link makes the "linked" state visible immediately.
  linkBox?.addEventListener("change", () => {
    if (!linkBox.checked) return;
    for (const corner of CORNERS) setCorner(corner, state.topLeft);
    update();
  });

  unitSelect?.addEventListener("change", () => {
    state.unit = unitSelect.value === "%" ? "%" : "px";
    const max = state.unit === "%" ? PERCENT_MAX : PX_MAX;
    for (const corner of CORNERS) {
      const slider = sliders.get(corner);
      if (slider) slider.max = String(max);
      setCorner(corner, Math.min(state[corner], max));
    }
    update();
  });

  bindCopy(copyBtn, () => output?.textContent ?? "");

  update();
}
