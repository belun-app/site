import {
  BEZIER_PRESETS,
  type BezierPoint,
  type CubicBezierOptions,
  buildCubicBezierCss,
} from "@belun/tool-engines/dev/cubic-bezier-easing-generator";
import { bindCopy } from "../../lib/copy";
import { bindArrowStep, formatNumber, readNum } from "../../lib/num";

const SIZE = 240;
const Y_MIN = -0.5;
const Y_MAX = 1.5;
const Y_RANGE = Y_MAX - Y_MIN;

type HandleKey = "p1" | "p2";

function toSvgX(x: number): number {
  return x * SIZE;
}
function toSvgY(y: number): number {
  return ((Y_MAX - y) / Y_RANGE) * SIZE;
}
function fromSvgX(sx: number): number {
  return Math.min(1, Math.max(0, sx / SIZE));
}
function fromSvgY(sy: number): number {
  return Math.min(Y_MAX, Math.max(Y_MIN, Y_MAX - (sy / SIZE) * Y_RANGE));
}

export function mount(container: HTMLElement): void {
  const svg = container.querySelector<SVGSVGElement>("[data-graph]");
  const curve = container.querySelector<SVGPathElement>("[data-curve]");
  const handleLines = {
    p1: container.querySelector<SVGLineElement>('[data-handle-line="p1"]'),
    p2: container.querySelector<SVGLineElement>('[data-handle-line="p2"]'),
  };
  const handles = {
    p1: container.querySelector<SVGCircleElement>('[data-handle="p1"]'),
    p2: container.querySelector<SVGCircleElement>('[data-handle="p2"]'),
  };
  const inputs = {
    x1: container.querySelector<HTMLInputElement>("[data-x1]"),
    y1: container.querySelector<HTMLInputElement>("[data-y1]"),
    x2: container.querySelector<HTMLInputElement>("[data-x2]"),
    y2: container.querySelector<HTMLInputElement>("[data-y2]"),
  };
  const output = container.querySelector<HTMLElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const playBtn = container.querySelector<HTMLButtonElement>("[data-play]");
  const ball = container.querySelector<HTMLElement>("[data-ball]");
  const track = container.querySelector<HTMLElement>("[data-track]");

  if (!svg || !curve || !handles.p1 || !handles.p2 || !output) return;

  const preset = BEZIER_PRESETS.ease;
  const state: CubicBezierOptions = {
    p1: { ...preset.p1 },
    p2: { ...preset.p2 },
  };

  function update(): void {
    if (!curve || !svg || !handles.p1 || !handles.p2 || !output) return;

    const startX = toSvgX(0);
    const startY = toSvgY(0);
    const endX = toSvgX(1);
    const endY = toSvgY(1);
    const p1x = toSvgX(state.p1.x);
    const p1y = toSvgY(state.p1.y);
    const p2x = toSvgX(state.p2.x);
    const p2y = toSvgY(state.p2.y);

    curve.setAttribute("d", `M ${startX},${startY} C ${p1x},${p1y} ${p2x},${p2y} ${endX},${endY}`);

    handleLines.p1?.setAttribute("x1", String(startX));
    handleLines.p1?.setAttribute("y1", String(startY));
    handleLines.p1?.setAttribute("x2", String(p1x));
    handleLines.p1?.setAttribute("y2", String(p1y));
    handleLines.p2?.setAttribute("x1", String(endX));
    handleLines.p2?.setAttribute("y1", String(endY));
    handleLines.p2?.setAttribute("x2", String(p2x));
    handleLines.p2?.setAttribute("y2", String(p2y));

    handles.p1?.setAttribute("cx", String(p1x));
    handles.p1?.setAttribute("cy", String(p1y));
    handles.p2?.setAttribute("cx", String(p2x));
    handles.p2?.setAttribute("cy", String(p2y));

    const result = buildCubicBezierCss(state);
    output.textContent = result.css;

    syncInput(inputs.x1, state.p1.x);
    syncInput(inputs.y1, state.p1.y);
    syncInput(inputs.x2, state.p2.x);
    syncInput(inputs.y2, state.p2.y);
  }

  // The field being typed in keeps the user's text ("0," mid-typing must not become "0,00").
  function syncInput(input: HTMLInputElement | null, n: number): void {
    if (!input || input === document.activeElement) return;
    input.value = formatNumber(n, { decimals: 2, grouping: false });
  }

  function pointFromEvent(event: PointerEvent): BezierPoint {
    const rect = svg?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = ((event.clientX - rect.left) / rect.width) * SIZE;
    const sy = ((event.clientY - rect.top) / rect.height) * SIZE;
    return { x: fromSvgX(sx), y: fromSvgY(sy) };
  }

  function bindHandle(key: HandleKey): void {
    const handle = handles[key];
    if (!handle) return;

    handle.addEventListener("pointerdown", (event) => {
      handle.setPointerCapture(event.pointerId);

      function onMove(moveEvent: PointerEvent): void {
        state[key] = pointFromEvent(moveEvent);
        update();
      }
      function onUp(): void {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
      }

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
    });
  }

  bindHandle("p1");
  bindHandle("p2");

  function bindNumberInput(input: HTMLInputElement | null, key: HandleKey, axis: "x" | "y"): void {
    input?.addEventListener("input", () => {
      const value = readNum(input);
      if (!Number.isFinite(value)) return;
      state[key][axis] = axis === "x" ? Math.min(1, Math.max(0, value)) : value;
      update();
    });
  }

  for (const input of [inputs.x1, inputs.y1, inputs.x2, inputs.y2]) {
    bindArrowStep(input, { step: 0.01 });
    // Tidy the field once the user leaves it.
    input?.addEventListener("blur", update);
  }
  bindNumberInput(inputs.x1, "p1", "x");
  bindNumberInput(inputs.y1, "p1", "y");
  bindNumberInput(inputs.x2, "p2", "x");
  bindNumberInput(inputs.y2, "p2", "y");

  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    btn.addEventListener("click", () => {
      const name = btn.getAttribute("data-preset") ?? "";
      const chosen = BEZIER_PRESETS[name];
      if (!chosen) return;
      state.p1 = { ...chosen.p1 };
      state.p2 = { ...chosen.p2 };
      update();
    });
  }

  bindCopy(copyBtn, () => output?.textContent ?? "");

  let playing = false;
  playBtn?.addEventListener("click", () => {
    if (!ball || !track || playing) return;
    playing = true;
    const distance = track.clientWidth - ball.clientWidth;
    const result = buildCubicBezierCss(state);

    ball.style.transition = "none";
    ball.style.transform = "translateX(0)";
    void ball.offsetWidth;
    ball.style.transition = `transform 900ms ${result.value}`;
    ball.style.transform = `translateX(${distance}px)`;

    setTimeout(() => {
      playing = false;
    }, 950);
  });

  update();
}
