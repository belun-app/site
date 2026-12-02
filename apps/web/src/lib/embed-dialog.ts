/**
 * The "Embed" dialog on a tool page (components/EmbedButton.astro).
 *
 * Native <dialog> opened with showModal(): the rest of the page is inert, Esc
 * closes it, and focus is kept inside (Tab wraps) and returned to the button on
 * close. The preview iframe only loads when the dialog opens, so the tool page
 * itself pays nothing for it. `#embed` in the URL opens the dialog.
 */
import { bindCopy } from "./copy";
import {
  HEIGHT_MESSAGE,
  buildSnippet,
  clampHeight,
  embedParams,
  embedPath,
  normalizeTheme,
  normalizeWidth,
} from "./embed-snippet.mjs";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

function setup(root: HTMLElement): void {
  const openBtn = root.querySelector<HTMLButtonElement>("[data-embed-open]");
  const template = root.querySelector<HTMLTemplateElement>("template[data-embed-template]");
  if (!openBtn || !template) return;
  const d = root.dataset;
  const tool = {
    lang: d.lang ?? "en",
    category: d.category ?? "",
    slug: d.slug ?? "",
    name: d.name ?? "",
  };
  const defaultHeight = clampHeight(d.height, 480);
  const allow = (d.allow ?? "").split(",").filter(Boolean);

  let ui: { dialog: HTMLDialogElement; update: () => void } | null = null;

  function build(): typeof ui {
    const frag = template?.content.cloneNode(true) as DocumentFragment | undefined;
    const dlg = frag?.querySelector<HTMLDialogElement>("dialog[data-embed-dialog]");
    if (!frag || !dlg) return null;
    document.body.appendChild(frag);

    const q = <T extends Element>(sel: string) => dlg.querySelector<T>(sel);
    const preview = q<HTMLIFrameElement>("[data-embed-preview]");
    const theme = q<HTMLSelectElement>("[data-embed-theme]");
    const width = q<HTMLSelectElement>("[data-embed-width]");
    const height = q<HTMLInputElement>("[data-embed-height]");
    const auto = q<HTMLInputElement>("[data-embed-auto]");
    const compact = q<HTMLInputElement>("[data-embed-compact]");
    const code = q<HTMLTextAreaElement>("[data-embed-code]");
    const copy = q<HTMLButtonElement>("[data-embed-copy]");

    let lastSrc = "";
    let heightTyped = false;
    height?.addEventListener("input", () => {
      heightTyped = true;
    });
    const update = () => {
      // A tool may carry its own state into the widget: `data-embed-query` on its root,
      // with `data-embed-height` when that view has another height (spin-the-wheel).
      const own = document.getElementById(tool.slug)?.dataset;
      const query = own?.embedQuery ?? "";
      if (height && !heightTyped) {
        height.value = String(clampHeight(own?.embedHeight, defaultHeight));
      }
      const opts = {
        ...tool,
        query,
        theme: normalizeTheme(theme?.value),
        compact: compact?.checked ?? false,
        width: normalizeWidth(width?.value),
        height: clampHeight(height?.value, defaultHeight),
        autoHeight: auto?.checked ?? false,
      };
      if (code) code.value = buildSnippet({ ...opts, defaultHeight, allow });
      if (!preview) return;
      // Same options as the snippet, but a same-origin URL so the preview also
      // works on a local build.
      const src = `${embedPath(tool)}?${embedParams(opts)}`;
      // Frame permissions are fixed when navigation starts, so set allow first.
      if (allow.length) preview.setAttribute("allow", allow.join("; "));
      if (src !== lastSrc && dlg.open) {
        lastSrc = src;
        preview.src = src;
      }
      preview.style.width = opts.width === "100%" ? "100%" : `${opts.width}px`;
      preview.style.maxWidth = opts.width === "100%" ? "640px" : "none";
      if (!opts.autoHeight) preview.style.height = `${opts.height}px`;
    };
    for (const el of [theme, width, height, auto, compact]) {
      el?.addEventListener("input", update);
      el?.addEventListener("change", update);
    }
    // Auto-height in the preview: the same message the snippet's script handles.
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.source !== preview?.contentWindow) return;
      const data = e.data as { type?: unknown; height?: unknown } | null;
      if (!data || data.type !== HEIGHT_MESSAGE || !auto?.checked || !preview) return;
      const h = Math.ceil(Number(data.height));
      if (h > 0 && h <= 4000) preview.style.height = `${h}px`;
    });
    auto?.addEventListener("change", () => {
      // The widget only posts on a change of its height: reload it to get one now.
      if (auto.checked && preview && lastSrc) preview.src = lastSrc;
    });
    code?.addEventListener("focus", () => code.select());
    bindCopy(copy, () => code?.value, {
      copiedLabel: d.copiedLabel,
      failedLabel: d.copyFailedLabel,
    });

    dlg.addEventListener("click", (e) => {
      // A click on the backdrop (outside the content box) closes the dialog.
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      const inside =
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dlg.close();
    });
    q<HTMLButtonElement>("[data-embed-close]")?.addEventListener("click", () => dlg.close());
    dlg.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const items = [...dlg.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
    dlg.addEventListener("close", () => {
      if (location.hash === "#embed")
        history.replaceState(history.state, "", `${location.pathname}${location.search}`);
      openBtn?.focus();
    });
    return { dialog: dlg, update };
  }

  function open(): void {
    ui ??= build();
    if (!ui || ui.dialog.open) return;
    const { dialog, update } = ui;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    update();
    dialog.querySelector<HTMLButtonElement>("[data-embed-close]")?.focus();
  }

  openBtn.addEventListener("click", open);
  const fromHash = () => {
    if (location.hash === "#embed") open();
  };
  window.addEventListener("hashchange", fromHash);
  fromHash();
}

export function initEmbedDialogs(): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-embed-root]")) setup(root);
}
