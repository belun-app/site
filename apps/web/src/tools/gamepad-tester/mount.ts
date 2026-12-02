import {
  DEFAULT_DEAD_ZONE,
  type GamepadInfo,
  type PadStyle,
  STANDARD_BUTTONS,
  STANDARD_STICKS,
  type StickReading,
  TRIGGER_THRESHOLD,
  buttonLabel,
  describeGamepad,
  readStick,
  summarizeDrift,
  summarizeProgress,
} from "@belun/tool-engines/system/gamepad-tester";

const DEFAULT_LABELS = {
  waiting: "No controller detected. Connect a gamepad and press any button on it.",
  connected: "Connected: ",
  disconnected: "Controller disconnected. Press a button to wake it up again.",
  unsupported: "This browser does not support the Gamepad API.",
  complete: "Every button and axis has responded. The controller is fine.",
  reset: "Test reset. Press any button to start again.",
  none: "—",
  yes: "Yes",
  no: "No",
  remainingNone: "None — everything responded.",
  nonStandard: "non-standard",
  driftIdle: "Let go of both sticks, then start the check.",
  driftRunning: "Sampling — do not touch the sticks…",
  driftDone: "Check finished.",
  verdictClean: "No drift",
  verdictMinor: "Slight offset",
  verdictDrifting: "Drifting",
  verdictPending: "Not checked",
  vibrateUnsupported: "This controller does not expose vibration in the browser.",
  vibrateRunning: "Vibrating…",
  vibrateDone: "Vibration sent. Felt nothing? The motors or the connection are at fault.",
  stickNames: ["Left stick", "Right stick"],
  // Arrows rather than compass letters: the bearing is clearer on a stick than "NE".
  directions: ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"],
  driftMax: "Max offset",
  driftAverage: "Average",
  driftDeadZone: "Dead zone needed",
};

type Labels = typeof DEFAULT_LABELS;

const CELL_BASE =
  "flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-2 text-[11px] font-medium select-none transition-colors";
const CELL_IDLE =
  "border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300";
const CELL_TESTED = "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
const CELL_HELD =
  "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";

const BADGE_CLEAN =
  "rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300";
const BADGE_MINOR =
  "rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300";
const BADGE_BAD =
  "rounded-full bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-300";
const BADGE_IDLE =
  "rounded-full bg-zinc-200 dark:bg-zinc-700 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300";

/** How long the drift check samples for, and how many frames that is at 60 Hz. */
const DRIFT_MS = 2000;

interface StickView {
  definition: (typeof STANDARD_STICKS)[number];
  name: string;
  dot: HTMLElement;
  zone: HTMLElement;
  valueX: HTMLElement;
  valueY: HTMLElement;
  magnitude: HTMLElement;
  angle: HTMLElement;
}

