import { checkContrast, parseColor, toHex } from "@belun/tool-engines/dev/color-contrast-checker";
import { formatNumber } from "../../lib/num";

const BADGE_BASE = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const BADGE_PASS = `${BADGE_BASE} bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300`;
const BADGE_FAIL = `${BADGE_BASE} bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300`;
const BADGE_NEUTRAL = `${BADGE_BASE} bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400`;

export function mount(container: HTMLElement): void {
  const fgHex = container.querySelector<HTMLInputElement>("[data-fg-hex]");
  const bgHex = container.querySelector<HTMLInputElement>("[data-bg-hex]");
  const fgColor = container.querySelector<HTMLInputElement>("[data-fg-color]");
  const bgColor = container.querySelector<HTMLInputElement>("[data-bg-color]");
  const swapBtn = container.querySelector<HTMLButtonElement>("[data-swap]");
  const preview = container.querySelector<HTMLElement>("[data-preview]");
  const ratioEl = container.querySelector<HTMLElement>("[data-ratio]");

  if (!fgHex || !bgHex) return;

  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }
  const passText = labels.pass ?? "Pass";
  const failText = labels.fail ?? "Fail";

  type LevelKey = "aaNormal" | "aaLarge" | "aaaNormal" | "aaaLarge" | "uiComponents";
  const badges: Array<{ el: HTMLElement | null; key: LevelKey }> = [
    { el: container.querySelector<HTMLElement>("[data-aa-normal]"), key: "aaNormal" },
    { el: container.querySelector<HTMLElement>("[data-aa-large]"), key: "aaLarge" },
    { el: container.querySelector<HTMLElement>("[data-aaa-normal]"), key: "aaaNormal" },
    { el: container.querySelector<HTMLElement>("[data-aaa-large]"), key: "aaaLarge" },
    { el: container.querySelector<HTMLElement>("[data-ui-components]"), key: "uiComponents" },
  ];

  function update() {
    if (!fgHex || !bgHex) return;
    const result = checkContrast(fgHex.value, bgHex.value);

    if (ratioEl)
      ratioEl.textContent = result.valid
        ? `${formatNumber(result.ratio, { decimals: 2 })}:1`
        : result.ratioText;

    for (const badge of badges) {
      if (!badge.el) continue;
      if (!result.valid) {
        badge.el.textContent = "—";
        badge.el.className = BADGE_NEUTRAL;
      } else if (result[badge.key]) {
        badge.el.textContent = passText;
        badge.el.className = BADGE_PASS;
      } else {
        badge.el.textContent = failText;
        badge.el.className = BADGE_FAIL;
      }
    }

    if (result.valid) {
      if (preview) {
        preview.style.color = result.foregroundHex;
        preview.style.backgroundColor = result.backgroundHex;
      }
      if (fgColor) fgColor.value = result.foregroundHex;
      if (bgColor) bgColor.value = result.backgroundHex;
    }
  }

  function bindPair(hexInput: HTMLInputElement, colorInput: HTMLInputElement | null) {
    hexInput.addEventListener("input", update);
    colorInput?.addEventListener("input", () => {
      hexInput.value = colorInput.value;
      update();
    });
    hexInput.addEventListener("blur", () => {
      const parsed = parseColor(hexInput.value);
      if (parsed) hexInput.value = toHex(parsed);
    });
  }

  bindPair(fgHex, fgColor);
  bindPair(bgHex, bgColor);

  swapBtn?.addEventListener("click", () => {
    const tmp = fgHex.value;
    fgHex.value = bgHex.value;
    bgHex.value = tmp;
    update();
  });

  update();
}
