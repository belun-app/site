import {
  type ThumbnailFormat,
  type ThumbnailVariant,
  buildThumbnailSet,
} from "@belun/tool-engines/media/youtube-thumbnail-downloader";
import { copyWithFeedback } from "../../lib/copy";

const DEFAULT_LABELS = {
  idle: "Paste a YouTube link above to see every thumbnail it has.",
  found: "Video ID {id} — checking which sizes exist…",
  ready: "{n} of {total} sizes available for {id}.",
  errorNoId:
    "That does not look like a YouTube link. Paste a watch, youtu.be, Shorts or embed URL.",
  errorBadId: "The link contains something in place of a video ID — IDs are exactly 11 characters.",
  errorPlaylist: "That is a playlist link. Open one video from it and paste that URL instead.",
  errorChannel: "That is a channel link, not a video. Open a video and paste its URL.",
  checking: "Checking…",
  available: "{w}×{h}",
  missing: "Not uploaded at this size",
  download: "Download",
  copy: "Copy URL",
  copied: undefined as string | undefined,
  open: "Open",
  saving: "Saving…",
  blocked: "Opened in a new tab — right-click the image and choose Save image as.",
  saved: "Saved {name}",
  copiedAll: "Copied {n} URLs",
  frameNote: "Storyboard frame",
  sizes: {} as Record<string, string>,
};

type Labels = typeof DEFAULT_LABELS;

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