interface ButtonView {
  index: number;
  cell: HTMLElement;
  bar: HTMLElement | null;
  value: HTMLElement | null;
  analog: boolean;
}

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels = DEFAULT_LABELS;
  try {
    labels = { ...DEFAULT_LABELS, ...JSON.parse(container.dataset.labels ?? "{}") };
  } catch {
    labels = DEFAULT_LABELS;
  }

  const locale = container.dataset.locale ?? "en";
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const statusEl = get("data-status");
  const emptyEl = get("data-empty");
  const liveEl = get("data-live");
  const padSelect = get<HTMLSelectElement>("data-pad-select");
  const padSelectWrap = get("data-pad-select-wrap");
  const styleSelect = get<HTMLSelectElement>("data-style-select");

  const nameEl = get("data-name");
  const indexEl = get("data-index");
  const mappingEl = get("data-mapping");
  const vendorEl = get("data-vendor");
  const buttonCountEl = get("data-buttons-count");
  const axisCountEl = get("data-axes-count");
  const vibrationEl = get("data-vibration");

  const buttonsEl = get("data-buttons");
  const sticksEl = get("data-sticks");
  const axesEl = get("data-axes");

  const deadZoneInput = get<HTMLInputElement>("data-deadzone");
  const deadZoneValue = get("data-deadzone-value");

  const driftBtn = get<HTMLButtonElement>("data-btn-drift");
  const driftStatus = get("data-drift-status");
  const driftResults = get("data-drift-results");

  const vibrateBtn = get<HTMLButtonElement>("data-btn-vibrate");
  const vibrateStatus = get("data-vibrate-status");

  const testedEl = get("data-tested");
  const totalEl = get("data-total");
  const percentEl = get("data-percent");
  const barEl = get("data-bar");
  const remainingEl = get("data-remaining");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");

  if (!buttonsEl || !sticksEl) return;

  const supported = typeof navigator !== "undefined" && typeof navigator.getGamepads === "function";
  if (!supported) {
    if (statusEl) statusEl.textContent = labels.unsupported;
    if (emptyEl) emptyEl.textContent = labels.unsupported;
    return;
  }

  /** Index of the pad the user picked, or null to follow whichever pad is connected. */
  let selectedIndex: number | null = null;
  /** Identity of the rendered layout, so the grid is only rebuilt when the pad changes. */
  let renderedKey = "";
  let styleOverride: PadStyle | "auto" = "auto";
  let deadZone = DEFAULT_DEAD_ZONE;
  let everConnected = false;

  const pressed = new Set<number>();
  const movedAxes = new Set<number>();
  const held = new Set<number>();

  let buttonViews: ButtonView[] = [];
  let stickViews: StickView[] = [];
  let axisBars: { index: number; bar: HTMLElement; value: HTMLElement }[] = [];

  let driftUntil = 0;
  let driftSamples: { x: number; y: number }[][] = [];

  const livePads = (): (Gamepad | null)[] => {
    try {
      return [...navigator.getGamepads()];
    } catch {
      return [];
    }
  };

  function activePad(): Gamepad | null {
    const pads = livePads().filter((p): p is Gamepad => Boolean(p?.connected));
    if (pads.length === 0) return null;
    if (selectedIndex !== null) {
      const match = pads.find((p) => p.index === selectedIndex);
      if (match) return match;
    }
    return pads[0];
  }

  function resolveStyle(info: GamepadInfo): PadStyle {
    return styleOverride === "auto" ? info.style : styleOverride;
  }

  function cellClass(index: number): string {
    const state = held.has(index) ? CELL_HELD : pressed.has(index) ? CELL_TESTED : CELL_IDLE;
    return `${CELL_BASE} ${state}`;
  }

  /** Build the button grid, the stick pads and the raw axis bars for this controller. */
  function buildLayout(pad: Gamepad, info: GamepadInfo, style: PadStyle): void {
    buttonsEl.textContent = "";
    sticksEl.textContent = "";
    if (axesEl) axesEl.textContent = "";
    buttonViews = [];
    stickViews = [];
    axisBars = [];

    for (let i = 0; i < pad.buttons.length; i++) {
      const definition = STANDARD_BUTTONS[i];
      const analog = Boolean(definition?.analog) && info.standardMapping;

      const cell = document.createElement("div");
      cell.className = cellClass(i);
      cell.title = definition ? `${definition.standard} — index ${i}` : `index ${i}`;

      const label = document.createElement("span");
      label.textContent = definition ? buttonLabel(definition, style) : `B${i}`;
      cell.appendChild(label);

      let bar: HTMLElement | null = null;
      let value: HTMLElement | null = null;

      if (analog) {
        value = document.createElement("span");
        value.className = "text-[10px] tabular-nums opacity-70";
        value.textContent = decimal.format(0);
        cell.appendChild(value);

        const track = document.createElement("div");
        track.className = "h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700";
        bar = document.createElement("div");
        bar.className = "h-full w-0 rounded-full bg-emerald-500";
        track.appendChild(bar);
        cell.appendChild(track);
      } else {
        const hint = document.createElement("span");
        hint.className = "text-[10px] tabular-nums opacity-50";
        hint.textContent = String(i);
        cell.appendChild(hint);
      }

      buttonsEl.appendChild(cell);
      buttonViews.push({ index: i, cell, bar, value, analog });
    }

    const stickDefs = STANDARD_STICKS.filter(
      (s) => pad.axes.length > s.axisX && pad.axes.length > s.axisY,
    );

    for (const [position, definition] of stickDefs.entries()) {
      const name = labels.stickNames[position] ?? definition.standard;

      const wrap = document.createElement("div");
      wrap.className =
        "flex items-center gap-4 rounded-xl border border-zinc-200 dark:border-zinc-700 p-3";

      const pane = document.createElement("div");
      pane.className =
        "relative h-28 w-28 shrink-0 rounded-full border border-zinc-300 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-900";

      const crossX = document.createElement("div");
      crossX.className = "absolute left-0 right-0 top-1/2 h-px bg-zinc-200 dark:bg-zinc-700";
      const crossY = document.createElement("div");
      crossY.className = "absolute bottom-0 top-0 left-1/2 w-px bg-zinc-200 dark:bg-zinc-700";

      const zone = document.createElement("div");
      zone.className =
        "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-zinc-400 dark:border-zinc-500";

      const dot = document.createElement("div");
      dot.className =
        "absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-900 dark:bg-zinc-100 transition-none";
      dot.style.left = "50%";
      dot.style.top = "50%";

      pane.append(crossX, crossY, zone, dot);

      const readout = document.createElement("div");
      readout.className = "min-w-0 flex-1 space-y-1 text-sm";

      const title = document.createElement("div");
      title.className = "font-medium";
      title.textContent = name;

      const makeRow = (key: string) => {
        const row = document.createElement("div");
        row.className = "flex justify-between gap-2 text-zinc-600 dark:text-zinc-300";
        const k = document.createElement("span");
        k.className = "text-xs uppercase tracking-wide opacity-70";
        k.textContent = key;
        const v = document.createElement("span");
        v.className = "tabular-nums";
        v.textContent = decimal.format(0);
        row.append(k, v);
        readout.appendChild(row);
        return v;
      };

      readout.appendChild(title);
      const valueX = makeRow("X");
      const valueY = makeRow("Y");
      const magnitude = makeRow("R");
      const angle = makeRow("°");
      angle.textContent = labels.none;

      wrap.append(pane, readout);
      sticksEl.appendChild(wrap);

      stickViews.push({ definition, name, dot, zone, valueX, valueY, magnitude, angle });
    }

    if (axesEl) {
      for (let i = 0; i < pad.axes.length; i++) {
        const row = document.createElement("div");
        row.className = "space-y-1";

        const head = document.createElement("div");
        head.className = "flex justify-between text-xs text-zinc-500 dark:text-zinc-400";
        const name = document.createElement("span");
        name.textContent = `Axis ${i}`;
        const value = document.createElement("span");
        value.className = "tabular-nums";
        value.textContent = decimal.format(0);
        head.append(name, value);

        const track = document.createElement("div");
        track.className =
          "relative h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800";
        const bar = document.createElement("div");
        bar.className = "absolute top-0 h-full bg-zinc-900 dark:bg-zinc-100";
        bar.style.left = "50%";
        bar.style.width = "0%";
        track.appendChild(bar);

        row.append(head, track);
        axesEl.appendChild(row);
        axisBars.push({ index: i, bar, value });
      }
    }

    applyDeadZoneRing();
  }

  /** The dashed circle on each stick pad is the dead zone, drawn to scale. */
  function applyDeadZoneRing(): void {
    const size = `${Math.round(deadZone * 100)}%`;
    for (const stick of stickViews) {
      stick.zone.style.width = size;
      stick.zone.style.height = size;
    }
  }

  function renderInfo(info: GamepadInfo): void {
    if (nameEl) nameEl.textContent = info.name || labels.none;
    if (indexEl) indexEl.textContent = String(info.index);
    if (mappingEl) mappingEl.textContent = info.standardMapping ? "standard" : labels.nonStandard;
    if (vendorEl) {
      vendorEl.textContent =
        info.vendorId && info.productId ? `${info.vendorId}:${info.productId}` : labels.none;
    }
    if (buttonCountEl) buttonCountEl.textContent = String(info.buttons);
    if (axisCountEl) axisCountEl.textContent = String(info.axes);
    if (vibrationEl) vibrationEl.textContent = info.hasVibration ? labels.yes : labels.no;
    if (vibrateBtn) vibrateBtn.disabled = !info.hasVibration;
  }

  function renderPadSelect(pads: Gamepad[], active: Gamepad): void {
    if (!padSelect) return;
    const signature = pads.map((p) => `${p.index}:${p.id}`).join("|");
    if (padSelect.dataset.signature !== signature) {
      padSelect.dataset.signature = signature;
      padSelect.textContent = "";
      for (const pad of pads) {
        const option = document.createElement("option");
        option.value = String(pad.index);
        option.textContent = `${pad.index}: ${describeGamepad(pad).name}`;
        padSelect.appendChild(option);
      }
    }
    padSelect.value = String(active.index);
    if (padSelectWrap) padSelectWrap.hidden = pads.length < 2;
  }

  function renderStick(view: StickView, pad: Gamepad): StickReading {
    const reading = readStick(
      pad.axes[view.definition.axisX] ?? 0,
      pad.axes[view.definition.axisY] ?? 0,
      deadZone,
    );

    view.dot.style.left = `${((reading.rawX + 1) / 2) * 100}%`;
    view.dot.style.top = `${((reading.rawY + 1) / 2) * 100}%`;
    view.valueX.textContent = decimal.format(reading.rawX);
    view.valueY.textContent = decimal.format(reading.rawY);
    view.magnitude.textContent = decimal.format(reading.magnitude);

    if (reading.active && reading.angleDegrees !== null) {
      const compass =
        labels.directions[Math.round(reading.angleDegrees / 45) % 8] ?? reading.direction;
      view.angle.textContent = `${reading.angleDegrees}° ${compass}`;
    } else {
      view.angle.textContent = labels.none;
    }

    return reading;
  }

  function renderProgress(info: GamepadInfo, style: PadStyle): boolean {
    const progress = summarizeProgress(pressed, movedAxes, info.buttons, info.axes, style);
    const tested = progress.buttonsTested + progress.axesTested;
    const total = progress.buttonsTotal + progress.axesTotal;

    if (testedEl) testedEl.textContent = String(tested);
    if (totalEl) totalEl.textContent = String(total);
    if (percentEl) percentEl.textContent = `${progress.percent}%`;
    if (barEl) barEl.style.width = `${progress.percent}%`;
    if (remainingEl) {
      remainingEl.textContent = progress.complete
        ? labels.remainingNone
        : progress.remaining.join(", ");
    }
    return progress.complete;
  }

  function renderDrift(): void {
    if (!driftResults) return;
    driftResults.textContent = "";

    for (const [position, samples] of driftSamples.entries()) {
      const report = summarizeDrift(samples);
      const stick = stickViews[position];

      const row = document.createElement("div");
      row.className =
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 p-3 text-sm";

      const name = document.createElement("span");
      name.className = "font-medium";
      name.textContent = stick ? stick.name : `#${position}`;

      const numbers = document.createElement("span");
      numbers.className = "text-zinc-600 dark:text-zinc-300 tabular-nums";
      numbers.textContent = `${labels.driftMax} ${decimal.format(report.maxMagnitude)} · ${labels.driftAverage} ${decimal.format(report.averageMagnitude)} · ${labels.driftDeadZone} ${report.requiredDeadZonePercent}%`;

      const badge = document.createElement("span");
      if (report.verdict === "clean") {
        badge.className = BADGE_CLEAN;
        badge.textContent = labels.verdictClean;
      } else if (report.verdict === "minor") {
        badge.className = BADGE_MINOR;
        badge.textContent = labels.verdictMinor;
      } else if (report.verdict === "drifting") {
        badge.className = BADGE_BAD;
        badge.textContent = labels.verdictDrifting;
      } else {
        badge.className = BADGE_IDLE;
        badge.textContent = labels.verdictPending;
      }

      row.append(name, numbers, badge);
      driftResults.appendChild(row);
    }
  }

  function showDisconnected(): void {
    renderedKey = "";
    buttonsEl.textContent = "";
    sticksEl.textContent = "";
    if (axesEl) axesEl.textContent = "";
    buttonViews = [];
    stickViews = [];
    axisBars = [];
    held.clear();
    if (liveEl) liveEl.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    if (statusEl) statusEl.textContent = everConnected ? labels.disconnected : labels.waiting;
  }

  function frame(): void {
    const pad = activePad();

    if (!pad) {
      // renderedKey is cleared by showDisconnected, so this only redraws on the edge.
      if (renderedKey) showDisconnected();
      requestAnimationFrame(frame);
      return;
    }

    everConnected = true;
    const info = describeGamepad(pad);
    const style = resolveStyle(info);
    const key = `${pad.index}|${pad.id}|${pad.buttons.length}|${pad.axes.length}|${style}`;

    if (key !== renderedKey) {
      renderedKey = key;
      buildLayout(pad, info, style);
      renderInfo(info);
      if (liveEl) liveEl.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
    }

    renderPadSelect(
      livePads().filter((p): p is Gamepad => Boolean(p?.connected)),
      pad,
    );

    for (const view of buttonViews) {
      const button = pad.buttons[view.index];
      const value = typeof button?.value === "number" ? button.value : 0;
      const down = view.analog
        ? Boolean(button?.pressed) || value > TRIGGER_THRESHOLD
        : Boolean(button?.pressed);

      if (down) {
        pressed.add(view.index);
        if (!held.has(view.index)) {
          held.add(view.index);
          view.cell.className = cellClass(view.index);
        }
      } else if (held.has(view.index)) {
        held.delete(view.index);
        view.cell.className = cellClass(view.index);
      }

      if (view.bar) view.bar.style.width = `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;
      if (view.value) view.value.textContent = decimal.format(value);
    }

    const sampling = driftUntil > 0 && performance.now() < driftUntil;

    for (const [position, view] of stickViews.entries()) {
      const reading = renderStick(view, pad);
      if (sampling) {
        driftSamples[position]?.push({ x: reading.rawX, y: reading.rawY });
      }
    }

    for (const axis of axisBars) {
      const raw = pad.axes[axis.index] ?? 0;
      axis.value.textContent = decimal.format(raw);
      // The bar grows out of the centre line, left for negative, right for positive.
      const width = Math.min(1, Math.abs(raw)) * 50;
      axis.bar.style.width = `${width}%`;
      axis.bar.style.left = raw < 0 ? `${50 - width}%` : "50%";
      if (Math.abs(raw) >= 0.5) movedAxes.add(axis.index);
    }

    if (driftUntil > 0 && !sampling) {
      driftUntil = 0;
      if (driftBtn) driftBtn.disabled = false;
      if (driftStatus) driftStatus.textContent = labels.driftDone;
      renderDrift();
    }

    const complete = renderProgress(info, style);
    if (statusEl) {
      statusEl.textContent = complete ? labels.complete : labels.connected + info.name;
    }

    requestAnimationFrame(frame);
  }

  deadZoneInput?.addEventListener("input", () => {
    const percent = Number(deadZoneInput.value);
    deadZone = Number.isFinite(percent) ? percent / 100 : DEFAULT_DEAD_ZONE;
    if (deadZoneValue) deadZoneValue.textContent = `${Math.round(deadZone * 100)}%`;
    applyDeadZoneRing();
  });

  padSelect?.addEventListener("change", () => {
    const next = Number(padSelect.value);
    selectedIndex = Number.isFinite(next) ? next : null;
    pressed.clear();
    movedAxes.clear();
    held.clear();
    renderedKey = "";
  });

  styleSelect?.addEventListener("change", () => {
    const value = styleSelect.value;
    styleOverride =
      value === "xbox" || value === "playstation" || value === "nintendo" || value === "generic"
        ? value
        : "auto";
    renderedKey = "";
  });

  driftBtn?.addEventListener("click", () => {
    driftSamples = stickViews.map(() => []);
    driftUntil = performance.now() + DRIFT_MS;
    driftBtn.disabled = true;
    if (driftStatus) driftStatus.textContent = labels.driftRunning;
    if (driftResults) driftResults.textContent = "";
    driftBtn.blur();
  });

  vibrateBtn?.addEventListener("click", () => {
    const pad = activePad();
    // The actuator lives on the live Gamepad snapshot, so it has to be fetched per click.
    const actuator = (pad as (Gamepad & { vibrationActuator?: GamepadHapticActuator }) | null)
      ?.vibrationActuator;

    if (!actuator || typeof actuator.playEffect !== "function") {
      if (vibrateStatus) vibrateStatus.textContent = labels.vibrateUnsupported;
      return;
    }

    if (vibrateStatus) vibrateStatus.textContent = labels.vibrateRunning;
    actuator
      .playEffect("dual-rumble", {
        startDelay: 0,
        duration: 700,
        weakMagnitude: 0.8,
        strongMagnitude: 1,
      })
      .then(() => {
        if (vibrateStatus) vibrateStatus.textContent = labels.vibrateDone;
      })
      .catch(() => {
        if (vibrateStatus) vibrateStatus.textContent = labels.vibrateUnsupported;
      });
    vibrateBtn.blur();
  });

  resetBtn?.addEventListener("click", () => {
    pressed.clear();
    movedAxes.clear();
    held.clear();
    driftUntil = 0;
    driftSamples = [];
    if (driftBtn) driftBtn.disabled = false;
    if (driftStatus) driftStatus.textContent = labels.driftIdle;
    if (driftResults) driftResults.textContent = "";
    if (vibrateStatus) vibrateStatus.textContent = "";
    for (const view of buttonViews) view.cell.className = cellClass(view.index);
    if (statusEl) statusEl.textContent = labels.reset;
    resetBtn.blur();
  });

  // Chrome hides connected pads until the page sees one real input, so the connect
  // event is the earliest moment a layout can be built on some setups.
  window.addEventListener("gamepadconnected", () => {
    renderedKey = "";
  });
  window.addEventListener("gamepaddisconnected", () => {
    renderedKey = "";
  });

  if (deadZoneInput) {
    deadZoneInput.value = String(Math.round(deadZone * 100));
    if (deadZoneValue) deadZoneValue.textContent = `${Math.round(deadZone * 100)}%`;
  }
  if (driftStatus) driftStatus.textContent = labels.driftIdle;
  showDisconnected();
  requestAnimationFrame(frame);
}
