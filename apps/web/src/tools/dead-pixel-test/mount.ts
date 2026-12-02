import {
  type PixelClass,
  TEST_COLORS,
  type TestColor,
  contrastTextColor,
  cycleIndex,
  describeScreen,
  diagnoseDefect,
  flashColor,
  isoAllowance,
} from "@belun/tool-engines/system/dead-pixel-test";
import { formatInt } from "../../lib/num";

const DEFAULT_LABELS = {
  colors: {
    red: "Red",
    green: "Green",
    blue: "Blue",
    black: "Black",
    white: "White",
    yellow: "Yellow",
    cyan: "Cyan",
    magenta: "Magenta",
    gray: "Grey",
  } as Record<string, string>,
  hint: "Click or press the right arrow for the next colour. Esc closes the test.",
  flashTitle: "Stuck-pixel flash",
  flashHint: "Flashing the primaries. Leave it running for 10 minutes, then press Esc.",
  counter: "{current} of {total}",
  verdictTitles: {
    none: "Nothing found",
    dead: "Dead pixel (dark dot)",
    hot: "Hot pixel (bright dot)",
    stuck: "Stuck subpixel",
    dirt: "Dust or a coating mark, not a pixel fault",
    inconclusive: "Not enough to go on",
  } as Record<string, string>,
  verdictTexts: {
    none: "The dot never shows against black or white, so the pixel is switching normally.",
    dead: "The pixel stays dark on every colour. The transistor driving it is open-circuit, so flashing will not help — check it against your panel's fault class below.",
    hot: "The pixel is permanently lit. Try the flash mode above for 10 minutes before anything else; bright dots occasionally come back.",
    stuck:
      "One of the three subpixels is frozen at a fixed value, so the pixel shows a tint instead of the colour it is told to show. Flashing is worth a try.",
    dirt: "A mark that stays identical on black, white and every colour is almost never a pixel. Wipe the screen with a dry microfibre cloth and run the test again.",
    inconclusive:
      "Step through black and white in full screen first, then tick what you actually saw.",
  } as Record<string, string>,
};

type Labels = typeof DEFAULT_LABELS;

