import { type ShadowLayer, buildBoxShadow } from "@belun/tool-engines/dev/css-box-shadow-generator";
import { bindCopy } from "../../lib/copy";

interface SliderSpec {
  key: "offsetX" | "offsetY" | "blur" | "spread" | "opacity";
  min: number;
  max: number;
  unit: string;
}

const SLIDERS: SliderSpec[] = [
  { key: "offsetX", min: -100, max: 100, unit: "px" },
  { key: "offsetY", min: -100, max: 100, unit: "px" },
  { key: "blur", min: 0, max: 100, unit: "px" },
  { key: "spread", min: -50, max: 50, unit: "px" },
  { key: "opacity", min: 0, max: 100, unit: "%" },
];

export function mount(container: HTMLElement): void {
  const previewBox = container.querySelector<HTMLElement>("[data-preview-box]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const layersWrap = container.querySelector<HTMLElement>("[data-layers]");
  const addBtn = container.querySelector<HTMLButtonElement>("[data-add-layer]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");

  if (!previewBox || !output || !layersWrap) return;

  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }
  const label = (key: string) => labels[key] ?? key;

  const layers: ShadowLayer[] = [
    { offsetX: 0, offsetY: 8, blur: 24, spread: 0, color: "#000000", opacity: 25, inset: false },
  ];

  function update() {
    const result = buildBoxShadow(layers);
    if (previewBox) previewBox.style.boxShadow = result.shadow;
    if (output) output.textContent = result.css;
  }

  function renderLayers() {
    if (!layersWrap) return;
    layersWrap.textContent = "";
    const removable = layers.length > 1;

    layers.forEach((layer, index) => {
      const card = document.createElement("div");
      card.className =
        "rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 space-y-3";

      const head = document.createElement("div");
      head.className = "flex flex-wrap items-center gap-3";

      const title = document.createElement("span");
      title.className = "text-xs font-semibold uppercase tracking-wide text-zinc-500";
      title.textContent = `${label("layer")} ${index + 1}`;

      const color = document.createElement("input");
      color.type = "color";
      color.value = layer.color;
      color.setAttribute("aria-label", `${label("layer")} ${index + 1} — ${label("color")}`);
      color.className =
        "h-9 w-9 flex-none cursor-pointer rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent p-0.5";
      color.addEventListener("input", () => {
        layers[index].color = color.value;
        update();
      });

      const insetLabel = document.createElement("label");
      insetLabel.className =
        "flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300";
      const inset = document.createElement("input");
      inset.type = "checkbox";
      inset.checked = layer.inset;
      inset.className = "h-4 w-4 accent-zinc-900 dark:accent-zinc-100";
      inset.addEventListener("change", () => {
        layers[index].inset = inset.checked;
        update();
      });
      insetLabel.append(inset, document.createTextNode("inset"));

      const spacer = document.createElement("span");
      spacer.className = "flex-1";

      const remove = document.createElement("button");
      remove.type = "button";
      remove.setAttribute("aria-label", `${label("remove")} ${index + 1}`);
      remove.textContent = "×";
      remove.disabled = !removable;
      remove.className =
        "h-8 w-8 flex-none rounded-lg text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed";
      remove.addEventListener("click", () => {
        if (layers.length <= 1) return;
        layers.splice(index, 1);
        renderLayers();
        update();
      });

      head.append(title, spacer, color, insetLabel, remove);
      card.append(head);

      for (const spec of SLIDERS) {
        const row = document.createElement("div");
        row.className = "flex items-center gap-3";

        const name = document.createElement("span");
        name.className = "w-16 flex-none text-xs text-zinc-500";
        name.textContent = label(spec.key);

        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = String(spec.min);
        slider.max = String(spec.max);
        slider.value = String(layer[spec.key]);
        slider.setAttribute("aria-label", `${label("layer")} ${index + 1} — ${label(spec.key)}`);
        slider.className = "flex-1 accent-zinc-900 dark:accent-zinc-100";

        const value = document.createElement("span");
        value.className = "w-14 flex-none text-right font-mono text-xs text-zinc-500";
        value.textContent = `${layer[spec.key]}${spec.unit}`;

        slider.addEventListener("input", () => {
          const n = Number(slider.value);
          layers[index][spec.key] = n;
          value.textContent = `${n}${spec.unit}`;
          update();
        });

        row.append(name, slider, value);
        card.append(row);
      }

      layersWrap.append(card);
    });
  }

  // A second layer starts as a tighter, darker shadow — a common layered-depth recipe.
  addBtn?.addEventListener("click", () => {
    layers.push({
      offsetX: 0,
      offsetY: 2,
      blur: 6,
      spread: 0,
      color: "#000000",
      opacity: 20,
      inset: false,
    });
    renderLayers();
    update();
  });

  bindCopy(copyBtn, () => output?.textContent ?? "", { copiedLabel: labels.copied });

  renderLayers();
  update();
}
