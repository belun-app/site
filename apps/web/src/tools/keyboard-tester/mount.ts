import {
  KEY_COMBOS,
  type KeyCombo,
  type KeyNameWords,
  KeySession,
  type KeyboardSection,
  type LayoutOptions,
  type LayoutOs,
  type LayoutSize,
  type LayoutStandard,
  type TypingLayout,
  type Verdict,
  allKeyCodes,
  buildLayout,
  describeKeyEvent,
  eventsToCsv,
  findKey,
  formatCodePoint,
  formatHid,
  formatScanCode,
  guessTypingLayout,
  isAltGrPair,
  isModifierCode,
  keyCodeRow,
  keyName,
  makeVerdict,
  placeKeys,
  rolloverClass,
  suggestLayout,
  summarizeProgress,
} from "@belun/tool-engines/system/keyboard-tester";
import { copyWithFeedback } from "../../lib/copy";
import { createAudioContext, unlockAudio } from "../../lib/media";

/** Every sentence the tool shows, in the page language (components/KeyboardTesterTool.astro). */
interface Labels {
  pressed: string;
  offLayout: string;
  complete: string;
  reset: string;
  none: string;
  remainingNone: string;
  paused: string;
  chatter: string;
  logChatter: string;
  ms: string;
  perSec: string;
  locations: string[];
  left: string;
  right: string;
  num: string;
  names: Record<string, string>;
  on: string;
  off: string;
  typing: Record<TypingLayout, string>;
  rollover: Record<ReturnType<typeof rolloverClass>, string>;
  comboHold: string;
  comboPart: string;
  comboDone: string;
  comboExtra: string;
  suggestIso: string;
  suggestIsoBtn: string;
  suggestNumlock: string;
  suggestFull: string;
  suggestFullBtn: string;
  editOn: string;
  excluded: string;
  verdictEmpty: string;
  verdictPartial: string;
  verdictChatter: string;
  verdictStuck: string;
  verdictCombo: string;
  copied: string;
  copyFailed: string;
  reportTitle: string;
  reportLayout: string;
  reportTested: string;
  reportUntested: string;
  reportMax: string;
  reportRepeat: string;
  reportNone: string;
  csvName: string;
  lockOn: string;
  fullscreenOn: string;
  comboNames: Record<string, string>;
}

/** Chrome and Edge: capture Esc, Win, Alt+Tab and tab shortcuts while in full screen. */
interface KeyboardLock {
  lock?: () => Promise<void>;
  unlock?: () => void;
}

const CAP_LAYOUT =
  "absolute flex items-center justify-center rounded-md border px-px font-medium leading-none whitespace-nowrap select-none transition-colors";
const CAP_IDLE =
  "border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300";
const CAP_TESTED = "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
const CAP_CHATTER = "border-amber-500 bg-amber-400/25 text-amber-800 dark:text-amber-200";
const CAP_HELD =
  "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
const CAP_EXCLUDED =
  "border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-400 dark:text-zinc-600 line-through";
/** A key of the chosen combination that is not down yet. */
const CAP_TARGET = "outline outline-2 outline-sky-500";

/** Below this key width (px) the nav cluster and numpad move under the main block. */
const MIN_SIDE_BY_SIDE_UNIT = 26;
/** One column of blocks never goes below this key width (px): the main block scrolls instead. */
const MIN_UNIT = 36;
const LOG_SIZE = 12;
const PREFS_KEY = "belun.keyboard-tester.layout";
const EXCLUDED_KEY = "belun.keyboard-tester.excluded";

/** Controls whose keys belong to them: typing there is not a key test. */
const CONTROL =
  "a[href],button,input,select,textarea,summary,[contenteditable]:not([contenteditable='false'])";

/** Ctrl/Cmd shortcuts that open browser dialogs or steal focus mid-test (save, print, find…). */
const DIALOG_KEYS = new Set([
  "KeyS",
  "KeyP",
  "KeyF",
  "KeyD",
  "KeyG",
  "KeyO",
  "KeyU",
  "KeyH",
  "KeyJ",
  "KeyE",
  "KeyK",
  "KeyL",
  "KeyB",
]);

const NAV_KEYS = new Set([
  "Tab",
  "Enter",
  "NumpadEnter",
  "Space",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const IS_MAC = /^Mac/.test(navigator.platform);

function readJson(key: string): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or blocked storage: the choice just is not remembered.
  }
}

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