/** Flash mode drives the cell as fast as the panel will follow without strobing hard. */
const FLASH_INTERVAL_MS = 180;

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    const parsed = JSON.parse(container.dataset.labels ?? "{}");
    labels = {
      ...DEFAULT_LABELS,
      ...parsed,
      colors: { ...DEFAULT_LABELS.colors, ...(parsed.colors ?? {}) },
      verdictTitles: { ...DEFAULT_LABELS.verdictTitles, ...(parsed.verdictTitles ?? {}) },
      verdictTexts: { ...DEFAULT_LABELS.verdictTexts, ...(parsed.verdictTexts ?? {}) },
    };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const colorName = (color: TestColor) => labels.colors[color.id] ?? color.id;

  // ---------------------------------------------------------------- screen info

  const screenFields: Record<string, (r: ReturnType<typeof describeScreen>) => string> = {
    "data-css-resolution": (r) => r.cssResolution || "—",
    "data-physical-resolution": (r) => r.physicalResolution || "—",
    "data-pixel-ratio": (r) => (r.pixelRatio ? `${r.pixelRatio}×` : "—"),
    "data-total-pixels": (r) => (r.totalPixels ? formatInt(r.totalPixels) : "—"),
    "data-total-subpixels": (r) => (r.totalSubpixels ? formatInt(r.totalSubpixels) : "—"),
    "data-megapixels": (r) => (r.megapixels ? `${r.megapixels} MP` : "—"),
  };

  function readScreen() {
    return describeScreen({
      cssWidth: window.screen?.width || window.innerWidth,
      cssHeight: window.screen?.height || window.innerHeight,
      pixelRatio: window.devicePixelRatio || 1,
    });
  }

  function renderScreen(): void {
    const report = readScreen();
    for (const [attr, read] of Object.entries(screenFields)) {
      for (const el of container.querySelectorAll<HTMLElement>(`[${attr}]`)) {
        el.textContent = read(report);
      }
    }
    renderAllowance(report.totalPixels);
  }

  // ------------------------------------------------------------ ISO allowances

  const classSelect = get<HTMLSelectElement>("data-pixel-class");
  const isoFields = {
    bright: get("data-iso-bright"),
    dark: get("data-iso-dark"),
    sub: get("data-iso-sub"),
    total: get("data-iso-total"),
  };

  function renderAllowance(totalPixels: number): void {
    const raw = Number.parseInt(classSelect?.value ?? "2", 10);
    const pixelClass = (Number.isNaN(raw) ? 2 : Math.min(4, Math.max(0, raw))) as PixelClass;
    const allowance = isoAllowance(totalPixels, pixelClass);

    if (isoFields.bright) isoFields.bright.textContent = String(allowance.brightDots);
    if (isoFields.dark) isoFields.dark.textContent = String(allowance.darkDots);
    if (isoFields.sub) isoFields.sub.textContent = String(allowance.subpixelFaults);
    if (isoFields.total) isoFields.total.textContent = String(allowance.total);
  }

  classSelect?.addEventListener("change", () => renderAllowance(readScreen().totalPixels));

  // ---------------------------------------------------------------- diagnosis

  const obsBlack = get<HTMLInputElement>("data-obs-black");
  const obsWhite = get<HTMLInputElement>("data-obs-white");
  const obsEvery = get<HTMLInputElement>("data-obs-every");
  const verdictTitle = get("data-verdict-title");
  const verdictText = get("data-verdict-text");

  function renderVerdict(): void {
    const verdict = diagnoseDefect({
      visibleOnBlack: obsBlack?.checked ?? false,
      visibleOnWhite: obsWhite?.checked ?? false,
      visibleOnEveryColor: obsEvery?.checked ?? false,
    });
    if (verdictTitle) verdictTitle.textContent = labels.verdictTitles[verdict.kind] ?? "";
    if (verdictText) verdictText.textContent = labels.verdictTexts[verdict.kind] ?? "";
  }

  for (const input of [obsBlack, obsWhite, obsEvery]) {
    input?.addEventListener("change", renderVerdict);
  }

  // ------------------------------------------------------------------- overlay

  const overlay = document.createElement("div");
  overlay.className = "fixed inset-0 z-[60] hidden cursor-pointer select-none";
  overlay.tabIndex = -1;

  const bar = document.createElement("div");
  bar.className =
    "pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-xl px-4 py-2 text-center text-sm font-medium transition-opacity duration-500";

  const barName = document.createElement("div");
  barName.className = "text-base font-semibold";
  const barHint = document.createElement("div");
  barHint.className = "mt-1 text-xs opacity-80";
  bar.append(barName, barHint);
  overlay.append(bar);
  // Mounted on the body, not inside the tool card: a transformed or filtered
  // ancestor would turn `position: fixed` into a containing-block-relative box
  // and the overlay would stop covering the viewport if fullscreen is refused.
  document.body.append(overlay);

  let index = 0;
  let open = false;
  let flashing = false;
  let flashFrame = 0;
  let flashTimer: number | undefined;
  let hideTimer: number | undefined;

  function paint(color: TestColor, hint: string, name: string): void {
    overlay.style.backgroundColor = color.hex;
    const ink = contrastTextColor(color.hex);
    bar.style.color = ink;
    bar.style.backgroundColor = ink === "#000000" ? "rgba(255,255,255,0.72)" : "rgba(0,0,0,0.6)";
    barName.textContent = name;
    barHint.textContent = hint;
  }

  function showBar(): void {
    bar.style.opacity = "1";
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      bar.style.opacity = "0";
    }, 2600);
  }

  function renderColor(): void {
    const color = TEST_COLORS[index];
    const counter = labels.counter
      .replace("{current}", String(index + 1))
      .replace("{total}", String(TEST_COLORS.length));
    paint(color, labels.hint, `${colorName(color)} · ${counter}`);
    showBar();
  }

  function stopFlashing(): void {
    flashing = false;
    window.clearInterval(flashTimer);
    flashTimer = undefined;
  }

  function startFlashing(): void {
    flashing = true;
    flashFrame = 0;
    const step = () => {
      const color = flashColor(flashFrame++);
      overlay.style.backgroundColor = color.hex;
    };
    step();
    // The bar would strobe along with the background, so it is drawn once in a
    // fixed dark style and the background is swapped underneath it.
    bar.style.color = "#ffffff";
    bar.style.backgroundColor = "rgba(0,0,0,0.75)";
    barName.textContent = labels.flashTitle;
    barHint.textContent = labels.flashHint;
    bar.style.opacity = "1";
    window.clearTimeout(hideTimer);
    flashTimer = window.setInterval(step, FLASH_INTERVAL_MS);
  }

  function openOverlay(mode: "cycle" | "flash", startIndex = 0): void {
    index = startIndex;
    open = true;
    overlay.classList.remove("hidden");
    document.documentElement.style.overflow = "hidden";

    if (mode === "flash") startFlashing();
    else renderColor();

    overlay.focus();
    const request = overlay.requestFullscreen?.({ navigationUI: "hide" });
    if (request) request.catch(() => undefined);
  }

  function closeOverlay(): void {
    if (!open) return;
    open = false;
    stopFlashing();
    window.clearTimeout(hideTimer);
    overlay.classList.add("hidden");
    document.documentElement.style.overflow = "";
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }

  function step(delta: number): void {
    if (flashing) {
      stopFlashing();
    }
    index = cycleIndex(index, delta);
    renderColor();
  }

  overlay.addEventListener("click", (event) => {
    // Left third goes back, the rest advances — the habit people bring from
    // photo viewers, and it keeps one-handed phone use workable.
    const x = event.clientX - overlay.getBoundingClientRect().left;
    step(x < overlay.clientWidth / 3 ? -1 : 1);
  });

  overlay.addEventListener("mousemove", () => {
    if (!flashing) showBar();
  });

  document.addEventListener("keydown", (event) => {
    if (!open) return;
    switch (event.key) {
      case "Escape":
        closeOverlay();
        break;
      case "ArrowRight":
      case "ArrowDown":
      case "PageDown":
      case " ":
      case "Enter":
        event.preventDefault();
        step(1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
      case "PageUp":
        event.preventDefault();
        step(-1);
        break;
      default:
        break;
    }
  });

  document.addEventListener("fullscreenchange", () => {
    // Esc leaves fullscreen natively; the overlay has to follow it out.
    if (!document.fullscreenElement && open) closeOverlay();
  });

  // ------------------------------------------------------------------ controls

  get<HTMLButtonElement>("data-btn-start")?.addEventListener("click", () => openOverlay("cycle"));
  get<HTMLButtonElement>("data-btn-flash")?.addEventListener("click", () => openOverlay("flash"));

  const swatchHost = get("data-swatches");
  if (swatchHost) {
    TEST_COLORS.forEach((color, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.title = colorName(color);
      button.setAttribute("aria-label", colorName(color));
      button.className =
        "h-14 rounded-xl border border-zinc-300 dark:border-zinc-600 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";
      button.style.backgroundColor = color.hex;
      button.addEventListener("click", () => openOverlay("cycle", i));
      swatchHost.append(button);
    });
  }

  renderScreen();
  renderVerdict();
  window.addEventListener("resize", renderScreen);
}
