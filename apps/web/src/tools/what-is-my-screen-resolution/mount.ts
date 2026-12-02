import {
  type AppleScreen,
  IOS_PRIVATE_SIZES_SINCE,
  type Platform,
  type ScreenInfoResult,
  analyzeScreen,
  breakpointAt,
  detectPlatform,
  estimateZoom,
  iosVersion,
  iphoneSizeUncertain,
  screenIsHidden,
  simplifyAspectRatio,
  tierCheck,
  unmaskIphone,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";
import { copyWithFeedback } from "../../lib/copy";
import { formatNumber, formatPercent, pageLang } from "../../lib/num";
import { SCREEN_STRINGS } from "../../lib/screen-strings";
import { deviceText, macNote } from "./device";
import { markPage } from "./mark";
import { createMonitors } from "./monitors";
import { measureRefresh } from "./refresh";
import { createSizePanel } from "./size";

/** What the panels need to know about the screen the window is on. */
export interface Reading {
  info: ScreenInfoResult;
  platform: Platform;
  /** Real pixels per CSS pixel of this page: device pixel ratio, with page zoom. */
  pagePixelRatio: number;
  /** Size in points / CSS pixels, portrait or landscape as held. */
  css: { width: number; height: number };
  /** The size may be one of the fixed sizes of private iPhone tabs, so it names no device. */
  uncertain: boolean;
}

const mq = (query: string): boolean => window.matchMedia?.(query).matches ?? false;

export function mount(container: HTMLElement): void {
  const t = SCREEN_STRINGS[pageLang()];
  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-copy]");
  const btnCopyAll = container.querySelector<HTMLButtonElement>("[data-copy-all]");
  const resName = get("data-res-name");
  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const mobile = platform.os === "iphone" || platform.os === "ipad" || platform.os === "android";

  const set = (attr: string, value: string) => {
    const el = get(attr);
    if (el) el.textContent = value || "—";
  };
  /** A line that is only there when it has something to say. */
  const note = (attr: string, value: string) => {
    const el = get(attr);
    if (!el) return;
    el.textContent = value;
    el.hidden = !value;
  };

  const orientationLabels: Record<string, string> = {
    Landscape: t.landscape,
    Portrait: t.portrait,
    Square: t.square,
  };

  /** "9:19.5" is written "9:19,5" in Russian. */
  const localRatio = (ratio: string) => (pageLang() === "ru" ? ratio.replace(".", ",") : ratio);

  // Phones and tablets run at their own resolution and have no monitor list.
  const nativePanel = get("data-native-panel");
  if (nativePanel) nativePanel.hidden = mobile;

  let reading: Reading | null = null;

  const sizePanel = createSizePanel(container, t, () => reading);
  const monitors = createMonitors(container, t);

  /** Before iOS 17 private tabs report the true size. */
  const fixedSizes =
    platform.os === "iphone" && iosVersion(navigator.userAgent) >= IOS_PRIVATE_SIZES_SINCE;
  /** The phone found behind a fixed size in portrait; it stays the same when turned. */
  let behindFixed: { reported: string; real: AppleScreen } | null = null;

  /** Screen size as held: iOS keeps reporting the portrait size in landscape. */
  function screenSize(): { width: number; height: number } {
    const { width, height } = window.screen;
    if (platform.os !== "iphone" && platform.os !== "ipad") return { width, height };
    // The media query looks at the window, and on an iPad that can be a narrow half of a
    // screen in landscape.
    const held = platform.os === "ipad" ? window.screen.orientation?.type : undefined;
    const landscape = held ? held.startsWith("landscape") : mq("(orientation: landscape)");
    const short = Math.min(width, height);
    const long = Math.max(width, height);
    return landscape ? { width: long, height: short } : { width: short, height: long };
  }

  function update() {
    const dpr = window.devicePixelRatio;
    const view = { width: window.innerWidth, height: window.innerHeight };
    let css = screenSize();

    // Private tabs of Safari on an iPhone report one of four fixed sizes; in portrait the
    // page itself is as wide as the phone, which gives the real one away.
    let unmasked = "";
    let uncertain = false;
    if (fixedSizes) {
      const short = Math.min(css.width, css.height);
      const long = Math.max(css.width, css.height);
      const reported = `${short} × ${long}`;
      const upright = css.height > css.width;
      const pinched = Math.abs((window.visualViewport?.scale ?? 1) - 1) >= 0.01;
      const found = upright && !pinched ? unmaskIphone(short, long, view.width, dpr) : null;
      if (found) behindFixed = { reported, real: found };
      if (behindFixed?.reported === reported) {
        const { w, h } = behindFixed.real;
        unmasked = t.unmaskedNote(reported, `${w} × ${h}`);
        css = upright ? { width: w, height: h } : { width: h, height: w };
      } else if (!pinched) {
        uncertain = iphoneSizeUncertain(short, long, upright ? view.width : 0, dpr);
        if (uncertain) unmasked = t.fixedSizeNote(reported);
      }
    }

    // The raw reading: a hidden screen is the window as it is, whichever way it is turned.
    const fullscreen =
      (window as Window & { fullScreen?: boolean }).fullScreen === true ||
      mq("(display-mode: fullscreen)");
    const raw = { width: window.screen.width, height: window.screen.height };
    const hidden = screenIsHidden(platform, raw, view, fullscreen);
    if (hidden) css = raw;

    // Chrome and Edge multiply devicePixelRatio by the page zoom and leave screen.width
    // alone; Firefox changes both in opposite directions and Safari neither, so only a
    // Chromium reading needs the zoom taken out.
    const zoom = mobile
      ? 0
      : estimateZoom(
          window.outerWidth,
          view.width,
          {
            outer: window.outerHeight,
            inner: view.height,
          },
          platform.browser,
        );
    const zoomInDpr = platform.browser === "chromium" ? zoom : 0;

    const info = analyzeScreen({
      screenWidth: css.width,
      screenHeight: css.height,
      // A fixed size of a private tab is reported for both; the true one is not known.
      availWidth: unmasked ? 0 : window.screen.availWidth,
      availHeight: unmasked ? 0 : window.screen.availHeight,
      viewportWidth: view.width,
      viewportHeight: view.height,
      devicePixelRatio: dpr,
      colorDepth: window.screen.colorDepth,
      zoomPercent: zoomInDpr,
    });
    reading = {
      info,
      platform,
      pagePixelRatio: ((dpr || 1) * (platform.browser === "webkit" && zoom ? zoom : 100)) / 100,
      css,
      uncertain,
    };

    const real = info.physicalResolution;
    set("data-physical", real && !info.physicalExact ? t.about(real) : real);
    if (resName) {
      resName.textContent = info.resolutionName;
      resName.hidden = !info.resolutionName;
    }
    set("data-resolution", info.resolution);

    const ratio = localRatio(info.aspectRatio);
    const tiers = tierCheck(info.physicalWidth, info.physicalHeight);
    const orientation = orientationLabels[info.orientation] ?? info.orientation;
    const of4k = tiers.find((x) => x.id === "4K")?.percent ?? 0;
    note(
      "data-verdict",
      tiers.length ? t.verdict(ratio, orientation, tiers, formatNumber(of4k)) : "",
    );
    for (const tier of tiers) {
      const chip = container.querySelector<HTMLElement>(`[data-tier="${tier.id}"]`);
      if (!chip) continue;
      chip.dataset.meets = String(tier.meets);
      const mark = chip.querySelector("[data-tier-mark]");
      if (mark) mark.textContent = tier.meets ? "✓" : "✗";
      const pct = chip.querySelector("[data-tier-percent]");
      if (pct) pct.textContent = formatPercent(tier.percent);
    }

    note("data-zoom-note", zoomInDpr ? t.zoomNote(String(zoomInDpr)) : "");
    note("data-hidden-note", hidden ? t.hiddenNote : "");
    note("data-unmasked-note", unmasked);
    note("data-mac-note", macNote(reading, t));

    set("data-viewport", info.viewport);
    note(
      "data-breakpoints",
      view.width > 0
        ? t.breakpoints(breakpointAt("tailwind", view.width), breakpointAt("bootstrap", view.width))
        : "",
    );
    set("data-available", info.available);
    set("data-aspect", ratio);
    note(
      "data-aspect-window",
      view.width > 0 && view.height > 0
        ? localRatio(simplifyAspectRatio(view.width, view.height))
        : "",
    );
    set("data-orientation", info.orientation ? orientation : "");
    set(
      "data-dpr",
      info.pixelRatio > 0
        ? `${formatNumber(info.pixelRatio)} — ${t.density[info.pixelDensity] ?? ""}`
        : "",
    );
    const scalePercent = formatNumber(info.systemScale * 100, { maxDecimals: 1 });
    note(
      "data-scale",
      !info.systemScale || mobile
        ? ""
        : zoomInDpr
          ? t.scaleZoom(scalePercent, String(zoomInDpr))
          : platform.browser === "firefox"
            ? t.scaleFirefox(scalePercent)
            : t.scale(scalePercent),
    );
    set("data-color-depth", info.colorDepth > 0 ? `${info.colorDepth}${t.bit}` : "");
    const gamut = mq("(color-gamut: rec2020)")
      ? t.gamut.rec2020
      : mq("(color-gamut: p3)")
        ? t.gamut.p3
        : t.gamut.srgb;
    note("data-gamut", `${gamut}, ${mq("(dynamic-range: high)") ? t.hdr : t.sdr}`);
    set(
      "data-megapixels",
      info.megapixels > 0
        ? `${formatNumber(info.megapixels, { maxDecimals: 1 })} ${t.megapixels}`
        : "",
    );
    const points = navigator.maxTouchPoints ?? 0;
    set("data-touch", points > 0 ? t.touch(points) : t.noTouch);

    const device = deviceText(reading, t);
    set("data-device", device);
    const deviceRow = container.querySelector<HTMLElement>("[data-device-row]");
    if (deviceRow) deviceRow.hidden = !device;

    sizePanel.update();
    markPage(reading, t);
  }

  // Show the visitor's screen data the moment the page loads, before any
  // subscription that an old browser might not support.
  update();

  let measuring = 0;
  function measureHz() {
    const run = ++measuring;
    set("data-refresh", t.measuring);
    measureRefresh((hz) => {
      if (run === measuring) set("data-refresh", hz > 0 ? t.hz(formatNumber(hz)) : t.noHz);
    });
  }
  // The first frames after the load are busy; the measurement ignores long ones anyway.
  setTimeout(measureHz, 400);
  container.querySelector("[data-measure-hz]")?.addEventListener("click", measureHz);

  /** The window may have moved to another monitor: everything can be different. */
  const screenKey = () =>
    `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`;
  let lastScreen = screenKey();
  function onScreenChange() {
    const key = screenKey();
    const moved = key !== lastScreen;
    lastScreen = key;
    update();
    if (moved) measureHz();
  }

  window.addEventListener("resize", onScreenChange);
  window.addEventListener("focus", onScreenChange);
  // Chrome fires "change" on the Screen object when the window crosses to another monitor.
  (window.screen as Screen & Partial<EventTarget>).addEventListener?.("change", onScreenChange);
  const portrait = window.matchMedia?.("(orientation: portrait)");
  // Safari < 14 only has the legacy addListener API.
  if (portrait?.addEventListener) portrait.addEventListener("change", onScreenChange);
  else portrait?.addListener?.(onScreenChange);

  monitors.start();

  btnCopy?.addEventListener("click", async () => {
    const info = reading?.info;
    if (!info?.physicalResolution) return;
    await copyWithFeedback(btnCopy, `${info.physicalWidth}x${info.physicalHeight}`);
  });

  // "Copy all": every card as "Label: value", plus the browser and the date, ready
  // to paste into a bug report.
  btnCopyAll?.addEventListener("click", async () => {
    if (!reading?.info.physicalResolution) return;
    const lines: string[] = [];
    for (const row of container.querySelectorAll<HTMLElement>("[data-spec-row]:not([hidden])")) {
      const label = row.querySelector("[data-spec-label]")?.textContent?.trim();
      const values = [...row.querySelectorAll<HTMLElement>("[data-spec-value]")]
        .filter((el) => !el.hidden)
        .map((el) => el.textContent?.trim() ?? "")
        .filter((v) => v && v !== "—");
      if (label && values.length) lines.push(`${label}: ${values.join(", ")}`);
    }
    lines.push(`User agent: ${navigator.userAgent}`);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    // Local date: toISOString() is UTC and can be a day off.
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    lines.push(`${t.date}: ${date}`);
    await copyWithFeedback(btnCopyAll, lines.join("\n"));
  });
}