interface Card {
  variant: ThumbnailVariant;
  root: HTMLElement;
  img: HTMLImageElement;
  meta: HTMLElement;
  actions: HTMLElement;
  /** undefined while the image is still loading. */
  available?: boolean;
}

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>("[data-url-input]");
  const grid = container.querySelector<HTMLElement>("[data-grid]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  if (!input || !grid || !status) return;

  const labels: Labels = {
    ...DEFAULT_LABELS,
    ...JSON.parse(container.dataset.labels ?? "{}"),
  };
  const sizeLabels = labels.sizes ?? {};

  const formatSelect = container.querySelector<HTMLSelectElement>("[data-format]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const copyAllBtn = container.querySelector<HTMLButtonElement>("[data-btn-copy-all]");
  const videoBox = container.querySelector<HTMLElement>("[data-video-box]");
  const idOut = container.querySelector<HTMLElement>("[data-video-id]");
  const watchLink = container.querySelector<HTMLAnchorElement>("[data-watch-link]");
  const demoButtons = container.querySelectorAll<HTMLButtonElement>("[data-demo]");

  let cards: Card[] = [];
  let renderToken = 0;

  function say(text: string) {
    status.textContent = text;
  }

  function summarise(id: string, total: number) {
    const resolved = cards.filter((c) => c.available !== undefined).length;
    if (resolved < total) return;
    const n = cards.filter((c) => c.available).length;
    say(fill(labels.ready, { n, total, id }));
  }

  function button(text: string, variantStyle: "solid" | "ghost"): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = text;
    el.className =
      variantStyle === "solid"
        ? "px-4 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-300 transition-colors disabled:opacity-50"
        : "px-4 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50";
    return el;
  }

  /**
   * i.ytimg.com answers with a permissive CORS header today, which lets the blob be
   * built in the page and handed to a download attribute. If that ever changes, or the
   * network call fails, the image is opened in a new tab so the save is one right-click
   * away rather than a dead end.
   */
  async function save(variant: ThumbnailVariant, btn: HTMLButtonElement) {
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = labels.saving;
    try {
      const response = await fetch(variant.url, { mode: "cors", cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = variant.filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      say(fill(labels.saved, { name: variant.filename }));
    } catch {
      window.open(variant.url, "_blank", "noopener");
      say(labels.blocked);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  }

  function copy(text: string, btn: HTMLButtonElement): Promise<boolean> {
    return copyWithFeedback(btn, text, { copiedLabel: labels.copied, duration: 1400 });
  }

  function buildCard(variant: ThumbnailVariant, token: number, total: number, id: string): Card {
    const root = document.createElement("div");
    root.className =
      "rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col";
    root.dataset.state = "checking";

    const frame = document.createElement("div");
    frame.className =
      "relative aspect-video bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center";

    const img = document.createElement("img");
    img.className = "w-full h-full object-cover";
    img.alt = `${sizeLabels[variant.key] ?? variant.file} YouTube thumbnail for video ${id}`;
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    frame.appendChild(img);

    const body = document.createElement("div");
    body.className = "p-4 space-y-2 flex-1 flex flex-col";

    const title = document.createElement("p");
    title.className = "text-sm font-medium text-zinc-900 dark:text-zinc-100";
    title.textContent = sizeLabels[variant.key] ?? variant.file;

    const meta = document.createElement("p");
    meta.className = "text-xs text-zinc-500 dark:text-zinc-400 tabular-nums";
    meta.textContent = labels.checking;

    const file = document.createElement("p");
    file.className = "text-xs font-mono text-zinc-400 dark:text-zinc-500 break-all";
    file.textContent = variant.filename;

    const actions = document.createElement("div");
    actions.className = "flex flex-wrap gap-2 pt-1 mt-auto";

    body.append(title, meta, file, actions);
    root.append(frame, body);

    const card: Card = { variant, root, img, meta, actions };

    img.addEventListener("load", () => {
      if (token !== renderToken) return;
      // A 120×90 answer for a size that should be larger is YouTube's grey placeholder.
      const placeholder = img.naturalWidth <= 120 && variant.width > 120;
      card.available = !placeholder;
      if (placeholder) {
        markMissing(card);
      } else {
        markAvailable(card, img.naturalWidth, img.naturalHeight);
      }
      summarise(id, total);
    });

    img.addEventListener("error", () => {
      if (token !== renderToken) return;
      card.available = false;
      markMissing(card);
      summarise(id, total);
    });

    img.src = variant.url;
    return card;
  }

  function markAvailable(card: Card, w: number, h: number) {
    card.root.dataset.state = "ok";
    card.meta.textContent = fill(labels.available, { w, h });
    if (card.variant.frame) {
      card.meta.textContent = `${card.meta.textContent} · ${labels.frameNote}`;
    }
    card.actions.textContent = "";

    const dl = button(labels.download, "solid");
    dl.addEventListener("click", () => void save(card.variant, dl));

    const cp = button(labels.copy, "ghost");
    cp.addEventListener("click", () => void copy(card.variant.url, cp));

    const open = document.createElement("a");
    open.href = card.variant.url;
    open.target = "_blank";
    open.rel = "noopener nofollow";
    open.textContent = labels.open;
    open.className =
      "px-4 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";

    card.actions.append(dl, cp, open);
  }

  function markMissing(card: Card) {
    card.root.dataset.state = "missing";
    card.root.classList.add("opacity-55");
    card.img.remove();
    card.meta.textContent = labels.missing;
    card.actions.textContent = "";
  }

  function render() {
    const format = (formatSelect?.value ?? "jpg") as ThumbnailFormat;
    const set = buildThumbnailSet(input.value, format);
    renderToken += 1;
    const token = renderToken;
    grid.textContent = "";
    cards = [];

    if (!set.parsed.id) {
      videoBox?.classList.add("hidden");
      if (copyAllBtn) copyAllBtn.disabled = true;
      const error = set.parsed.error;
      say(
        error === "empty" || !error
          ? labels.idle
          : error === "playlist"
            ? labels.errorPlaylist
            : error === "channel"
              ? labels.errorChannel
              : error === "bad-id"
                ? labels.errorBadId
                : labels.errorNoId,
      );
      return;
    }

    videoBox?.classList.remove("hidden");
    if (idOut) idOut.textContent = set.parsed.id;
    if (watchLink) {
      watchLink.href = set.watchUrl;
      watchLink.textContent = set.shortUrl;
    }
    if (copyAllBtn) copyAllBtn.disabled = false;

    say(fill(labels.found, { id: set.parsed.id }));

    const fragment = document.createDocumentFragment();
    for (const variant of set.variants) {
      const card = buildCard(variant, token, set.variants.length, set.parsed.id);
      cards.push(card);
      fragment.appendChild(card.root);
    }
    grid.appendChild(fragment);
  }

  input.addEventListener("input", render);
  input.addEventListener("change", render);
  formatSelect?.addEventListener("change", render);

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    input.focus();
    render();
  });

  copyAllBtn?.addEventListener("click", () => {
    const urls = cards
      .filter((c) => c.available !== false)
      .map((c) => c.variant.url)
      .join("\n");
    if (!urls) return;
    void copy(urls, copyAllBtn).then((ok) => {
      if (ok) say(fill(labels.copiedAll, { n: urls.split("\n").length }));
    });
  });

  for (const demo of demoButtons) {
    demo.addEventListener("click", () => {
      input.value = demo.dataset.demo ?? "";
      render();
    });
  }

  render();
}
