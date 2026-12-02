import type { ScreenStrings } from "../../lib/screen-strings";
import type { Reading } from "./mount";

const MARK = ["bg-emerald-50", "dark:bg-emerald-900/30", "font-semibold"];

function setMark(el: HTMLElement, on: boolean, label: string): void {
  el.classList[on ? "add" : "remove"](...MARK);
  const tag = el.querySelector<HTMLElement>("[data-mark-tag]");
  if (tag) {
    tag.textContent = on ? label : "";
    tag.hidden = !on;
  }
}

let openedOs = false;

/** Marks the visitor's screen in the reference tables below the tool and opens their system. */
export function markPage(reading: Reading, t: ScreenStrings): void {
  const { info, platform, css, uncertain } = reading;
  const long = Math.max(info.physicalWidth, info.physicalHeight);
  const short = Math.min(info.physicalWidth, info.physicalHeight);
  for (const el of document.querySelectorAll<HTMLElement>("[data-mark-res]")) {
    setMark(el, el.dataset.markRes === `${long}x${short}`, t.yours);
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-mark-scale]")) {
    setMark(el, el.dataset.markScale === `${long}x${short}@${info.systemScale}`, t.yours);
  }
  const pl = Math.max(css.width, css.height);
  const ps = Math.min(css.width, css.height);
  for (const el of document.querySelectorAll<HTMLElement>("[data-mark-apple]")) {
    const mine =
      !uncertain &&
      (platform.os === "iphone" || platform.os === "ipad") &&
      el.dataset.markApple === `${platform.os}:${ps}x${pl}@${info.systemScale}`;
    setMark(el, mine, t.yours);
  }
  if (!openedOs && platform.os) {
    openedOs = true;
    const own = document.querySelector<HTMLDetailsElement>(`details[data-os~="${platform.os}"]`);
    if (own) {
      for (const el of document.querySelectorAll<HTMLDetailsElement>("details[data-os]")) {
        el.open = el === own;
      }
    }
  }
}
