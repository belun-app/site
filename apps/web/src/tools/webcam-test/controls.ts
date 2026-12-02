/**
 * The camera's own settings (brightness, exposure, white balance, focus, zoom, torch), as far as
 * the browser hands them out: Chromium on computers and Android, partly Safari. The block stays
 * hidden on a camera with nothing to adjust.
 */
import {
  type CameraControl,
  cameraControls,
  controlConstraint,
  restoreConstraint,
} from "@belun/tool-engines/system/webcam-test";
import { formatNumber } from "../../lib/num";

/** Chromium learns what a camera can do shortly after it starts streaming. */
const RETRY_MS = 1500;

export interface ControlLabels {
  names: Record<CameraControl["id"], string>;
  failed: string;
}

export interface ControlElements {
  wrap: HTMLElement | null;
  list: HTMLElement | null;
  reset: HTMLElement | null;
  note: HTMLElement | null;
}

export interface ControlPanel {
  show(track: MediaStreamTrack): void;
  hide(): void;
  /** Lock the settings while the resolution scan runs */
  lock(on: boolean): void;
}

type Bag = Record<string, unknown>;

export function createControlPanel(
  el: ControlElements,
  labels: ControlLabels,
  /** The camera may have answered with another size or rate */
  onApplied: () => void,
): ControlPanel {
  let track: MediaStreamTrack | null = null;
  let controls: CameraControl[] = [];
  let initial: Bag = {};
  /** One request at a time; while one runs only the latest wish is kept. */
  let busy = false;
  let queued: Bag | null = null;

  const note = (text: string): void => {
    if (el.note) el.note.textContent = text;
  };

  async function apply(set: Bag): Promise<void> {
    const target = track;
    if (!target) return;
    if (busy) {
      queued = { ...queued, ...set };
      return;
    }
    busy = true;
    try {
      await target.applyConstraints({ advanced: [set as MediaTrackConstraintSet] });
      if (target === track) note("");
    } catch {
      if (target === track) note(labels.failed);
    }
    busy = false;
    if (target !== track) {
      queued = null;
      return;
    }
    if (queued) {
      const next = queued;
      queued = null;
      await apply(next);
      return;
    }
    refresh();
    onApplied();
  }

  /** Show what the camera settled on; the control in the user's hand is left alone. */
  function refresh(): void {
    if (!track || !el.list) return;
    const settings = track.getSettings() as Bag;
    for (const control of controls) {
      const input = el.list.querySelector<HTMLInputElement>(`[data-control="${control.id}"]`);
      const value = settings[control.id];
      if (!input || value === undefined) continue;
      if (control.kind === "range") {
        if (input !== document.activeElement) input.value = String(value);
        showValue(control, Number(value));
      } else input.checked = control.kind === "auto" ? value !== "manual" : value === true;
    }
  }

  function showValue(control: CameraControl, value: number): void {
    const out = el.list?.querySelector<HTMLElement>(`[data-control-value="${control.id}"]`);
    if (out) out.textContent = formatNumber(value, { maxDecimals: 2 });
  }

  function row(control: CameraControl): HTMLElement {
    const label = document.createElement("label");
    label.className =
      control.kind === "range"
        ? "block min-w-0 text-sm"
        : "flex min-h-11 items-center gap-2 text-sm";
    const name = document.createElement("span");
    name.textContent = labels.names[control.id];
    const input = document.createElement("input");
    input.dataset.control = control.id;
    if (control.kind === "range") {
      const head = document.createElement("span");
      head.className = "flex justify-between gap-2";
      const value = document.createElement("span");
      value.dataset.controlValue = control.id;
      value.className = "tabular-nums text-zinc-600 dark:text-zinc-400";
      value.textContent = formatNumber(control.value, { maxDecimals: 2 });
      head.append(name, value);
      input.type = "range";
      input.min = String(control.min);
      input.max = String(control.max);
      input.step = String(control.step);
      input.value = String(control.value);
      input.className = "block w-full min-h-11";
      input.addEventListener("input", () => {
        showValue(control, Number(input.value));
        void apply(controlConstraint(control, Number(input.value)));
      });
      label.append(head, input);
    } else {
      input.type = "checkbox";
      input.checked = control.on;
      input.className = "h-4 w-4";
      input.addEventListener("change", () => void apply(controlConstraint(control, input.checked)));
      label.append(input, name);
    }
    return label;
  }

  el.reset?.addEventListener("click", () => {
    const set = restoreConstraint(controls, initial);
    if (Object.keys(set).length) void apply(set);
  });

  function build(next: MediaStreamTrack): void {
    initial = { ...(next.getSettings() as Bag) };
    controls = cameraControls((next.getCapabilities?.() ?? {}) as Bag, initial);
    el.list?.replaceChildren(...controls.map(row));
    if (el.wrap) el.wrap.hidden = controls.length === 0;
  }

  return {
    show(next) {
      track = next;
      queued = null;
      note("");
      build(next);
      if (controls.length === 0)
        window.setTimeout(() => {
          if (track === next && controls.length === 0) build(next);
        }, RETRY_MS);
    },
    hide() {
      track = null;
      queued = null;
      controls = [];
      el.list?.replaceChildren();
      if (el.wrap) el.wrap.hidden = true;
    },
    lock(on) {
      for (const input of el.list?.querySelectorAll("input") ?? []) input.disabled = on;
    },
  };
}
