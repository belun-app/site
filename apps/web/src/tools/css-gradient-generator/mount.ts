import {
  type ColorStop,
  type GradientType,
  type RadialShape,
  buildGradient,
} from "@belun/tool-engines/dev/css-gradient-generator";
import { bindCopy } from "../../lib/copy";

interface State {
  type: GradientType;
  angle: number;
  shape: RadialShape;
  stops: ColorStop[];
}

const ACTIVE_CLASSES = ["bg-zinc-900", "dark:bg-zinc-100", "text-white", "dark:text-zinc-900"];
const INACTIVE_CLASSES = ["text-zinc-600", "dark:text-zinc-400"];

export function mount(container: HTMLElement): void {
  const preview = container.querySelector<HTMLElement>("[data-preview]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const stopsWrap = container.querySelector<HTMLElement>("[data-stops]");
  const angleRow = container.querySelector<HTMLElement>("[data-angle-row]");
  const shapeRow = container.querySelector<HTMLElement>("[data-shape-row]");
  const angleSlider = container.querySelector<HTMLInputElement>("[data-angle]");
  const angleNum = container.querySelector<HTMLInputElement>("[data-angle-num]");
  const addBtn = container.querySelector<HTMLButtonElement>("[data-add-stop]");
  const randomBtn = container.querySelector<HTMLButtonElement>("[data-random]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");

  if (!preview || !output || !stopsWrap) return;

  const state: State = {
    type: "linear",
    angle: 90,
    shape: "circle",
    stops: [
      { color: "#6366f1", position: 0 },
      { color: "#ec4899", position: 100 },
    ],
  };

  function setToggle(attr: string, value: string) {
    for (const btn of container.querySelectorAll<HTMLButtonElement>(`[${attr}]`)) {
      const active = btn.getAttribute(attr) === value;
      btn.classList.remove(...ACTIVE_CLASSES, ...INACTIVE_CLASSES);
      btn.classList.add(...(active ? ACTIVE_CLASSES : INACTIVE_CLASSES));
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function update() {
    const result = buildGradient(state);
    if (preview) preview.style.background = result.gradient;
    if (output) output.textContent = result.css;
  }

  function renderStops() {
    if (!stopsWrap) return;
    stopsWrap.textContent = "";
    const removable = state.stops.length > 2;

    state.stops.forEach((stop, index) => {
      const row = document.createElement("div");
      row.className = "flex items-center gap-3";

      const color = document.createElement("input");
      color.type = "color";
      color.value = stop.color;
      color.setAttribute("aria-label", `Stop ${index + 1} color`);
      color.className =
        "h-9 w-9 flex-none cursor-pointer rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5";
      color.addEventListener("input", () => {
        state.stops[index].color = color.value;
        update();
      });

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.value = String(stop.position);
      slider.setAttribute("aria-label", `Stop ${index + 1} position`);
      slider.className = "flex-1 accent-zinc-900 dark:accent-zinc-100";

      const label = document.createElement("span");
      label.className = "w-12 flex-none text-right font-mono text-xs text-zinc-500";
      label.textContent = `${stop.position}%`;

      slider.addEventListener("input", () => {
        const pos = Number(slider.value);
        state.stops[index].position = pos;
        label.textContent = `${pos}%`;
        update();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove stop ${index + 1}`);
      remove.textContent = "×";
      remove.disabled = !removable;
      remove.className =
        "h-8 w-8 flex-none rounded-lg text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed";
      remove.addEventListener("click", () => {
        if (state.stops.length <= 2) return;
        state.stops.splice(index, 1);
        renderStops();
        update();
      });

      row.append(color, slider, label, remove);
      stopsWrap.append(row);
    });
  }

  // Gradient type (linear / radial)
  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-type-btn]")) {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-type-btn");
      if (value !== "linear" && value !== "radial") return;
      state.type = value;
      setToggle("data-type-btn", value);
      angleRow?.classList.toggle("hidden", value !== "linear");
      shapeRow?.classList.toggle("hidden", value !== "radial");
      update();
    });
  }

  // Radial shape (circle / ellipse)
  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-shape-btn]")) {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-shape-btn");
      if (value !== "circle" && value !== "ellipse") return;
      state.shape = value;
      setToggle("data-shape-btn", value);
      update();
    });
  }

  // Angle slider + number, kept in sync
  function setAngle(value: number) {
    const angle = Math.min(360, Math.max(0, Math.round(value) || 0));
    state.angle = angle;
    if (angleSlider) angleSlider.value = String(angle);
    if (angleNum) angleNum.value = String(angle);
    update();
  }

  angleSlider?.addEventListener("input", () => setAngle(Number(angleSlider.value)));
  angleNum?.addEventListener("input", () => setAngle(Number(angleNum.value)));

  // Add a stop midway between the last two, with a blended position
  addBtn?.addEventListener("click", () => {
    const last = state.stops[state.stops.length - 1];
    const prev = state.stops[state.stops.length - 2];
    const position = prev ? Math.round((prev.position + last.position) / 2) : 50;
    state.stops.push({ color: "#22d3ee", position });
    renderStops();
    update();
  });

  // Randomise both colors and keep the current type/angle
  randomBtn?.addEventListener("click", () => {
    const randColor = () => {
      const n = Math.floor(Math.random() * 0xffffff);
      return `#${n.toString(16).padStart(6, "0")}`;
    };
    for (const stop of state.stops) stop.color = randColor();
    if (state.type === "linear") setAngle(Math.floor(Math.random() * 361));
    renderStops();
    update();
  });

  bindCopy(copyBtn, () => output?.textContent ?? "");

  setToggle("data-type-btn", state.type);
  setToggle("data-shape-btn", state.shape);
  angleRow?.classList.toggle("hidden", state.type !== "linear");
  shapeRow?.classList.toggle("hidden", state.type !== "radial");
  if (angleSlider) angleSlider.value = String(state.angle);
  if (angleNum) angleNum.value = String(state.angle);
  renderStops();
  update();
}
