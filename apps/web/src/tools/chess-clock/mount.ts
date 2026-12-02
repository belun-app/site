import {
  type BonusMode,
  type ClockState,
  DEFAULT_TC,
  PRESETS,
  type Period,
  type Side,
  type TimeControl,
  type ValidationIssue,
  adjust,
  canUndo,
  cloneControl,
  createClock,
  formatClock,
  formatTimeControl,
  lowTimeThreshold,
  msUntilFlag,
  parseTimeControl,
  pause,
  press,
  pressActive,
  readClock,
  reset,
  restoreClock,
  serializeClock,
  settle,
  swapColours,
  togglePause,
  undo,
  validateControl,
} from "@belun/tool-engines/utility/chess-clock";
import { copyText } from "../../lib/copy";
import { toolPageUrl } from "../../lib/embed-runtime";
import { formatNumber } from "../../lib/num";

/** Setup (last-used control) and clock options. */
const SETUP_KEY = "belun:chess-clock";
/** The game in progress, always stored paused. */
const GAME_KEY = "belun:chess-clock:game";

/** A second press inside this window is a bounce or a slip, never a real move. */
const LOCKOUT_MS = 150;
const SAVE_EVERY_MS = 1000;

const DEFAULT_LABELS = {
  start: "Start clock",
  vs: "vs",
  idleHint: "Playing Black? Tap your side to start White's clock",
  paused: "Paused",
  flag: "Flag fell",
  moves: "Moves {n}",
  toControl: "{n} to time control",
  delay: "Delay {s}",
  pause: "Pause",
  resume: "Resume",
  mute: "Mute",
  unmute: "Unmute",
  fullscreen: "Full screen",
  exitFullscreen: "Exit full screen",
  rotateOn: "Turn the top clock to face the opponent",
  rotateOff: "Show both clocks the same way up",
  wakeHint: "Your browser may dim the screen — keep it awake in settings",
  copied: "Link copied",
  copyFailed: "Copy this link:",
  resumeText: "Unfinished game {tc}: {a} – {b}",
  errInvalid: "Use numbers of zero or more.",
  errZeroBase: "Set a base time above zero (zero only works with a simple delay).",
  errTooLargeTime: "Base time and stage time are at most 10 hours each.",
  errTooLargeBonus: "Bonus is at most 300 seconds.",
  errOrder: "Each stage must start after a later move than the one before (up to move 500).",
  stagesDiffer:
    "This link gives the two players different stages. Editing the form applies the left player's stages to both.",
  white: "White",
  black: "Black",
  resumeHint: "Tap ▶ to resume",
};
type Labels = typeof DEFAULT_LABELS;

interface Settings {
  rotate: boolean;
  /** Show tenths below this many seconds; 0 = never. */
  tenths: number;
  low: "auto" | "off" | number;
  sound: boolean;
  vibrate: boolean;
  /** Optional player names, left / right. */
  names: [string, string];
}

const DEFAULT_SETTINGS: Settings = {
  rotate: true,
  tenths: 10,
  low: "auto",
  sound: true,
  vibrate: true,
  names: ["", ""],
};
const NAME_MAX = 24;
const cleanName = (v: unknown) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "";

const TENTHS_CHOICES = [0, 10, 20, 60];
const LOW_CHOICES = ["auto", "off", "10", "30", "60"];

const LEFT_KEYS = new Set(["KeyQ", "KeyA", "KeyZ", "ShiftLeft"]);
const RIGHT_KEYS = new Set(["KeyP", "KeyL", "KeyM", "ShiftRight"]);

type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
interface WakeLockLike {
  release(): Promise<void>;
  addEventListener(type: "release", fn: () => void): void;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode or quota: the clock still works, it just won't survive a reload */
  }
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));

function readSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (typeof raw !== "object" || raw === null) return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.rotate === "boolean") s.rotate = r.rotate;
  if (typeof r.tenths === "number" && TENTHS_CHOICES.includes(r.tenths)) s.tenths = r.tenths;
  if (r.low === "auto" || r.low === "off") s.low = r.low;
  else if (typeof r.low === "number" && LOW_CHOICES.includes(String(r.low / 1000))) s.low = r.low;
  if (typeof r.sound === "boolean") s.sound = r.sound;
  if (typeof r.vibrate === "boolean") s.vibrate = r.vibrate;
  if (Array.isArray(r.names)) s.names = [cleanName(r.names[0]), cleanName(r.names[1])];
  return s;
}