export function mount(container: HTMLElement): void {
  const get = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: Labels;
  try {
    labels = JSON.parse(container.dataset.labels ?? "") as Labels;
  } catch {
    return;
  }
  const words: KeyNameWords = {
    left: labels.left,
    right: labels.right,
    num: labels.num,
    names: labels.names,
  };

  const board = get("data-board");
  const statusEl = get("data-status");
  const codeEl = get("data-code");
  const keyEl = get("data-key");
  const keyCodeEl = get("data-keycode");
  const locationEl = get("data-location");
  const charEl = get("data-char");
  const hidEl = get("data-hid");
  const scanEl = get("data-scan");
  const typingEl = get("data-typing");
  const locksEl = get("data-locks");
  const copyKeyBtn = get<HTMLButtonElement>("data-btn-copy-key");
  const testedEl = get("data-tested");
  const totalEl = get("data-total");
  const percentEl = get("data-percent");
  const barEl = get("data-bar");
  const remainingEl = get("data-remaining");
  const heldNowEl = get("data-held-now");
  const heldCountEl = get("data-held-count");
  const heldMaxEl = get("data-held-max");
  const rolloverEl = get("data-rollover");
  const chatterEl = get("data-chatter-count");
  const repeatEl = get("data-repeat");
  const logEl = get("data-log");
  const verdictEl = get("data-verdict");
  const comboStatusEl = get("data-combo-status");
  const suggestEl = get("data-suggest");
  const suggestTextEl = get("data-suggest-text");
  const suggestActionEl = get("data-suggest-action");
  const suggestBtn = get<HTMLButtonElement>("data-btn-suggest");
  const extrasEl = get("data-extras");
  const extrasListEl = get("data-extras-list");
  const excludedEl = get("data-excluded");
  const excludedTextEl = get("data-excluded-text");
  const editBtn = get<HTMLButtonElement>("data-btn-edit");
  const dropBtn = get<HTMLButtonElement>("data-btn-drop");
  const restoreBtn = get<HTMLButtonElement>("data-btn-restore");
  const resetBtn = get<HTMLButtonElement>("data-btn-reset");
  const fullBtn = get<HTMLButtonElement>("data-btn-fullscreen");
  const reportBtn = get<HTMLButtonElement>("data-btn-copy-report");
  const csvBtn = get<HTMLButtonElement>("data-btn-csv");
  const soundBox = get<HTMLInputElement>("data-opt-sound");
  const countsBox = get<HTMLInputElement>("data-opt-counts");
  const sizeSel = get<HTMLSelectElement>("data-layout-size");
  const standardSel = get<HTMLSelectElement>("data-layout-standard");
  const osSel = get<HTMLSelectElement>("data-layout-os");
  const thresholdSel = get<HTMLSelectElement>("data-chatter-threshold");
  const comboBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-combo]")];
  if (!board) return;

  const setText = (el: HTMLElement | null, text: string) => {
    if (el && el.textContent !== text) el.textContent = text;
  };

  // ---- Layout choice ----

  const prefs = readJson(PREFS_KEY);
  const restoreSelect = (sel: HTMLSelectElement | null, saved: unknown) => {
    if (sel && [...sel.options].some((o) => o.value === saved)) sel.value = String(saved);
  };
  restoreSelect(sizeSel, prefs.size);
  restoreSelect(standardSel, prefs.standard);
  restoreSelect(osSel, prefs.os ?? (IS_MAC ? "mac" : "win"));

  // The main block scrolls sideways on a phone; the blocks under it stay put (sticky).
  const canvas = document.createElement("div");
  const mainBlock = document.createElement("div");
  mainBlock.className = "relative w-full";
  const lowerBlock = document.createElement("div");
  lowerBlock.className = "sticky left-0";
  canvas.append(mainBlock, lowerBlock);
  board.appendChild(canvas);

  let layout: KeyboardSection[] = [];
  const caps = new Map<string, { el: HTMLElement; label: HTMLElement; count: HTMLElement }>();
  /** code → character it typed without modifiers (the cap then shows it) */
  const typed = new Map<string, string>();
  const session = new KeySession();
  /** Off-layout keys that reported something */
  const extras = new Set<string>();
  /** Keys whose keydown went to a page control, so their keyup is ignored too. */
  const skippedDown = new Set<string>();
  let excluded = new Set<string>();
  let combo: KeyCombo | null = null;
  let editing = false;
  let locked = false;

  const threshold = () => Number(thresholdSel?.value) || 50;

  const nameOf = (code: string) => {
    const key = findKey(code, layout);
    return key ? keyName(key, words) : code;
  };
  const namesOf = (codes: string[]) => codes.map(nameOf).join(" + ");

  function currentOptions(): Required<LayoutOptions> {
    return {
      size: (sizeSel?.value as LayoutSize) || "full",
      standard: (standardSel?.value as LayoutStandard) || "ansi",
      os: (osSel?.value as LayoutOs) || "win",
    };
  }

  function layoutId(): string {
    const o = currentOptions();
    return `${o.size}-${o.standard}-${o.os}`;
  }

  /** Codes of the keys this keyboard has: the layout without the ones the user took out. */
  function ownCodes(): string[] {
    return allKeyCodes(layout).filter((c) => !excluded.has(c));
  }

  /** Size and place every cap from the board width; labels shrink until they fit. */
  function arrange(): void {
    const width = board?.clientWidth ?? 0;
    if (!width) return;
    const wide = placeKeys(layout);
    const stack = layout.length > 1 && width / wide.width < MIN_SIDE_BY_SIDE_UNIT;
    const placed = stack ? placeKeys(layout, { stacked: true }) : wide;
    const fit = width / placed.width;
    const unit = layout.length > 1 && !stack ? fit : Math.max(fit, MIN_UNIT);
    const scrolls = unit > fit;
    const margin = unit < 30 ? 1 : 2;
    const { lowerY } = placed;
    const mainHeight = lowerY ?? placed.height;
    board?.classList.toggle("overflow-x-auto", scrolls);
    canvas.style.width = scrolls ? `${placed.width * unit}px` : "";
    mainBlock.style.height = `${Math.ceil(mainHeight * unit)}px`;
    lowerBlock.style.height = `${Math.ceil((placed.height - mainHeight) * unit)}px`;
    let lowerWidth = 0;
    for (const key of placed.keys) {
      const cap = caps.get(key.code)?.el;
      if (!cap) continue;
      const below = lowerY !== null && key.section !== "main";
      const block = below ? lowerBlock : mainBlock;
      if (cap.parentElement !== block) block.appendChild(cap);
      if (below) lowerWidth = Math.max(lowerWidth, key.x + key.w);
      cap.style.left = `${key.x * unit + margin}px`;
      cap.style.top = `${(below ? key.y - mainHeight : key.y) * unit + margin}px`;
      cap.style.width = `${key.w * unit - 2 * margin}px`;
      cap.style.height = `${key.h * unit - 2 * margin}px`;
      cap.style.fontSize = `${Math.max(7, Math.min(15, unit * 0.34))}px`;
    }
    lowerBlock.style.width = `${lowerWidth * unit}px`;
    // A long label ("Backspace", "PrtSc") on a narrow screen: shrink that cap's text.
    for (let pass = 0; pass < 6; pass++) {
      const over = [...caps.values()].filter((c) => c.el.scrollWidth > c.el.clientWidth);
      if (!over.length) break;
      for (const { el } of over)
        el.style.fontSize = `${Math.max(5, Number.parseFloat(el.style.fontSize) * 0.85)}px`;
    }
  }

  /** On a phone, bring the pressed key of the main block into view. */
  function reveal(code: string): void {
    const el = caps.get(code)?.el;
    if (!board || !el || el.parentElement !== mainBlock) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left >= board.scrollLeft && right <= board.scrollLeft + board.clientWidth) return;
    board.scrollLeft = (left + right - board.clientWidth) / 2;
  }

  function build(): void {
    layout = buildLayout(currentOptions());
    const saved = readJson(EXCLUDED_KEY)[layoutId()];
    excluded = new Set(
      Array.isArray(saved) ? allKeyCodes(layout).filter((c) => saved.includes(c)) : [],
    );
    mainBlock.replaceChildren();
    lowerBlock.replaceChildren();
    caps.clear();
    for (const section of layout) {
      for (const row of section.rows) {
        for (const key of row.keys) {
          const el = document.createElement("div");
          el.title = key.code;
          el.dataset.cap = key.code;
          const label = document.createElement("span");
          label.textContent = legend(key.code) ?? key.label;
          const count = document.createElement("span");
          count.className =
            "absolute top-0 right-0.5 text-[0.6em] leading-tight tabular-nums opacity-80";
          el.append(label, count);
          mainBlock.appendChild(el);
          caps.set(key.code, { el, label, count });
        }
      }
    }
    for (const code of caps.keys()) paint(code);
    arrange();
  }

  function paint(code: string): void {
    const cap = caps.get(code);
    if (!cap) return;
    const state = session.held.has(code)
      ? CAP_HELD
      : excluded.has(code)
        ? CAP_EXCLUDED
        : session.chatterCount(threshold(), code) > 0
          ? CAP_CHATTER
          : session.has(code)
            ? CAP_TESTED
            : CAP_IDLE;
    const target = combo?.codes.includes(code) && !session.held.has(code) ? ` ${CAP_TARGET}` : "";
    const className = `${CAP_LAYOUT} ${state}${target}`;
    if (cap.el.className !== className) cap.el.className = className;
    const presses = session.keys.get(code)?.presses ?? 0;
    setText(cap.count, countsBox?.checked && presses ? String(presses) : "");
  }

  function paintAll(): void {
    for (const code of caps.keys()) paint(code);
  }

  // ---- Read-outs ----

  function renderProgress(): boolean {
    const pressed = [...session.keys.values()].filter((s) => s.presses > 0).map((s) => s.code);
    const progress = summarizeProgress(pressed, layout, words, excluded);
    setText(testedEl, String(progress.tested));
    setText(totalEl, String(progress.total));
    setText(percentEl, `${progress.percent}%`);
    if (barEl) barEl.style.width = `${progress.percent}%`;
    setText(
      remainingEl,
      progress.complete ? labels.remainingNone : progress.remaining.join(", ") || labels.none,
    );
    if (dropBtn) dropBtn.disabled = progress.tested === 0 || progress.complete;
    if (excludedEl) excludedEl.hidden = excluded.size === 0;
    setText(excludedTextEl, fill(labels.excluded, { n: excluded.size }));
    return progress.complete;
  }

  function renderHeld(): void {
    const held = [...session.held.keys()];
    setText(heldCountEl, String(held.length));
    setText(heldNowEl, held.length ? namesOf(held) : labels.none);
    setText(heldMaxEl, String(session.maxHeld));
    const n = session.maxCounted;
    setText(rolloverEl, fill(labels.rollover[rolloverClass(n)], { n }));
    setText(chatterEl, String(session.chatterCount(threshold())));
    setText(repeatEl, repeatText() || labels.none);
  }

  function repeatText(): string {
    const r = session.repeat;
    if (!r) return "";
    return `${Math.round(r.delay)} ${labels.ms} · ${Math.round(r.rate)} ${labels.perSec}`;
  }

  /** Re-checked every second while a key is down, to notice a stuck one. */
  let stuckTimer = 0;
  function currentVerdict(): Verdict {
    return makeVerdict(session, ownCodes(), {
      now: performance.now(),
      thresholdMs: threshold(),
    });
  }

  function verdictLines(verdict = currentVerdict()): string[] {
    const lines: string[] = [];
    for (const code of verdict.stuck) lines.push(fill(labels.verdictStuck, { key: nameOf(code) }));
    for (const c of verdict.chatter)
      lines.push(
        fill(labels.verdictChatter, {
          key: nameOf(c.code),
          count: c.count,
          presses: c.presses,
          ms: Math.round(c.minGap),
        }),
      );
    for (const [id, check] of session.combos) {
      if (check.complete || check.arrived.length < 2) continue;
      lines.push(
        fill(labels.verdictCombo, {
          name: labels.comboNames[id] ?? id,
          n: check.arrived.length,
          total: check.arrived.length + check.missing.length,
          missing: namesOf(check.missing),
        }),
      );
    }
    if (verdict.state === "empty") lines.push(labels.verdictEmpty);
    else if (verdict.untested.length)
      lines.push(
        fill(labels.verdictPartial, {
          tested: verdict.tested,
          total: verdict.total,
          left: verdict.untested.length,
        }),
      );
    else if (verdict.state === "ok") lines.push(labels.complete);
    return lines;
  }

  function renderVerdict(): void {
    const lines = verdictLines();
    if (
      verdictEl &&
      [...verdictEl.children].map((c) => c.textContent).join("\n") !== lines.join("\n")
    )
      verdictEl.replaceChildren(
        ...lines.map((line) => {
          const li = document.createElement("li");
          li.textContent = line;
          return li;
        }),
      );
    if (csvBtn) csvBtn.disabled = session.events.length === 0;
    window.clearTimeout(stuckTimer);
    if (session.held.size) stuckTimer = window.setTimeout(renderVerdict, 1000);
  }

  function log(text: string, warn = false): void {
    if (!logEl) return;
    const li = document.createElement("li");
    li.textContent = text;
    if (warn) li.className = "text-amber-700 dark:text-amber-300 font-medium";
    logEl.prepend(li);
    while (logEl.children.length > LOG_SIZE) logEl.lastElementChild?.remove();
  }

  let lastInfo: ReturnType<typeof describeKeyEvent> | null = null;

  function showReadout(event: KeyboardEvent): ReturnType<typeof describeKeyEvent> {
    const info = describeKeyEvent(
      { code: event.code, key: event.key, keyCode: event.keyCode, location: event.location },
      layout,
    );
    const row = keyCodeRow(info.code);
    setText(codeEl, info.code || labels.none);
    setText(keyEl, info.key || labels.none);
    setText(keyCodeEl, info.keyCode ? String(info.keyCode) : labels.none);
    setText(locationEl, labels.locations[info.locationIndex] ?? info.location);
    setText(charEl, formatCodePoint(event.key) || labels.none);
    setText(hidEl, row ? formatHid(row) : labels.none);
    setText(scanEl, row ? formatScanCode(row.scan) : labels.none);
    if (locksEl) {
      const states = ["CapsLock", "NumLock", "ScrollLock"].map((name) => {
        const on = event.getModifierState?.(name);
        return `${name.replace("Lock", " Lock")}: ${on ? labels.on : labels.off}`;
      });
      setText(locksEl, states.join(" · "));
    }
    lastInfo = info;
    if (copyKeyBtn) copyKeyBtn.disabled = false;
    return info;
  }

  function showStatus(info: ReturnType<typeof describeKeyEvent>, complete: boolean): void {
    setText(
      statusEl,
      complete
        ? labels.complete
        : labels.pressed + (info.key || info.code) + (info.onLayout ? "" : labels.offLayout),
    );
  }

  /** What a learned key shows: its letter in upper case ("ß" has no one-letter form). */
  function legend(code: string): string | undefined {
    const ch = typed.get(code);
    if (!ch || !/^(Key|Bracket|Semicolon|Quote|Comma|Period|Slash|Backquote)/.test(code)) return;
    const upper = ch.toUpperCase();
    return [...upper].length === 1 ? upper : ch;
  }

  function forgetLegends(): void {
    typed.clear();
    for (const [code, cap] of caps) setText(cap.label, findKey(code, layout)?.label ?? "");
    setText(typingEl, labels.none);
  }

  /** A letter the key really types (AZERTY, ЙЦУКЕН…): show it on the cap, guess the layout. */
  function learnLegend(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if ([...event.key].length !== 1 || event.key === " " || event.code.startsWith("Numpad")) return;
    const ch = event.key.toLowerCase();
    const before = typed.get(event.code);
    if (before === ch) return;
    // The same key types something else now: the system layout was switched, start over.
    if (before !== undefined) forgetLegends();
    typed.set(event.code, ch);
    const cap = caps.get(event.code);
    const shown = legend(event.code);
    if (cap && shown) setText(cap.label, shown);
    const guess = guessTypingLayout(typed);
    setText(typingEl, guess ? labels.typing[guess] : labels.none);
  }

  // ---- Suggestions, extra keys ----

  let suggested: "iso" | "full" | null = null;

  function suggest(code: string): void {
    const kind = suggestLayout(code, currentOptions());
    if (!kind || !suggestEl) return;
    const text = {
      iso: labels.suggestIso,
      numlock: labels.suggestNumlock,
      full: labels.suggestFull,
    }[kind];
    setText(suggestTextEl, text);
    suggested = kind === "iso" ? "iso" : "full";
    setText(suggestBtn, suggested === "iso" ? labels.suggestIsoBtn : labels.suggestFullBtn);
    if (suggestActionEl) suggestActionEl.hidden = false;
    suggestEl.hidden = false;
  }

  function noteExtra(code: string): void {
    if (!code || findKey(code, layout)) return;
    extras.add(code);
    suggest(code);
    renderExtras();
  }

  function renderExtras(): void {
    for (const code of extras) if (findKey(code, layout)) extras.delete(code);
    if (extrasEl) extrasEl.hidden = extras.size === 0;
    setText(extrasListEl, [...extras].join(", "));
  }

  // ---- Sound ----

  let audio: AudioContext | null = null;

  function beep(kind: "new" | "again" | "chatter"): void {
    if (!soundBox?.checked || !audio) return;
    const ctx = audio;
    const tone = (hz: number, at: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.15, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.07);
    };
    tone({ new: 880, again: 440, chatter: 220 }[kind], ctx.currentTime);
    if (kind === "chatter") tone(220, ctx.currentTime + 0.1);
  }

  // ---- Combinations ----

  function comboKeyNames(c: KeyCombo): string {
    return c.codes.map(nameOf).join(" + ");
  }

  function renderCombos(): void {
    for (const btn of comboBtns) {
      const c = KEY_COMBOS.find((x) => x.id === btn.dataset.combo);
      if (!c) continue;
      const codes = allKeyCodes(layout);
      btn.hidden = !c.codes.every((code) => codes.includes(code));
      btn.title = comboKeyNames(c);
      btn.setAttribute("aria-pressed", String(combo?.id === c.id));
      const best = session.combos.get(c.id);
      const mark = btn.querySelector<HTMLElement>("[data-combo-mark]");
      setText(mark, !best ? "" : best.complete ? "✓" : `${best.arrived.length}/${c.codes.length}`);
    }
  }

  function renderComboStatus(): void {
    if (!combo) return;
    if (session.held.size === 0) {
      const best = session.combos.get(combo.id);
      const hold = fill(labels.comboHold, { keys: comboKeyNames(combo) });
      setText(
        comboStatusEl,
        !best
          ? hold
          : best.complete
            ? fill(labels.comboDone, { total: combo.codes.length })
            : `${comboPartText(best.arrived.length, best.missing)} ${hold}`,
      );
      return;
    }
    const now = session.noteCombo(combo);
    let text = now.complete
      ? fill(labels.comboDone, { total: combo.codes.length })
      : comboPartText(now.arrived.length, now.missing);
    if (now.extra.length) text += fill(labels.comboExtra, { extra: namesOf(now.extra) });
    setText(comboStatusEl, text);
  }

  function comboPartText(n: number, missing: string[]): string {
    return fill(labels.comboPart, {
      n,
      total: combo?.codes.length ?? 0,
      missing: namesOf(missing),
    });
  }

  function updateCombo(): void {
    if (!combo) return;
    renderComboStatus();
    renderCombos();
    for (const code of combo.codes) paint(code);
  }

  // ---- Keys ----

  /** Keys typed into a page control (Reset, a select, a link) are not part of the test. */
  function isTestTarget(event: KeyboardEvent): boolean {
    const t = event.target;
    if (!(t instanceof Element)) return true;
    if (board?.contains(t)) return true;
    return !t.closest(CONTROL);
  }

  /**
   * Swallow the key so Space does not scroll and F5 does not reload, but let real
   * browser shortcuts (Ctrl+W, Ctrl+R, Cmd+T) through untouched. Tab is swallowed
   * only until it has been tested once: the next Tab moves focus as usual, so the
   * page is never a keyboard trap.
   */
  function shouldSwallow(event: KeyboardEvent): boolean {
    if (event.code === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey)
      return event.type === "keydown" && !session.has("Tab");
    // Full screen with the keyboard lock: the user asked for every shortcut to be tested.
    if (locked) return true;
    const isModifierItself =
      event.key === "Control" ||
      event.key === "Meta" ||
      event.key === "Alt" ||
      event.key === "Shift";
    if (isModifierItself) return true;
    if (event.ctrlKey || event.metaKey) return DIALOG_KEYS.has(event.code) && !event.shiftKey;
    // Alt+Left/Right (back/forward), Alt+D (address bar), Alt+F (menu), Alt+F4: the
    // browser's own. Only the bare Alt is swallowed, so it does not focus the menu bar.
    if (event.altKey) return false;
    return true;
  }

  /**
   * A Left Ctrl keydown waits here for up to CTRL_WAIT_MS: on Windows, AltGr arrives as a
   * fake Left Ctrl plus Right Alt with the same timeStamp, and that Ctrl must not count.
   */
  let pendingCtrl: { event: KeyboardEvent; timer: number } | null = null;
  /** The Left Ctrl of an AltGr press is held: its auto-repeat and keyup are ignored. */
  let fakeCtrlHeld = false;
  const CTRL_WAIT_MS = 10;

  function flushCtrl(): void {
    if (!pendingCtrl) return;
    const { event, timer } = pendingCtrl;
    window.clearTimeout(timer);
    pendingCtrl = null;
    recordKeyDown(event);
  }

  function dropPendingCtrl(): void {
    if (pendingCtrl) window.clearTimeout(pendingCtrl.timer);
    pendingCtrl = null;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (pendingCtrl) {
      if (isAltGrPair(pendingCtrl.event, event)) {
        dropPendingCtrl();
        fakeCtrlHeld = true;
      } else {
        flushCtrl();
      }
    }
    if (!isTestTarget(event)) {
      // Its keyup may land on the keyboard (Enter on Reset moves focus there); that
      // release must not count as a keyup-only press.
      if (event.code) skippedDown.add(event.code);
      if (!NAV_KEYS.has(event.code) && !isModifierCode(event.code))
        setText(statusEl, labels.paused);
      return;
    }
    if (shouldSwallow(event)) event.preventDefault();

    if (event.code === "ControlLeft") {
      // Holding AltGr auto-repeats the fake Ctrl too.
      if (fakeCtrlHeld && event.repeat) return;
      if (!event.repeat) {
        fakeCtrlHeld = false;
        pendingCtrl = { event, timer: window.setTimeout(flushCtrl, CTRL_WAIT_MS) };
        return;
      }
    }
    recordKeyDown(event);
  }

  function recordKeyDown(event: KeyboardEvent): void {
    const info = showReadout(event);
    if (!info.code) {
      // Phone keyboards and some remotes send no code: only the read-out can show them.
      if (info.key) showStatus(info, false);
      return;
    }
    learnLegend(event);

    const wasHeld = session.held.has(info.code);
    const result = session.down(info.code, info.key, event.timeStamp, event.repeat, threshold());
    if (event.repeat && wasHeld) {
      setText(repeatEl, repeatText() || labels.none);
      return;
    }
    if (result.chatter) {
      const ms = Math.round(result.gap ?? 0);
      log(`${nameOf(info.code)} · ${labels.logChatter} · ${ms} ${labels.ms}`, true);
      setText(statusEl, fill(labels.chatter, { key: nameOf(info.code), ms }));
    }
    beep(result.chatter ? "chatter" : result.first ? "new" : "again");
    if (excluded.delete(info.code)) saveExcluded();
    if (IS_MAC && info.code === "CapsLock") releaseMacCapsLock();
    noteExtra(info.code);
    paint(info.code);
    reveal(info.code);
    renderHeld();
    updateCombo();
    const complete = renderProgress();
    renderVerdict();
    if (!result.chatter) showStatus(info, complete);
  }

  /** macOS reports Caps Lock as a toggle, with no keyup on release: never show it as held. */
  function releaseMacCapsLock(): void {
    window.setTimeout(() => {
      session.release(["CapsLock"]);
      paint("CapsLock");
      renderHeld();
    }, 150);
  }

  function onKeyUp(event: KeyboardEvent): void {
    flushCtrl();
    if (event.code === "ControlLeft" && fakeCtrlHeld) {
      // The release of AltGr's fake Left Ctrl: that key was never pressed.
      fakeCtrlHeld = false;
      if (shouldSwallow(event)) event.preventDefault();
      return;
    }
    const skipped = skippedDown.delete(event.code);
    if (skipped || !isTestTarget(event)) {
      session.release([event.code]);
      paint(event.code);
      renderHeld();
      updateCombo();
      renderVerdict();
      return;
    }
    if (shouldSwallow(event)) event.preventDefault();
    if (!event.code) return;

    const result = session.up(event.code, event.key, event.timeStamp);
    if (result.hold !== undefined)
      log(`${nameOf(event.code)} · ${Math.round(result.hold)} ${labels.ms}`);
    for (const code of result.released) paint(code);

    // Windows never sends keydown for PrintScreen, only keyup: count the key here.
    if (result.upOnly) {
      const info = showReadout(event);
      if (excluded.delete(event.code)) saveExcluded();
      noteExtra(event.code);
      paint(event.code);
      beep("new");
      showStatus(info, renderProgress());
    }
    renderHeld();
    updateCombo();
    renderVerdict();
  }

  function reset(): void {
    dropPendingCtrl();
    session.reset();
    extras.clear();
    forgetLegends();
    paintAll();
    for (const el of [codeEl, keyEl, keyCodeEl, locationEl, charEl, hidEl, scanEl, locksEl])
      setText(el, labels.none);
    lastInfo = null;
    if (copyKeyBtn) copyKeyBtn.disabled = true;
    if (suggestEl) suggestEl.hidden = true;
    setText(statusEl, labels.reset);
    logEl?.replaceChildren();
    renderAll();
  }

  function renderAll(): void {
    renderHeld();
    renderProgress();
    renderExtras();
    renderCombos();
    renderComboStatus();
    renderVerdict();
  }

  // ---- Keys the user does not have ----

  function saveExcluded(): void {
    const all = readJson(EXCLUDED_KEY);
    if (excluded.size) all[layoutId()] = [...excluded];
    else delete all[layoutId()];
    writeJson(EXCLUDED_KEY, all);
  }

  function afterExcluded(): void {
    saveExcluded();
    paintAll();
    renderProgress();
    renderVerdict();
  }

  function setEditing(on: boolean): void {
    editing = on;
    editBtn?.setAttribute("aria-pressed", String(on));
    canvas.style.cursor = on ? "pointer" : "";
    if (on) setText(statusEl, labels.editOn);
  }

  canvas.addEventListener("click", (event) => {
    if (!editing || !(event.target instanceof Element)) return;
    const code = event.target.closest<HTMLElement>("[data-cap]")?.dataset.cap;
    if (!code) return;
    if (!excluded.delete(code)) excluded.add(code);
    afterExcluded();
  });

  // ---- Wiring ----

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  // A key held while the tab loses focus never fires keyup, so clear the held highlight.
  window.addEventListener("blur", () => {
    dropPendingCtrl();
    fakeCtrlHeld = false;
    for (const code of session.release()) paint(code);
    renderHeld();
    updateCombo();
    renderVerdict();
  });
  // After Reset, or a layout picked with the mouse, keys go to the keyboard again
  // instead of to the button or the list (where they would not be counted).
  const resume = () => board.focus({ preventScroll: true });
  resetBtn?.addEventListener("click", () => {
    reset();
    resume();
  });

  editBtn?.addEventListener("click", () => {
    setEditing(!editing);
    resume();
  });
  dropBtn?.addEventListener("click", () => {
    for (const code of currentVerdict().untested) excluded.add(code);
    afterExcluded();
    if (renderProgress()) setText(statusEl, labels.complete);
    resume();
  });
  restoreBtn?.addEventListener("click", () => {
    excluded.clear();
    afterExcluded();
    resume();
  });

  for (const btn of comboBtns)
    btn.addEventListener("click", () => {
      const next = KEY_COMBOS.find((c) => c.id === btn.dataset.combo) ?? null;
      combo = next && combo?.id === next.id ? null : next;
      paintAll();
      renderCombos();
      if (combo) setText(comboStatusEl, fill(labels.comboHold, { keys: comboKeyNames(combo) }));
      else setText(comboStatusEl, "");
      resume();
    });

  suggestBtn?.addEventListener("click", () => {
    if (suggested === "iso" && standardSel) standardSel.value = "iso";
    if (suggested === "full" && sizeSel) sizeSel.value = "full";
    if (suggestEl) suggestEl.hidden = true;
    changeLayout();
    resume();
  });

  soundBox?.addEventListener("change", () => {
    if (!soundBox.checked) return;
    audio ??= createAudioContext();
    unlockAudio(audio);
  });
  countsBox?.addEventListener("change", paintAll);
  for (const box of [soundBox, countsBox])
    box?.addEventListener("click", (event) => {
      // detail is 0 when the box was toggled from the keyboard: leave the focus there.
      if (event.detail > 0) resume();
    });
  thresholdSel?.addEventListener("change", () => {
    paintAll();
    renderHeld();
    renderVerdict();
  });

  copyKeyBtn?.addEventListener("click", () => {
    if (!lastInfo) return;
    const row = keyCodeRow(lastInfo.code);
    const parts = [
      `code: ${lastInfo.code}`,
      `key: ${lastInfo.key}`,
      `keyCode: ${lastInfo.keyCode}`,
      `location: ${lastInfo.locationIndex}`,
      ...(row ? [`HID: ${formatHid(row)}`, `scan code: ${formatScanCode(row.scan)}`] : []),
    ];
    void copyWithFeedback(copyKeyBtn, parts.join("\n"), {
      copiedLabel: labels.copied,
      failedLabel: labels.copyFailed,
    });
  });

  reportBtn?.addEventListener("click", () => {
    const verdict = currentVerdict();
    const picked = [sizeSel, standardSel, osSel].map((s) => s?.selectedOptions[0]?.text ?? "");
    const lines = [
      labels.reportTitle,
      `${labels.reportLayout}: ${picked.join(", ")}`,
      `${labels.reportTested}: ${verdict.tested}/${verdict.total}`,
      `${labels.reportUntested}: ${verdict.untested.map(nameOf).join(", ") || labels.reportNone}`,
      `${labels.reportMax}: ${session.maxHeld}`,
      `${labels.reportRepeat}: ${repeatText() || labels.none}`,
      ...verdictLines(verdict),
    ];
    void copyWithFeedback(reportBtn, lines.join("\n"), {
      copiedLabel: labels.copied,
      failedLabel: labels.copyFailed,
    });
  });

  csvBtn?.addEventListener("click", () => {
    const blob = new Blob([eventsToCsv(session.events)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${labels.csvName}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });

  // Full screen; Chrome and Edge can also hand over Esc, Win and the tab shortcuts.
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  if (fullBtn && document.fullscreenEnabled && typeof container.requestFullscreen === "function") {
    fullBtn.hidden = false;
    fullBtn.addEventListener("click", async () => {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
        return;
      }
      try {
        await container.requestFullscreen();
        resume();
        setText(statusEl, labels.fullscreenOn);
        await keyboard?.lock?.();
        locked = Boolean(keyboard?.lock) && document.fullscreenElement === container;
        if (locked) setText(statusEl, labels.lockOn);
      } catch {
        // No permission for full screen or for the lock: the test works without it.
      }
    });
    document.addEventListener("fullscreenchange", () => {
      fullBtn.setAttribute("aria-pressed", String(document.fullscreenElement === container));
      if (document.fullscreenElement) return;
      locked = false;
      keyboard?.unlock?.();
    });
  }

  function changeLayout(): void {
    writeJson(PREFS_KEY, currentOptions());
    build();
    if (combo && !combo.codes.every((code) => findKey(code, layout))) {
      combo = null;
      setText(comboStatusEl, "");
    }
    renderAll();
  }

  let pickedWithPointer = false;
  for (const sel of [sizeSel, standardSel, osSel, thresholdSel]) {
    sel?.addEventListener("pointerdown", () => {
      pickedWithPointer = true;
    });
    sel?.addEventListener("keydown", () => {
      pickedWithPointer = false;
    });
    sel?.addEventListener("change", () => {
      if (sel !== thresholdSel) changeLayout();
      if (pickedWithPointer) resume();
    });
  }

  const touchHint = get("data-touch-hint");
  if (touchHint)
    touchHint.hidden = !window.matchMedia("(hover: none) and (pointer: coarse)").matches;

  build();
  renderAll();
  if (typeof ResizeObserver !== "undefined") {
    let lastWidth = board.clientWidth;
    new ResizeObserver(() => {
      if (board.clientWidth === lastWidth) return;
      lastWidth = board.clientWidth;
      arrange();
    }).observe(board);
  } else {
    window.addEventListener("resize", arrange);
  }
  // Web fonts can arrive after the first fit and widen the labels.
  document.fonts?.ready.then(arrange).catch(() => {});
}
