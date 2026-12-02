import {
  type AppleScreen,
  MAC_PANELS,
  type MacPanel,
  matchApple,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";
import { formatNumber, pageLang } from "../../lib/num";
import { type ScreenStrings, localModels } from "../../lib/screen-strings";
import type { Reading } from "./mount";

/** Apple devices with this screen; empty on everything that is not an iPhone or iPad. */
export function appleMatches({ platform, css, info, uncertain }: Reading): AppleScreen[] {
  if (uncertain || (platform.os !== "iphone" && platform.os !== "ipad")) return [];
  return matchApple(platform.os, css.width, css.height, info.systemScale);
}

function macMatch({ info }: Reading): MacPanel | undefined {
  return MAC_PANELS.find((p) => p.w === info.physicalWidth && p.h === info.physicalHeight);
}

/** Every device the device line names. */
export function knownDevices(reading: Reading): Array<AppleScreen | MacPanel> {
  if (reading.platform.os !== "macos") return appleMatches(reading);
  const mac = macMatch(reading);
  return mac ? [mac] : [];
}

/** "iPhone 16 Pro, 17, 17 Pro, 18 Pro: 6.3 inches, 460 PPI", or "". */
export function deviceText(reading: Reading, t: ScreenStrings): string {
  if (reading.platform.os === "macos") {
    const mac = macMatch(reading);
    return mac
      ? t.device(
          localModels(mac.models, pageLang()),
          formatNumber(mac.inches),
          formatNumber(mac.ppi),
        )
      : "";
  }
  const matches = appleMatches(reading);
  const lines = matches.map((d) => {
    const line = t.device(
      localModels(d.models, pageLang()),
      formatNumber(d.inches),
      formatNumber(d.ppi),
    );
    return d.panel ? `${line}, ${t.panelNote(`${d.panel[0]} × ${d.panel[1]}`)}` : line;
  });
  // The large iPhones report 375 × 812 as well when Display Zoom is set to Larger Text.
  if (matches.some((d) => d.kind === "iphone" && d.w === 375 && d.h === 812)) {
    lines.push(t.displayZoom);
  }
  return lines.join(t.deviceOr);
}

/**
 * macOS can draw more pixels than the panel has and shrink the picture. The browser only sees
 * the drawn size; a built-in panel of the same shape is the likely real one, and for a monitor
 * the note only says that the panel may differ.
 */
export function macNote({ platform, info }: Reading, t: ScreenStrings): string {
  if (platform.os !== "macos" || info.systemScale !== 2) return "";
  const { physicalWidth: w, physicalHeight: h } = info;
  if (MAC_PANELS.some((p) => p.w === w && p.h === h)) return "";
  // Notched panels have shapes of their own (1.538-1.547), so the ratio tells them from monitors.
  const near = MAC_PANELS.filter((p) => Math.abs(p.w / p.h - w / h) < 0.0015 && p.w / p.h < 1.6);
  if (near.length === 0) return t.macMonitor(`${w} × ${h}`);
  const panel = near
    .map((p) => `${p.w} × ${p.h} (${localModels(p.models, pageLang())})`)
    .join(" / ");
  return t.macScaled(`${w} × ${h}`, panel);
}
