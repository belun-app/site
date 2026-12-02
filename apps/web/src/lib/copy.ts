/**
 * One "Copy" behaviour for every tool.
 *
 * - Clipboard API first, `document.execCommand("copy")` as a fallback (http,
 *   old Safari, embedded webviews, permission denied).
 * - A failure is shown on the button and announced, never swallowed.
 * - The button label is restored from the label captured before the first
 *   click, so double clicks never leave it stuck on "Copied!".
 * - Every result is announced through one shared `aria-live` region.
 * - Texts come from the page: `data-copied-label` / `data-copy-failed-label`
 *   on the button or any ancestor (usually the tool root). A per-call option
 *   wins over both.
 *
 * Usage:
 *   bindCopy(btn, () => output.value);
 *   // or inside an existing handler:
 *   await copyWithFeedback(btn, text);
 *   // custom copy (images, rich text): run it, then
 *   showCopyResult(btn, ok);
 */

export interface CopyLabels {
  copied: string;
  failed: string;
}

export interface CopyFeedbackOptions {
  /** Overrides `data-copied-label`. */
  copiedLabel?: string;
  /** Overrides `data-copy-failed-label`. */
  failedLabel?: string;
  /**
   * Element whose text changes. Default: `[data-copy-label]` inside the button
   * (keeps icons intact), else the button itself.
   */
  target?: HTMLElement | null;
  /** How long the "copied" label stays, ms. Failures stay twice as long. */
  duration?: number;
  /** Change the button label (default true). Set false to only announce. */
  relabel?: boolean;
}

// Only used when a page forgot its data-* labels; the page texts win.
const FALLBACK: Record<"en" | "ru", CopyLabels> = {
  en: { copied: "Copied", failed: "Copy failed. Select the text and press Ctrl+C" },
  ru: { copied: "Скопировано", failed: "Не удалось скопировать. Выделите текст и нажмите Ctrl+C" },
};

function pageLang(): "en" | "ru" {
  return document.documentElement.lang.toLowerCase().startsWith("ru") ? "ru" : "en";
}

/** Labels for an element: its own data-*, then the nearest ancestor's, then the page language. */
export function copyLabels(el?: Element | null): CopyLabels {
  const fb = FALLBACK[pageLang()];
  const copiedHost = el?.closest<HTMLElement>("[data-copied-label]");
  const failedHost = el?.closest<HTMLElement>("[data-copy-failed-label]");
  return {
    copied: copiedHost?.dataset.copiedLabel || fb.copied,
    failed: failedHost?.dataset.copyFailedLabel || fb.failed,
  };
}

function legacyCopy(text: string): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  const active = document.activeElement as HTMLElement | null;
  const selection = document.getSelection();
  const ranges: Range[] = [];
  if (selection)
    for (let i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i));

  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.setAttribute("aria-hidden", "true");
  ta.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(ta);
  ta.focus({ preventScroll: true });
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();

  if (selection) {
    selection.removeAllRanges();
    for (const r of ranges) selection.addRange(r);
  }
  active?.focus?.({ preventScroll: true });
  return ok;
}

/** Copies plain text. Resolves to false (never throws) when every method fails. */
export async function copyText(text: string): Promise<boolean> {
  const clip = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (clip && typeof clip.writeText === "function") {
    try {
      await clip.writeText(text);
      return true;
    } catch {
      // Permission denied, document not focused, insecure context: try the old way.
    }
  }
  return legacyCopy(text);
}

let liveRegion: HTMLElement | null = null;

/** Announces a short message to screen readers through one shared polite live region. */
export function announce(message: string): void {
  if (typeof document === "undefined" || !document.body) return;
  if (!liveRegion || !liveRegion.isConnected) {
    liveRegion = document.createElement("div");
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    liveRegion.dataset.copyAnnouncer = "";
    liveRegion.style.cssText =
      "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";
    document.body.appendChild(liveRegion);
  }
  const region = liveRegion;
  // Clear first so the same message twice in a row is announced again.
  region.textContent = "";
  setTimeout(() => {
    region.textContent = message;
  }, 50);
}

interface FlashState {
  html: string;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const flashing = new WeakMap<HTMLElement, FlashState>();

/**
 * Shows the result of a copy on the button (and announces it). Safe to call
 * repeatedly: the original label is captured once and restored once.
 */
export function showCopyResult(
  btn: HTMLElement,
  ok: boolean,
  options: CopyFeedbackOptions = {},
): void {
  const labels = copyLabels(btn);
  const message = ok
    ? (options.copiedLabel ?? labels.copied)
    : (options.failedLabel ?? labels.failed);
  // A button that is (or sits in) a live region announces its own new label;
  // announcing it again from the shared region would read it twice.
  const relabel = options.relabel !== false;
  if (!relabel || !btn.closest("[aria-live]")) announce(message);
  if (!relabel) return;

  const target = options.target ?? btn.querySelector<HTMLElement>("[data-copy-label]") ?? btn;
  let state = flashing.get(target);
  if (state) {
    clearTimeout(state.timer);
  } else {
    state = { html: target.innerHTML, timer: undefined };
    flashing.set(target, state);
  }
  target.textContent = message;
  btn.dataset.copyState = ok ? "copied" : "failed";
  const duration = (options.duration ?? 1500) * (ok ? 1 : 2);
  const current = state;
  current.timer = setTimeout(() => {
    target.innerHTML = current.html;
    flashing.delete(target);
    delete btn.dataset.copyState;
  }, duration);
}

/** Copies `text` and shows the result on `btn`. Resolves to whether it worked. */
export async function copyWithFeedback(
  btn: HTMLElement,
  text: string,
  options: CopyFeedbackOptions = {},
): Promise<boolean> {
  const ok = await copyText(text);
  showCopyResult(btn, ok, options);
  return ok;
}

/**
 * Wires a copy button. `getText` returning "" / null / undefined does nothing
 * (nothing to copy yet).
 */
export function bindCopy(
  btn: HTMLElement | null | undefined,
  getText: () => string | null | undefined,
  options: CopyFeedbackOptions = {},
): void {
  if (!btn) return;
  btn.addEventListener("click", () => {
    const text = getText();
    if (!text) return;
    void copyWithFeedback(btn, text, options);
  });
}
