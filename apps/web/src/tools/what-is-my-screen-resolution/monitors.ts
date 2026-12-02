import {
  realResolution,
  resolutionName,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";
import { formatNumber } from "../../lib/num";
import type { ScreenStrings } from "../../lib/screen-strings";

/** Window Management API (Chrome and Edge on a computer), not in TypeScript's DOM library. */
interface ScreenDetailed extends Screen {
  readonly left: number;
  readonly top: number;
  readonly isPrimary: boolean;
  readonly isInternal: boolean;
  readonly devicePixelRatio: number;
  readonly label: string;
}

interface ScreenDetails extends EventTarget {
  readonly screens: readonly ScreenDetailed[];
  readonly currentScreen: ScreenDetailed;
}

type WindowWithScreens = Window & { getScreenDetails?: () => Promise<ScreenDetails> };

/** Widest the plan of the desk is drawn, px. */
const PLAN_WIDTH = 480;
const PLAN_HEIGHT = 180;

/** The "all my monitors" panel: one click, one permission, every screen with its position. */
export function createMonitors(root: HTMLElement, t: ScreenStrings): { start(): void } {
  const panel = root.querySelector<HTMLElement>("[data-monitors]");
  const button = root.querySelector<HTMLButtonElement>("[data-monitors-btn]");
  const status = root.querySelector<HTMLElement>("[data-monitors-status]");
  const plan = root.querySelector<HTMLElement>("[data-monitors-plan]");
  const list = root.querySelector<HTMLElement>("[data-monitors-list]");
  let details: ScreenDetails | null = null;

  function render() {
    if (!details || !plan || !list) return;
    const screens = [...details.screens];
    const current = details.currentScreen;
    plan.replaceChildren();
    list.replaceChildren();

    const left = Math.min(...screens.map((s) => s.left));
    const top = Math.min(...screens.map((s) => s.top));
    const width = Math.max(...screens.map((s) => s.left + s.width)) - left;
    const height = Math.max(...screens.map((s) => s.top + s.height)) - top;
    const k = Math.min(PLAN_WIDTH / width, PLAN_HEIGHT / height);
    plan.style.aspectRatio = `${width} / ${height}`;
    plan.style.width = `${Math.round(width * k)}px`;
    plan.hidden = false;

    screens.forEach((s, i) => {
      const isCurrent = s === current;
      const scale = s.devicePixelRatio || 1;
      const real = realResolution(s.width, s.height, scale);

      const box = document.createElement("div");
      box.className = `absolute flex items-center justify-center rounded border text-sm font-semibold ${
        isCurrent
          ? "border-emerald-600 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200"
          : "border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-900"
      }`;
      box.style.left = `${((s.left - left) / width) * 100}%`;
      box.style.top = `${((s.top - top) / height) * 100}%`;
      box.style.width = `${(s.width / width) * 100}%`;
      box.style.height = `${(s.height / height) * 100}%`;
      box.textContent = String(i + 1);
      plan.append(box);

      const tags = [
        isCurrent && t.tags.current,
        s.isPrimary && t.tags.primary,
        s.isInternal ? t.tags.internal : t.tags.external,
      ].filter(Boolean);
      const item = document.createElement("li");
      item.className = "text-sm";
      const name = document.createElement("span");
      name.className = "font-medium";
      name.textContent = `${i + 1}. ${s.label || t.monitor(i + 1)}`;
      const line = document.createElement("span");
      line.className = "block text-zinc-600 dark:text-zinc-400 tabular-nums";
      line.textContent = `${t.monitorLine(
        `${real.width} × ${real.height}`,
        resolutionName(real.width, real.height),
        formatNumber(scale * 100, { maxDecimals: 1 }),
        `${s.width} × ${s.height}`,
      )} (${tags.join(", ")})`;
      item.append(name, line);
      list.append(item);
    });
    if (status) status.textContent = screens.length === 1 ? t.monitorsOne : "";
  }

  return {
    start() {
      const w = window as WindowWithScreens;
      if (!panel || !button || typeof w.getScreenDetails !== "function") return;
      panel.hidden = false;
      button.addEventListener("click", async () => {
        try {
          if (!details) {
            details = (await w.getScreenDetails?.()) ?? null;
            details?.addEventListener("screenschange", render);
            details?.addEventListener("currentscreenchange", render);
          }
          render();
        } catch {
          if (status) status.textContent = t.monitorsDenied;
        }
      });
    },
  };
}