export function mount(container: HTMLElement): void {
  // ------------------------------------------------------------------ labels
  const labels: Labels = { ...DEFAULT_LABELS };
  for (const key of Object.keys(DEFAULT_LABELS) as (keyof Labels)[]) {
    const attr = `label${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    const value = container.dataset[attr];
    if (value) labels[key] = value;
  }

  // ------------------------------------------------------------------ time source
  // performance.now() is monotonic but stops while some devices sleep (iOS,
  // macOS); Date.now() keeps going. A wall-clock gap that the monotonic clock
  // did not see is added to an offset, so a sleep still counts on the clock.
  let sleepOffset = 0;
  let lastPerf = performance.now();
  let lastWall = Date.now();
  function clockNow(): number {
    const perf = performance.now();
    const wall = Date.now();
    const missed = wall - lastWall - (perf - lastPerf);
    if (missed > 500 && missed < 86_400_000) sleepOffset += missed;
    lastPerf = perf;
    lastWall = wall;
    return perf + sleepOffset;
  }

  const q = <T extends HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel);
  const qa = <T extends HTMLElement>(root: ParentNode, sel: string) =>
    Array.from(root.querySelectorAll<T>(sel));

  // ------------------------------------------------------------------ stored setup
  let settings = DEFAULT_SETTINGS;
  let storedTc: string | null = null;
  try {
    const raw = JSON.parse(readStorage(SETUP_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      settings = readSettings((raw as Record<string, unknown>).settings);
      const tc = (raw as Record<string, unknown>).tc;
      if (typeof tc === "string") storedTc = tc;
    }
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
  const saveSetup = () => writeStorage(SETUP_KEY, JSON.stringify({ tc: selectedTc, settings }));

  // ------------------------------------------------------------------ setup elements
  const presetButtons = qa<HTMLButtonElement>(container, "[data-cc-preset]");
  const startBtn = q<HTMLButtonElement>(container, "[data-cc-start]");
  const startLabel = q(container, "[data-cc-start-tc]");
  const copyBtn = q<HTMLButtonElement>(container, "[data-cc-copy]");
  const copyStatus = q(container, "[data-cc-copy-status]");
  const errorBox = q(container, "[data-cc-error]");
  const oddsBox = q<HTMLInputElement>(container, "[data-cc-odds]");
  const sideBoxes = [0, 1].map((i) => q<HTMLElement>(container, `[data-cc-side="${i}"]`));
  const legendBoth = q(container, "[data-cc-legend-both]");
  const legendLeft = q(container, "[data-cc-legend-left]");
  const stageRows = [1, 2].map((i) => q<HTMLElement>(container, `[data-cc-stage="${i}"]`));
  const addStageBtn = q<HTMLButtonElement>(container, "[data-cc-add-stage]");
  const resumeBox = q(container, "[data-cc-resume]");
  const resumeText = q(container, "[data-cc-resume-text]");
  const resumeGo = q<HTMLButtonElement>(container, "[data-cc-resume-go]");
  const resumeDiscard = q<HTMLButtonElement>(container, "[data-cc-resume-discard]");
  const optRotate = q<HTMLInputElement>(container, "[data-cc-opt-rotate]");
  const optTenths = q<HTMLSelectElement>(container, "[data-cc-opt-tenths]");
  const optLow = q<HTMLSelectElement>(container, "[data-cc-opt-low]");
  const optSound = q<HTMLInputElement>(container, "[data-cc-opt-sound]");
  const optVibrate = q<HTMLInputElement>(container, "[data-cc-opt-vibrate]");
  const vibrateRow = q(container, "[data-cc-vibrate-row]");
  const nameInputs = [0, 1].map((i) => q<HTMLInputElement>(container, `[data-cc-name="${i}"]`));
  const stagesNote = q(container, "[data-cc-stages-note]");

  // ------------------------------------------------------------------ play elements
  const overlay = q<FsElement>(container, "[data-cc-play]");
  if (!overlay) return;
  // On <body>, not inside the card: a transformed ancestor would turn
  // `position: fixed` into a box inside the page, and nothing of the page
  // (header, cookie banner) may sit on top of the clock.
  document.body.append(overlay);

  const sides = [0, 1].map((i) => {
    const root = q<HTMLElement>(overlay, `[data-cc-side-view="${i}"]`) as HTMLElement;
    return {
      root,
      tap: q<HTMLButtonElement>(root, "[data-cc-tap]"),
      time: q<HTMLElement>(root, "[data-cc-time]"),
      hint: q<HTMLElement>(root, "[data-cc-hint]"),
      meta: q<HTMLElement>(root, "[data-cc-meta]"),
      delay: q<HTMLElement>(root, "[data-cc-delay]"),
      who: q<HTMLElement>(root, "[data-cc-who]"),
      resumeHint: q<HTMLElement>(root, "[data-cc-resume-hint]"),
      adjustBox: q<HTMLElement>(root, "[data-cc-adjust]"),
      last: { time: "", hint: "", meta: "", delay: "", who: "", state: "", len: 0 },
    };
  });
  const pauseBtn = q<HTMLButtonElement>(overlay, "[data-cc-pause]");
  const undoBtn = q<HTMLButtonElement>(overlay, "[data-cc-undo]");
  const resetBtn = q<HTMLButtonElement>(overlay, "[data-cc-reset]");
  const rotateBtn = q<HTMLButtonElement>(overlay, "[data-cc-rotate]");
  const soundBtn = q<HTMLButtonElement>(overlay, "[data-cc-sound]");
  const fsBtn = q<HTMLButtonElement>(overlay, "[data-cc-fs]");
  const helpBtn = q<HTMLButtonElement>(overlay, "[data-cc-help]");
  const exitBtn = q<HTMLButtonElement>(overlay, "[data-cc-exit]");
  const toast = q(overlay, "[data-cc-toast]");
  const backdrop = q(overlay, "[data-cc-backdrop]");
  const helpDialog = q(overlay, "[data-cc-help-dialog]");
  const confirmDialog = q(overlay, "[data-cc-confirm]");
  const confirmYes = q<HTMLButtonElement>(overlay, "[data-cc-confirm-yes]");
  const confirmNo = q<HTMLButtonElement>(overlay, "[data-cc-confirm-no]");
  const confirmSwap = q<HTMLButtonElement>(overlay, "[data-cc-confirm-swap]");
  const helpClose = q<HTMLButtonElement>(overlay, "[data-cc-help-close]");
  const fsHint = q(overlay, "[data-cc-fs-hint]");

  // ================================================================== setup
  let selected: TimeControl = parseTimeControl(DEFAULT_TC) as TimeControl;
  let selectedTc = DEFAULT_TC;
  let valid = true;

  /** The page's own (localised) button text, falling back to the engine label. */
  const presetLabel = (tc: string) =>
    presetButtons.find((b) => b.dataset.ccPreset === tc)?.textContent?.trim() ||
    PRESETS.find((p) => p.tc === tc)?.label;
  const displayTc = (tc: string) => presetLabel(tc) ?? tc.replace("~", ` ${labels.vs} `);

  function renderSelection(): void {
    for (const btn of presetButtons) {
      const on = btn.dataset.ccPreset === selectedTc;
      btn.setAttribute("aria-pressed", String(on));
    }
    if (startLabel) startLabel.textContent = displayTc(selectedTc);
    if (startBtn) startBtn.disabled = !valid;
    if (copyBtn) copyBtn.disabled = !valid;
  }

  // ---- form <-> control
  const field = (root: ParentNode | null, sel: string) =>
    root ? q<HTMLInputElement | HTMLSelectElement>(root, sel) : null;

  /** Empty means 0; anything that isn't a plain non-negative number becomes NaN. */
  function numberOf(el: HTMLInputElement | HTMLSelectElement | null): number {
    const raw = (el?.value ?? "").trim().replace(",", ".");
    if (raw === "") return 0;
    if (!/^\d+(\.\d+)?$/.test(raw)) return Number.NaN;
    return Number(raw);
  }

  function modeOf(side: number): BonusMode {
    const box = sideBoxes[side];
    const checked = box ? q<HTMLInputElement>(box, "input[data-cc-mode]:checked") : null;
    const value = checked?.value as BonusMode | undefined;
    return value ?? "fischer";
  }

  function readFirstPeriod(side: number): Period {
    const box = sideBoxes[side] ?? null;
    const h = numberOf(field(box, "[data-cc-h]"));
    const m = numberOf(field(box, "[data-cc-m]"));
    const s = numberOf(field(box, "[data-cc-s]"));
    const mode = modeOf(side);
    const bonus = mode === "none" ? 0 : numberOf(field(box, "[data-cc-bonus]"));
    return {
      afterMoves: 0,
      timeMs: Math.round((h * 3600 + m * 60 + s) * 1000),
      bonusMs: Math.round(bonus * 1000),
      mode: bonus === 0 ? "none" : mode,
    };
  }

  const visibleStages = () => stageRows.filter((row) => row && !row.hidden) as HTMLElement[];

  function readStages(): Period[] {
    return visibleStages().map((row) => {
      const mode = (field(row, "[data-cc-smode]")?.value ?? "fischer") as BonusMode;
      const bonus = mode === "none" ? 0 : numberOf(field(row, "[data-cc-sbonus]"));
      const after = numberOf(field(row, "[data-cc-after]"));
      return {
        afterMoves: after,
        timeMs: Math.round(numberOf(field(row, "[data-cc-add]")) * 60_000),
        bonusMs: Math.round(bonus * 1000),
        mode: bonus === 0 ? "none" : mode,
      };
    });
  }

  function readForm(): TimeControl {
    const stages = readStages();
    const player = (side: number) => ({
      periods: [readFirstPeriod(side), ...stages.map((p) => ({ ...p }))],
    });
    const first = player(0);
    const second = oddsBox?.checked ? player(1) : { periods: first.periods.map((p) => ({ ...p })) };
    return { players: [first, second] };
  }

  function setValue(el: HTMLInputElement | HTMLSelectElement | null, value: string | number) {
    if (el) el.value = String(value);
  }

  function fillPeriodTime(box: HTMLElement | null, timeMs: number) {
    const total = Math.round(timeMs / 1000);
    setValue(field(box, "[data-cc-h]"), Math.floor(total / 3600));
    setValue(field(box, "[data-cc-m]"), Math.floor((total % 3600) / 60));
    setValue(field(box, "[data-cc-s]"), total % 60);
  }

  function setMode(side: number, mode: BonusMode) {
    const box = sideBoxes[side];
    if (!box) return;
    for (const radio of qa<HTMLInputElement>(box, "input[data-cc-mode]")) {
      radio.checked = radio.value === mode;
    }
  }

  function fillForm(control: TimeControl): void {
    const odds = formatTimeControl(control).includes("~");
    if (oddsBox) oddsBox.checked = odds;
    for (const side of [0, 1] as const) {
      const p = control.players[side].periods[0];
      const box = sideBoxes[side] ?? null;
      if (!p || !box) continue;
      fillPeriodTime(box, p.timeMs);
      setValue(field(box, "[data-cc-bonus]"), p.bonusMs / 1000);
      setMode(side, p.mode === "none" ? "none" : p.mode);
    }
    const stages = control.players[0].periods.slice(1);
    stageRows.forEach((row, i) => {
      if (!row) return;
      const st = stages[i];
      row.hidden = !st;
      if (!st) return;
      setValue(field(row, "[data-cc-after]"), st.afterMoves);
      setValue(field(row, "[data-cc-add]"), Number((st.timeMs / 60_000).toFixed(3)));
      setValue(field(row, "[data-cc-sbonus]"), st.bonusMs / 1000);
      setValue(field(row, "[data-cc-smode]"), st.mode);
    });
    syncFormState();
    clearIssues();
  }

  /** Show/hide the second column, disable bonus inputs under "none", etc. */
  function syncFormState(): void {
    const odds = Boolean(oddsBox?.checked);
    if (sideBoxes[1]) sideBoxes[1].hidden = !odds;
    if (legendBoth) legendBoth.hidden = odds;
    if (legendLeft) legendLeft.hidden = !odds;
    for (const side of [0, 1]) {
      const box = sideBoxes[side] ?? null;
      const bonus = field(box, "[data-cc-bonus]");
      if (bonus) bonus.disabled = modeOf(side) === "none";
    }
    for (const row of stageRows) {
      if (!row) continue;
      const mode = field(row, "[data-cc-smode]")?.value ?? "fischer";
      const bonus = field(row, "[data-cc-sbonus]");
      if (bonus) bonus.disabled = mode === "none";
      for (const help of qa<HTMLElement>(row, "[data-cc-smode-help]")) {
        help.hidden = help.dataset.ccSmodeHelp !== mode;
      }
    }
    if (addStageBtn) addStageBtn.hidden = visibleStages().length >= stageRows.length;
  }

  function clearIssues(): void {
    for (const el of qa<HTMLElement>(container, "[aria-invalid='true']")) {
      el.removeAttribute("aria-invalid");
    }
    if (errorBox) {
      errorBox.textContent = "";
      errorBox.hidden = true;
    }
  }

  function issueInputs(issue: ValidationIssue): (HTMLElement | null)[] {
    if (issue.period === 0) {
      const box = sideBoxes[issue.side] ?? null;
      if (issue.field === "time")
        return ["[data-cc-h]", "[data-cc-m]", "[data-cc-s]"].map((s) => field(box, s));
      return [field(box, "[data-cc-bonus]")];
    }
    const row = visibleStages()[issue.period - 1] ?? null;
    const sel =
      issue.field === "time"
        ? "[data-cc-add]"
        : issue.field === "bonus"
          ? "[data-cc-sbonus]"
          : "[data-cc-after]";
    return [field(row, sel)];
  }

  function issueMessage(issue: ValidationIssue): string {
    if (issue.code === "zeroBase") return labels.errZeroBase;
    if (issue.code === "tooLarge")
      return issue.field === "bonus" ? labels.errTooLargeBonus : labels.errTooLargeTime;
    if (issue.code === "order" || issue.code === "tooMany") return labels.errOrder;
    return labels.errInvalid;
  }

  function showIssues(issues: ValidationIssue[]): void {
    clearIssues();
    const messages = new Set<string>();
    for (const issue of issues) {
      messages.add(issueMessage(issue));
      for (const el of issueInputs(issue)) el?.setAttribute("aria-invalid", "true");
    }
    if (errorBox) {
      errorBox.textContent = [...messages].join(" ");
      errorBox.hidden = messages.size === 0;
    }
  }

  function select(control: TimeControl, { fillInputs }: { fillInputs: boolean }): void {
    selected = cloneControl(control);
    selectedTc = formatTimeControl(selected);
    valid = true;
    if (fillInputs) fillForm(selected);
    // The form has one set of stages for both players; a shared link may not.
    if (stagesNote) {
      const stages = (side: Side) => JSON.stringify(selected.players[side].periods.slice(1));
      stagesNote.hidden = stages(0) === stages(1);
    }
    renderSelection();
    saveSetup();
  }

  function onFormInput(): void {
    syncFormState();
    const control = readForm();
    const issues = validateControl(control);
    if (issues.length > 0) {
      valid = false;
      showIssues(issues);
      renderSelection();
      return;
    }
    clearIssues();
    select(control, { fillInputs: false });
  }

  for (const btn of presetButtons) {
    btn.addEventListener("click", () => {
      const control = parseTimeControl(btn.dataset.ccPreset ?? "");
      if (control) select(control, { fillInputs: true });
    });
  }

  for (const el of qa<HTMLElement>(container, "[data-cc-form] input, [data-cc-form] select")) {
    el.addEventListener("input", onFormInput);
    el.addEventListener("change", onFormInput);
  }

  addStageBtn?.addEventListener("click", () => {
    const next = stageRows.find((row) => row?.hidden);
    if (!next) return;
    const index = stageRows.indexOf(next);
    // Sensible defaults: FIDE-style 40 moves for stage 2, 20 more for stage 3.
    const prevAfter =
      index === 0 ? 0 : numberOf(field(stageRows[0] ?? null, "[data-cc-after]")) || 40;
    setValue(field(next, "[data-cc-after]"), index === 0 ? 40 : prevAfter + 20);
    setValue(field(next, "[data-cc-add]"), index === 0 ? 30 : 15);
    const firstBonus = numberOf(field(sideBoxes[0] ?? null, "[data-cc-bonus]"));
    const firstMode = modeOf(0);
    setValue(field(next, "[data-cc-sbonus]"), Number.isFinite(firstBonus) ? firstBonus : 0);
    setValue(field(next, "[data-cc-smode]"), firstMode);
    next.hidden = false;
    onFormInput();
    field(next, "[data-cc-after]")?.focus();
  });

  for (const btn of qa<HTMLButtonElement>(container, "[data-cc-remove-stage]")) {
    btn.addEventListener("click", () => {
      const row = btn.closest<HTMLElement>("[data-cc-stage]");
      if (!row) return;
      const index = stageRows.indexOf(row);
      // Removing stage 2 while stage 3 exists moves stage 3 up.
      if (index === 0 && stageRows[1] && !stageRows[1].hidden) {
        for (const sel of [
          "[data-cc-after]",
          "[data-cc-add]",
          "[data-cc-sbonus]",
          "[data-cc-smode]",
        ]) {
          setValue(field(row, sel), field(stageRows[1], sel)?.value ?? "");
        }
        stageRows[1].hidden = true;
      } else {
        row.hidden = true;
      }
      onFormInput();
    });
  }

  // ---- share link
  function shareUrl(): string {
    return `${toolPageUrl()}?tc=${selectedTc}`;
  }

  let copyTimer = 0;
  copyBtn?.addEventListener("click", async () => {
    if (!valid) return;
    const url = shareUrl();
    const ok = await copyText(url);
    if (copyStatus) {
      copyStatus.textContent = ok ? labels.copied : `${labels.copyFailed} ${url}`;
      copyStatus.hidden = false;
      window.clearTimeout(copyTimer);
      if (ok)
        copyTimer = window.setTimeout(() => {
          copyStatus.hidden = true;
        }, 2500);
    }
  });

  // ---- options
  function renderOptions(): void {
    if (optRotate) optRotate.checked = settings.rotate;
    if (optTenths) optTenths.value = String(settings.tenths);
    if (optLow)
      optLow.value = typeof settings.low === "number" ? String(settings.low / 1000) : settings.low;
    if (optSound) optSound.checked = settings.sound;
    if (optVibrate) optVibrate.checked = settings.vibrate;
    overlay?.setAttribute("data-rotate", settings.rotate ? "1" : "0");
    if (soundBtn) {
      soundBtn.setAttribute("aria-pressed", String(!settings.sound));
      const label = settings.sound ? labels.mute : labels.unmute;
      soundBtn.setAttribute("aria-label", label);
      soundBtn.title = label;
      soundBtn.dataset.muted = settings.sound ? "0" : "1";
    }
    if (rotateBtn) {
      const label = settings.rotate ? labels.rotateOff : labels.rotateOn;
      rotateBtn.setAttribute("aria-label", label);
      rotateBtn.title = label;
      rotateBtn.setAttribute("aria-pressed", String(settings.rotate));
    }
  }

  function setSettings(patch: Partial<Settings>): void {
    settings = { ...settings, ...patch };
    renderOptions();
    saveSetup();
    forceRender();
  }

  optRotate?.addEventListener("change", () => setSettings({ rotate: Boolean(optRotate.checked) }));
  optTenths?.addEventListener("change", () =>
    setSettings({ tenths: Number(optTenths.value) || 0 }),
  );
  optLow?.addEventListener("change", () => {
    const v = optLow.value;
    setSettings({ low: v === "auto" || v === "off" ? v : Number(v) * 1000 });
  });
  optSound?.addEventListener("change", () => setSettings({ sound: Boolean(optSound.checked) }));
  optVibrate?.addEventListener("change", () =>
    setSettings({ vibrate: Boolean(optVibrate.checked) }),
  );
  if (vibrateRow && typeof navigator.vibrate !== "function") vibrateRow.hidden = true;
  nameInputs.forEach((input, i) => {
    if (!input) return;
    input.maxLength = NAME_MAX;
    input.value = settings.names[i] ?? "";
    input.addEventListener("input", () => {
      const names: [string, string] = [...settings.names];
      names[i] = cleanName(input.value);
      settings = { ...settings, names };
      saveSetup();
    });
  });

  // ================================================================== sound
  let audio: AudioContext | null = null;
  function ensureAudio(): void {
    if (!settings.sound) return;
    try {
      if (!audio) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        audio = new Ctx();
      }
      if (audio.state === "suspended") audio.resume().catch(() => undefined);
    } catch {
      audio = null;
    }
  }

  function tone(
    freq: number,
    at: number,
    dur: number,
    volume: number,
    type: OscillatorType = "sine",
  ) {
    if (!audio || !settings.sound) return;
    const start = audio.currentTime + at;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }
  const playClick = () => tone(1400, 0, 0.04, 0.2, "square");
  const playLow = () => {
    tone(880, 0, 0.12, 0.3);
    tone(880, 0.2, 0.12, 0.3);
  };
  const playFlag = () => {
    for (const at of [0, 0.35, 0.7]) tone(440, at, 0.3, 0.45, "triangle");
  };

  function buzz(pattern: number | number[]): void {
    if (!settings.vibrate || typeof navigator.vibrate !== "function") return;
    try {
      navigator.vibrate(pattern);
    } catch {
      /* not allowed here */
    }
  }

  // ================================================================== game
  let state: ClockState | null = null;
  let open = false;
  let lastSwitchAt = Number.NEGATIVE_INFINITY;
  let lastSaveAt = 0;
  let raf = 0;
  let flagTimer = 0;
  const wasLow: [boolean, boolean] = [false, false];

  function saveGame(): void {
    if (!state) {
      writeStorage(GAME_KEY, null);
      return;
    }
    lastSaveAt = clockNow();
    writeStorage(GAME_KEY, JSON.stringify({ open, game: serializeClock(state, lastSaveAt) }));
  }

  function loadGame(): { open: boolean; game: ClockState } | null {
    const raw = readStorage(GAME_KEY);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as unknown;
      if (typeof data !== "object" || data === null) return null;
      const game = restoreClock((data as Record<string, unknown>).game);
      if (!game) return null;
      return { open: (data as Record<string, unknown>).open === true, game };
    } catch {
      return null;
    }
  }

  const tenthsMs = () => settings.tenths * 1000;
  const lowMs = (side: Side) => (state ? lowTimeThreshold(state.control, side, settings.low) : 0);

  /** Everything that follows a state change: sounds on a flag, wake lock, timers, saving. */
  function commit(next: ClockState, previous: ClockState | null): void {
    state = next;
    if (previous && previous.status !== "flagged" && next.status === "flagged") {
      playFlag();
      buzz([300, 120, 300]);
    }
    syncWakeLock();
    scheduleFlagCheck();
    saveGame();
    forceRender();
  }

  function handlePress(side: Side | "active"): void {
    if (!state || isDialogOpen()) return;
    const now = clockNow();
    if (now - lastSwitchAt < LOCKOUT_MS) return;
    const before = settle(state, now);
    const after = side === "active" ? pressActive(before, now) : press(before, side, now);
    if (after === before) {
      if (before !== state) commit(before, state); // the flag fell before this press
      return;
    }
    if (after.status === "running") {
      lastSwitchAt = now;
      playClick();
      buzz(25);
    }
    commit(after, state);
  }

  function doTogglePause(): void {
    if (!state || state.status === "idle" || state.status === "flagged") return;
    commit(togglePause(state, clockNow()), state);
  }

  function doUndo(): void {
    if (!state || !canUndo(state)) return;
    commit(undo(state, clockNow()), state);
  }

  function doAdjust(side: Side, deltaMs: number): void {
    if (!state) return;
    const next = adjust(state, side, deltaMs, clockNow());
    if (next !== state) commit(next, state);
  }

  function doReset(): void {
    if (!state) return;
    lastSwitchAt = Number.NEGATIVE_INFINITY;
    commit(reset(state), state);
  }

  function doSwapColours(): void {
    if (!state) return;
    lastSwitchAt = Number.NEGATIVE_INFINITY;
    commit(swapColours(state), state);
  }

  /** Dialogs never sit on top of a running clock: the game pauses first. */
  function pauseIfRunning(): void {
    if (state?.status === "running") commit(pause(state, clockNow()), state);
  }

  function requestReset(): void {
    if (!state) return;
    // A game that has not started can go without asking. After a flag the
    // dialog still comes up: it is where "Swap colours" for the next game lives.
    if (state.status === "idle") {
      doReset();
      return;
    }
    pauseIfRunning();
    if (confirmSwap) confirmSwap.hidden = state.white === null;
    openDialog(confirmDialog, confirmNo);
  }

  function requestHelp(): void {
    pauseIfRunning();
    openDialog(helpDialog, helpClose);
  }

  // ------------------------------------------------------------------ rendering
  function sideState(view: ReturnType<typeof readClock>, side: Side): string {
    const s = view.sides[side];
    if (s.flagged) return "flagged";
    if (view.status === "idle") return "idle";
    if (s.running) return "running";
    if (view.status === "paused" && view.active === side) return "paused";
    return "waiting";
  }

  function render(now: number): void {
    if (!state) return;
    const view = readClock(state, now);
    for (const side of [0, 1] as const) {
      const s = view.sides[side];
      const el = sides[side];
      if (!el) continue;
      const text = formatClock(s.remainingMs, tenthsMs());
      if (el.last.time !== text && el.time) {
        el.time.textContent = text;
        el.last.time = text;
        // Digits are tabular; a colon or dot is about half as wide.
        const len = text.replace(/[:.]/g, "").length + (text.match(/[:.]/g)?.length ?? 0) * 0.5;
        if (len !== el.last.len) {
          el.root.style.setProperty("--cc-len", String(len));
          el.last.len = len;
        }
      }

      const st = sideState(view, side);
      const low = s.remainingMs > 0 && s.remainingMs <= lowMs(side) ? "1" : "0";
      const stateKey = `${st}|${low}`;
      if (el.last.state !== stateKey) {
        el.root.dataset.state = st;
        el.root.dataset.low = low;
        el.last.state = stateKey;
      }
      if (s.running && low === "1" && !wasLow[side]) playLow();
      wasLow[side] = low === "1";

      // Before the start the hint goes to whoever may have Black — both halves
      // until the colours are known, only Black's after "Swap colours".
      const hint =
        st === "idle"
          ? s.colour === "white"
            ? ""
            : labels.idleHint
          : st === "flagged"
            ? labels.flag
            : st === "paused"
              ? labels.paused
              : "";
      if (el.last.hint !== hint && el.hint) {
        el.hint.textContent = hint;
        el.hint.hidden = hint === "";
        el.last.hint = hint;
      }

      const parts = [fill(labels.moves, { n: s.moves })];
      if (s.movesToNextPeriod !== null)
        parts.push(fill(labels.toControl, { n: s.movesToNextPeriod }));
      const meta = parts.join(" · ");
      if (el.last.meta !== meta && el.meta) {
        el.meta.textContent = meta;
        el.last.meta = meta;
      }

      const delay =
        s.delayLeftMs > 0 && view.active === side && view.status !== "idle"
          ? fill(labels.delay, {
              s: formatNumber(Math.ceil(s.delayLeftMs / 100) / 10, { decimals: 1 }),
            })
          : "";
      if (el.last.delay !== delay && el.delay) {
        el.delay.textContent = delay;
        el.delay.hidden = delay === "";
        el.last.delay = delay;
      }
      const name = settings.names[side] ?? "";
      const colour = s.colour === "white" ? labels.white : s.colour === "black" ? labels.black : "";
      const who = [name, colour].filter(Boolean).join(" · ");
      if (el.last.who !== who && el.who) {
        el.who.textContent = who;
        el.who.hidden = who === "";
        el.last.who = who;
      }
      if (el.adjustBox) el.adjustBox.hidden = view.status !== "paused";
      // A tap on a paused half does nothing (a stray touch must not restart
      // time), so the paused clock says how to carry on.
      if (el.resumeHint) {
        const show = st === "paused";
        if (el.resumeHint.hidden === show) el.resumeHint.hidden = !show;
        if (show && el.resumeHint.textContent !== labels.resumeHint)
          el.resumeHint.textContent = labels.resumeHint;
      }
    }
    // Leaving mid-move by a stray tap would be costly: × works once paused.
    if (exitBtn) exitBtn.disabled = view.status === "running";

    if (pauseBtn) {
      const running = view.status === "running";
      pauseBtn.disabled = view.status === "idle" || view.status === "flagged";
      const label = running || pauseBtn.disabled ? labels.pause : labels.resume;
      if (pauseBtn.getAttribute("aria-label") !== label) {
        pauseBtn.setAttribute("aria-label", label);
        pauseBtn.title = `${label} (Enter)`;
      }
      pauseBtn.dataset.mode = running || pauseBtn.disabled ? "pause" : "resume";
    }
    if (undoBtn) undoBtn.disabled = !canUndo(state);
    overlay?.setAttribute("data-status", view.status);
  }

  function forceRender(): void {
    // A value no real text can equal, so every field is written again —
    // including ones that are now empty (a hint that has to disappear).
    const STALE = "\u0000";
    for (const el of sides) {
      if (el)
        el.last = {
          time: STALE,
          hint: STALE,
          meta: STALE,
          delay: STALE,
          who: STALE,
          state: STALE,
          len: el.last.len,
        };
    }
    render(clockNow());
    kick();
  }

  function loop(): void {
    raf = 0;
    if (!state || !open) return;
    const now = clockNow();
    const settled = settle(state, now);
    if (settled !== state) {
      commit(settled, state);
      return;
    }
    render(now);
    if (state.status === "running") {
      if (now - lastSaveAt > SAVE_EVERY_MS) saveGame();
      if (document.visibilityState === "visible") raf = requestAnimationFrame(loop);
    }
  }

  function kick(): void {
    if (!raf && open && state?.status === "running" && document.visibilityState === "visible") {
      raf = requestAnimationFrame(loop);
    }
  }

  /** rAF stops in a background tab; a timer still lets the flag fall (and sound) on time. */
  function scheduleFlagCheck(): void {
    window.clearTimeout(flagTimer);
    if (!state || state.status !== "running") return;
    const ms = msUntilFlag(state, clockNow());
    if (ms === null) return;
    flagTimer = window.setTimeout(() => {
      if (!state) return;
      const settled = settle(state, clockNow());
      if (settled !== state) commit(settled, state);
      else scheduleFlagCheck();
    }, ms + 5);
  }

  // ------------------------------------------------------------------ wake lock
  let wakeLock: WakeLockLike | null = null;
  let wakePending = false;
  let wakeHintShown = false;

  function showWakeHint(): void {
    if (wakeHintShown) return;
    wakeHintShown = true;
    showToast(labels.wakeHint, 7000);
  }

  async function lockScreen(): Promise<void> {
    if (wakeLock || wakePending) return;
    const api = (
      navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockLike> } }
    ).wakeLock;
    if (!api || typeof api.request !== "function") {
      showWakeHint();
      return;
    }
    wakePending = true;
    try {
      const lock = await api.request("screen");
      wakePending = false;
      lock.addEventListener("release", () => {
        if (wakeLock === lock) wakeLock = null;
      });
      wakeLock = lock;
      // The game may have been paused while the request was in flight.
      if (!wantWakeLock()) releaseScreen();
    } catch {
      wakePending = false;
      showWakeHint();
    }
  }

  function releaseScreen(): void {
    const lock = wakeLock;
    wakeLock = null;
    lock?.release().catch(() => undefined);
  }

  // Held from the moment the clock is on screen (players set up the board
  // before the first press), released on pause and after a flag.
  const wantWakeLock = () =>
    open &&
    (state?.status === "running" || state?.status === "idle") &&
    document.visibilityState === "visible";

  function syncWakeLock(): void {
    if (wantWakeLock()) void lockScreen();
    else releaseScreen();
  }

  // ------------------------------------------------------------------ toast & dialogs
  let toastTimer = 0;
  function showToast(text: string, ms: number): void {
    if (!toast) return;
    toast.textContent = text;
    toast.hidden = false;
    // The overlay makes room for it along the bottom edge, so it never covers
    // a clock face or the control bar.
    overlay?.setAttribute("data-toast", "1");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
      overlay?.removeAttribute("data-toast");
    }, ms);
  }

  let openedDialog: HTMLElement | null = null;
  const isDialogOpen = () => openedDialog !== null;

  function openDialog(dialog: HTMLElement | null, focus: HTMLElement | null): void {
    if (!dialog) return;
    closeDialog();
    openedDialog = dialog;
    dialog.hidden = false;
    if (backdrop) backdrop.hidden = false;
    // Focusing the button (at the bottom of a long dialog) must not scroll the
    // dialog: on a small phone it opens at its first line.
    focus?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }

  function closeDialog(): void {
    if (!openedDialog) return;
    openedDialog.hidden = true;
    openedDialog = null;
    if (backdrop) backdrop.hidden = true;
    overlay?.focus();
  }

  // ------------------------------------------------------------------ fullscreen
  const fsDoc = document as FsDocument;
  const fsSupported = Boolean(
    (document.fullscreenEnabled || fsDoc.webkitFullscreenEnabled) &&
      (overlay.requestFullscreen || overlay.webkitRequestFullscreen),
  );
  const isFullscreen = () => Boolean(document.fullscreenElement || fsDoc.webkitFullscreenElement);

  function enterFullscreen(): void {
    if (!fsSupported || !overlay || isFullscreen()) return;
    try {
      const result = overlay.requestFullscreen
        ? overlay.requestFullscreen({ navigationUI: "hide" })
        : overlay.webkitRequestFullscreen?.();
      if (result && typeof (result as Promise<void>).catch === "function")
        (result as Promise<void>).catch(() => undefined);
    } catch {
      /* refused: the overlay already covers the page */
    }
  }

  function exitFullscreen(): void {
    if (!isFullscreen()) return;
    try {
      const result = document.exitFullscreen
        ? document.exitFullscreen()
        : fsDoc.webkitExitFullscreen?.();
      if (result && typeof (result as Promise<void>).catch === "function")
        (result as Promise<void>).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  function renderFullscreenButton(): void {
    if (!fsBtn) return;
    const on = isFullscreen();
    const label = on ? labels.exitFullscreen : labels.fullscreen;
    fsBtn.setAttribute("aria-label", label);
    fsBtn.title = `${label} (F)`;
    fsBtn.dataset.on = on ? "1" : "0";
  }

  if (!fsSupported) {
    if (fsBtn) fsBtn.hidden = true;
    if (fsHint) fsHint.hidden = false;
  }
  fsBtn?.addEventListener("click", () => (isFullscreen() ? exitFullscreen() : enterFullscreen()));
  document.addEventListener("fullscreenchange", renderFullscreenButton);
  document.addEventListener("webkitfullscreenchange", renderFullscreenButton);

  // ------------------------------------------------------------------ layout
  function renderLayout(): void {
    if (!overlay) return;
    overlay.dataset.layout = window.innerWidth > window.innerHeight ? "side" : "stacked";
  }
  window.addEventListener("resize", renderLayout);

  // ------------------------------------------------------------------ open / close
  /** The page behind the clock is out of reach for focus, clicks and screen readers. */
  let inerted: HTMLElement[] = [];
  function setPageInert(on: boolean): void {
    if (on) {
      inerted = Array.from(document.body.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement && el !== overlay && !el.inert,
      );
      for (const el of inerted) el.inert = true;
    } else {
      for (const el of inerted) el.inert = false;
      inerted = [];
    }
  }

  const coarsePointer = () => Boolean(window.matchMedia?.("(pointer: coarse)").matches);

  function openPlay(): void {
    if (!overlay || !state) return;
    open = true;
    renderLayout();
    renderOptions();
    renderFullscreenButton();
    overlay.hidden = false;
    document.documentElement.classList.add("cc-lock");
    setPageInert(true);
    overlay.focus();
    saveGame();
    syncWakeLock();
    scheduleFlagCheck();
    forceRender();
  }

  function closePlay(): void {
    if (!overlay || !open) return;
    closeDialog();
    if (state?.status === "running") state = togglePause(state, clockNow());
    open = false;
    exitFullscreen();
    releaseScreen();
    window.clearTimeout(flagTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    overlay.hidden = true;
    document.documentElement.classList.remove("cc-lock");
    setPageInert(false);
    // Only a game in progress is worth coming back to.
    if (state && state.status !== "paused") state = null;
    saveGame();
    renderResume();
    startBtn?.focus({ preventScroll: true });
  }

  function startGame(): void {
    if (!valid) return;
    ensureAudio();
    state = createClock(selected);
    lastSwitchAt = Number.NEGATIVE_INFINITY;
    saveSetup();
    // A share link has done its job once the game starts; without it a reload
    // goes straight back to the (paused) clock instead of the shared setup.
    if (new URLSearchParams(location.search).has("tc")) {
      try {
        history.replaceState(history.state, "", `${location.pathname}${location.hash}`);
      } catch {
        /* sandboxed frame: keep the URL */
      }
    }
    openPlay();
    // On phones the address bar and system UI eat a third of the clock.
    if (coarsePointer()) enterFullscreen();
  }

  function renderResume(): void {
    if (!resumeBox) return;
    if (!state || state.status !== "paused" || open) {
      resumeBox.hidden = true;
      return;
    }
    const now = clockNow();
    const view = readClock(state, now);
    if (resumeText)
      resumeText.textContent = fill(labels.resumeText, {
        tc: displayTc(formatTimeControl(state.control)),
        a: formatClock(view.sides[0].remainingMs, 0),
        b: formatClock(view.sides[1].remainingMs, 0),
      });
    resumeBox.hidden = false;
  }

  startBtn?.addEventListener("click", startGame);
  resumeGo?.addEventListener("click", () => {
    ensureAudio();
    openPlay();
    if (coarsePointer()) enterFullscreen();
  });
  resumeDiscard?.addEventListener("click", () => {
    state = null;
    saveGame();
    renderResume();
  });

  // ------------------------------------------------------------------ play controls
  /** When each half last got a pointerdown, to recognise the click that follows it. */
  const lastPointerDown: [number, number] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const TRAILING_CLICK_MS = 600;
  for (const side of [0, 1] as const) {
    const el = sides[side];
    el?.tap?.addEventListener("pointerdown", (event) => {
      lastPointerDown[side] = clockNow();
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      ensureAudio();
      handlePress(side);
    });
    // VoiceOver, TalkBack and Switch Access activate the button with a bare
    // click and no pointerdown. The click that trails a finger or mouse press
    // was already handled on pointerdown, so it is skipped: one press, one switch.
    el?.tap?.addEventListener("click", (event) => {
      if (clockNow() - lastPointerDown[side] < TRAILING_CLICK_MS) return;
      event.preventDefault();
      ensureAudio();
      handlePress(side);
    });
    // Keep the long-press menu and text selection out of the way at the board.
    el?.tap?.addEventListener("contextmenu", (event) => event.preventDefault());
    for (const btn of el?.adjustBox ? qa<HTMLButtonElement>(el.adjustBox, "[data-cc-adj]") : []) {
      btn.addEventListener("click", () => doAdjust(side, Number(btn.dataset.ccAdj) || 0));
    }
  }

  /** Bar buttons must not keep focus: a later Space would click them instead of the clock. */
  const barAction = (btn: HTMLButtonElement | null, fn: () => void) =>
    btn?.addEventListener("click", () => {
      ensureAudio();
      fn();
      btn.blur();
      if (!isDialogOpen()) overlay?.focus();
    });

  barAction(pauseBtn, doTogglePause);
  barAction(undoBtn, doUndo);
  barAction(resetBtn, requestReset);
  barAction(rotateBtn, () => setSettings({ rotate: !settings.rotate }));
  barAction(soundBtn, () => {
    setSettings({ sound: !settings.sound });
    ensureAudio();
  });
  barAction(helpBtn, requestHelp);
  barAction(exitBtn, closePlay);
  confirmYes?.addEventListener("click", () => {
    closeDialog();
    doReset();
  });
  confirmNo?.addEventListener("click", closeDialog);
  confirmSwap?.addEventListener("click", () => {
    closeDialog();
    doSwapColours();
  });
  helpClose?.addEventListener("click", closeDialog);
  backdrop?.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    closeDialog();
  });

  // ------------------------------------------------------------------ keyboard
  document.addEventListener("keydown", (event) => {
    if (!open) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    const isPlayerKey = code === "Space" || LEFT_KEYS.has(code) || RIGHT_KEYS.has(code);

    if (isDialogOpen()) {
      if (code === "Escape") {
        event.preventDefault();
        closeDialog();
      } else if (code === "Space") {
        // Space must never activate the focused dialog button ("Reset").
        event.preventDefault();
      }
      return;
    }

    if (isPlayerKey) {
      event.preventDefault();
      if (event.repeat) return; // a held key is one press, not a stream of them
      ensureAudio();
      if (code === "Space") handlePress("active");
      else handlePress(LEFT_KEYS.has(code) ? 0 : 1);
      return;
    }
    if (event.repeat) return;
    switch (code) {
      case "Enter":
      case "NumpadEnter": {
        // Enter on a focused control (Undo, +1:00, ...) activates that control;
        // it means pause only on the clock itself.
        const target = event.target;
        const onClock =
          target === overlay ||
          target === document.body ||
          (target instanceof Element && target.matches("[data-cc-tap]"));
        if (!onClock) return;
        event.preventDefault();
        doTogglePause();
        break;
      }
      case "Pause":
        event.preventDefault();
        doTogglePause();
        break;
      case "KeyU":
        doUndo();
        break;
      case "KeyR":
        requestReset();
        break;
      case "KeyF":
        if (isFullscreen()) exitFullscreen();
        else enterFullscreen();
        break;
      case "KeyV":
        setSettings({ sound: !settings.sound });
        ensureAudio();
        break;
      // Not "?": it needs Shift, and both Shift keys are clock buttons.
      case "KeyH":
        requestHelp();
        break;
      case "Escape":
        event.preventDefault();
        if (isFullscreen()) exitFullscreen();
        else closePlay();
        break;
    }
  });
  // Buttons activate on Space *up*; swallow it so a focused control never fires.
  document.addEventListener("keyup", (event) => {
    if (open && event.code === "Space") event.preventDefault();
  });

  // ------------------------------------------------------------------ page lifecycle
  document.addEventListener("visibilitychange", () => {
    // First thing: fold any device sleep into the clock's time base.
    clockNow();
    if (!open) return;
    if (document.visibilityState === "visible") {
      // The wake lock is dropped whenever the page is hidden; ask again.
      syncWakeLock();
      forceRender();
    } else {
      saveGame();
      releaseScreen();
    }
  });
  window.addEventListener("pagehide", () => {
    if (state) saveGame();
  });

  // ================================================================== init
  const urlTc = new URLSearchParams(location.search).get("tc");
  const fromUrl = urlTc ? parseTimeControl(urlTc) : null;
  const fromStore = storedTc ? parseTimeControl(storedTc) : null;
  select(fromUrl ?? fromStore ?? (parseTimeControl(DEFAULT_TC) as TimeControl), {
    fillInputs: true,
  });
  // A shared or remembered custom control is only visible in the custom panel.
  const customPanel = q<HTMLDetailsElement>(container, "[data-cc-custom]");
  if (customPanel && !presetLabel(selectedTc)) customPanel.open = true;
  renderOptions();

  const saved = loadGame();
  if (saved) {
    state = saved.game;
    // A reload mid-game goes straight back to the (paused) clock — unless a
    // share link was opened: then its setup is shown, with the old game on offer.
    if (saved.open && !fromUrl && state.status !== "flagged") openPlay();
    else if (state.status !== "paused") {
      state = null;
      saveGame();
    }
  }
  renderResume();
}
