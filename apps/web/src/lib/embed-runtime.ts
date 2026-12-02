/**
 * Browser side of the embed widgets (layouts/EmbedLayout.astro).
 *
 * - Every link opens in a new tab; nothing inside the widget navigates the
 *   host's page or the iframe away from the tool. An in-page anchor whose
 *   section is not in the widget opens that section of the full tool page.
 * - The widget posts its height to the parent page so the optional
 *   auto-height snippet can size the iframe. The message carries the height
 *   only, so `"*"` as the target origin leaks nothing.
 */
import { HEIGHT_MESSAGE } from "./embed-snippet.mjs";

/** True inside the widget page (EmbedLayout sets `data-embed` on <html>). */
export function isEmbed(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-embed");
}

/**
 * URL of the tool page on this origin, for share links: the full tool page
 * even when the tool runs inside the widget (whose own URL is /embed/…).
 */
export function toolPageUrl(): string {
  const full = isEmbed() ? document.documentElement.dataset.toolUrl : undefined;
  if (full) {
    try {
      return `${location.origin}${new URL(full).pathname}`;
    } catch {
      /* fall through to the page's own URL */
    }
  }
  return `${location.origin}${location.pathname}`;
}

function toNewTab(a: HTMLAnchorElement, toolUrl: string): void {
  if (a.hasAttribute("download")) return;
  const href = a.getAttribute("href") ?? "";
  if (!href || /^(blob:|data:|javascript:|mailto:|tel:)/i.test(href)) return;
  if (href.startsWith("#")) {
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      /* keep it as written */
    }
    if (!id || document.getElementById(id)) return; // an anchor inside the widget
    a.setAttribute("href", `${toolUrl}${href}`);
  }
  a.target = "_blank";
  const rel = new Set((a.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean));
  rel.add("noopener");
  a.setAttribute("rel", [...rel].join(" "));
}

function postHeight(): void {
  if (window.parent === window) return;
  let last = 0;
  let frame = 0;
  const send = () => {
    frame = 0;
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height <= 0 || height === last) return;
    last = height;
    try {
      window.parent.postMessage({ type: HEIGHT_MESSAGE, height }, "*");
    } catch {
      /* a parent that cannot receive messages: the fixed height stays */
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(send);
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(schedule).observe(document.body);
  window.addEventListener("load", schedule);
  schedule();
}

export function initEmbed(): void {
  const toolUrl = document.documentElement.dataset.toolUrl ?? "/";
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) toNewTab(a, toolUrl);
  // Links the tool adds later (results, history) are fixed at click time.
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (a instanceof HTMLAnchorElement) toNewTab(a, toolUrl);
    },
    true,
  );
  postHeight();
}
