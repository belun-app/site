import type { SerpDevice, SerpWarning } from "@belun/tool-engines/seo/serp-snippet-preview";
import { previewSerpSnippet } from "@belun/tool-engines/seo/serp-snippet-preview";
import { copyWithFeedback } from "../../lib/copy";

type Labels = Record<SerpWarning, string> & {
  /** Copy-button confirmation; from the page (data-labels). */
  copied?: string;
  copy: string;
  allGood: string;
  emptyUrl: string;
  emptyTitle: string;
  emptyDescription: string;
  pixels: string;
  chars: string;
  keywordFound: string;
  keywordMissing: string;
};

const DEFAULT_LABELS: Labels = {
  "title-empty": "Add a title — without one Google invents its own from the page.",
  "title-long": "Title is cut off in search results. Move the important words to the front.",
  "title-short": "Title is short. You have room for another qualifier or the brand name.",
  "title-uppercase": "Title is almost all capitals. Google often rewrites shouty titles.",
  "title-repeats": "A word repeats three or more times — that reads as keyword stuffing.",
  "description-empty": "No description, so Google will pull a sentence off the page instead.",
  "description-long": "Description is cut off. Put the hook in the first line.",
  "description-short": "Description is short — you are leaving snippet space unused.",
  "description-repeats-title": "Description just repeats the title. Say something new.",
  "url-invalid": "That URL will not parse. Include the domain, e.g. example.com/page.",
  "url-insecure": "URL is http://, not https://. Chrome flags it and Google prefers HTTPS.",
  "url-underscores": "Underscores in the path — Google treats hyphens as word separators.",
  "url-uppercase": "Uppercase letters in the path can create duplicate URLs on some servers.",
  "url-deep": "The path is four levels deep; Google shortens long breadcrumbs.",
  "keyword-missing-title": "Focus keyword is missing from the title.",
  "keyword-missing-description": "Focus keyword is missing from the description.",
  copy: "Copy snippet",
  allGood: "No issues found. This snippet fits on both desktop and mobile.",
  emptyUrl: "example.com",
  emptyTitle: "Your page title will appear here",
  emptyDescription: "Your meta description will appear here, exactly as Google would render it.",
  pixels: "px",
  chars: "chars",
  keywordFound: "found",
  keywordMissing: "missing",
};

export function mount(container: HTMLElement): void {
  const titleInput = container.querySelector<HTMLInputElement>("[data-title]");
  const descInput = container.querySelector<HTMLTextAreaElement>("[data-description]");
  const urlInput = container.querySelector<HTMLInputElement>("[data-url]");
  const keywordInput = container.querySelector<HTMLInputElement>("[data-keyword]");
  if (!titleInput || !descInput) return;

  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const deviceBtns = [...container.querySelectorAll<HTMLButtonElement>("[data-device]")];

  const out = {
    title: container.querySelector<HTMLElement>("[data-out-title]"),
    description: container.querySelector<HTMLElement>("[data-out-description]"),
    breadcrumb: container.querySelector<HTMLElement>("[data-out-breadcrumb]"),
    titlePx: container.querySelector<HTMLElement>("[data-title-px]"),
    titleChars: container.querySelector<HTMLElement>("[data-title-chars]"),
    titleBar: container.querySelector<HTMLElement>("[data-title-bar]"),
    descPx: container.querySelector<HTMLElement>("[data-desc-px]"),
    descChars: container.querySelector<HTMLElement>("[data-desc-chars]"),
    descBar: container.querySelector<HTMLElement>("[data-desc-bar]"),
    score: container.querySelector<HTMLElement>("[data-score]"),
    scoreBar: container.querySelector<HTMLElement>("[data-score-bar]"),
    issues: container.querySelector<HTMLElement>("[data-issues]"),
    keywordCard: container.querySelector<HTMLElement>("[data-keyword-card]"),
    keywordTitle: container.querySelector<HTMLElement>("[data-keyword-title]"),
    keywordDesc: container.querySelector<HTMLElement>("[data-keyword-desc]"),
    keywordUrl: container.querySelector<HTMLElement>("[data-keyword-url]"),
    preview: container.querySelector<HTMLElement>("[data-preview]"),
  };

  let labels = DEFAULT_LABELS;
  const raw = container.getAttribute("data-labels");
  if (raw) {
    try {
      labels = { ...DEFAULT_LABELS, ...(JSON.parse(raw) as Partial<Labels>) };
    } catch {
      labels = DEFAULT_LABELS;
    }
  }

  let device: SerpDevice = "desktop";

  const ACTIVE_TAB = "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900";
  const IDLE_TAB = "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300";

  const OK = "bg-emerald-500";
  const WARN = "bg-amber-500";
  const BAD = "bg-red-500";

  function paintDeviceTabs() {
    for (const btn of deviceBtns) {
      const on = btn.dataset.device === device;
      btn.className = `px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
        on ? ACTIVE_TAB : IDLE_TAB
      }`;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function paintBar(bar: HTMLElement | null, percent: number, status: string) {
    if (!bar) return;
    bar.style.width = `${Math.min(100, percent)}%`;
    const tone = status === "long" ? BAD : status === "short" || status === "empty" ? WARN : OK;
    bar.className = `h-full rounded-full transition-all ${tone}`;
  }

  function paintKeywordFlag(el: HTMLElement | null, hit: boolean) {
    if (!el) return;
    el.textContent = hit ? labels.keywordFound : labels.keywordMissing;
    el.className = `text-xs font-semibold ${
      hit ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
    }`;
  }

  function update() {
    const result = previewSerpSnippet({
      title: titleInput?.value ?? "",
      description: descInput?.value ?? "",
      url: urlInput?.value ?? "",
      keyword: keywordInput?.value ?? "",
      device,
    });

    if (out.preview) {
      out.preview.classList.toggle("max-w-[600px]", device === "desktop");
      out.preview.classList.toggle("max-w-[420px]", device === "mobile");
    }

    if (out.title) {
      const empty = result.title.status === "empty";
      out.title.textContent = empty ? labels.emptyTitle : result.title.display;
      out.title.classList.toggle("opacity-40", empty);
    }
    if (out.description) {
      const empty = result.description.status === "empty";
      out.description.textContent = empty ? labels.emptyDescription : result.description.display;
      out.description.classList.toggle("opacity-40", empty);
    }
    if (out.breadcrumb) {
      out.breadcrumb.textContent = result.url.breadcrumb || labels.emptyUrl;
    }

    if (out.titlePx) {
      out.titlePx.textContent = `${result.title.pixels} / ${result.title.maxPixels} ${labels.pixels}`;
    }
    if (out.titleChars) {
      out.titleChars.textContent = `${result.title.characters} ${labels.chars}`;
    }
    paintBar(out.titleBar, result.title.percent, result.title.status);

    if (out.descPx) {
      out.descPx.textContent = `${result.description.pixels} / ${result.description.maxPixels} ${labels.pixels}`;
    }
    if (out.descChars) {
      out.descChars.textContent = `${result.description.characters} ${labels.chars}`;
    }
    paintBar(out.descBar, result.description.percent, result.description.status);

    if (out.score) out.score.textContent = String(result.score);
    if (out.scoreBar) {
      out.scoreBar.style.width = `${result.score}%`;
      const tone = result.score >= 85 ? OK : result.score >= 60 ? WARN : BAD;
      out.scoreBar.className = `h-full rounded-full transition-all ${tone}`;
    }

    if (out.issues) {
      out.issues.textContent = "";
      if (result.warnings.length === 0) {
        const li = document.createElement("li");
        li.className = "text-emerald-600 dark:text-emerald-400";
        li.textContent = labels.allGood;
        out.issues.appendChild(li);
      } else {
        for (const code of result.warnings) {
          const li = document.createElement("li");
          li.className = "text-zinc-600 dark:text-zinc-300";
          li.textContent = labels[code];
          out.issues.appendChild(li);
        }
      }
    }

    if (out.keywordCard) {
      out.keywordCard.classList.toggle("hidden", result.keyword === null);
    }
    if (result.keyword) {
      paintKeywordFlag(out.keywordTitle, result.keyword.inTitle);
      paintKeywordFlag(out.keywordDesc, result.keyword.inDescription);
      paintKeywordFlag(out.keywordUrl, result.keyword.inUrl);
    }
  }

  for (const btn of deviceBtns) {
    btn.addEventListener("click", () => {
      device = btn.dataset.device === "mobile" ? "mobile" : "desktop";
      paintDeviceTabs();
      update();
    });
  }

  copyBtn?.addEventListener("click", async () => {
    const result = previewSerpSnippet({
      title: titleInput?.value ?? "",
      description: descInput?.value ?? "",
      url: urlInput?.value ?? "",
      device,
    });
    const text = [result.url.breadcrumb, result.title.display, result.description.display]
      .filter(Boolean)
      .join("\n");
    if (!text) return;
    await copyWithFeedback(copyBtn, text, { copiedLabel: labels.copied });
  });

  clearBtn?.addEventListener("click", () => {
    if (titleInput) titleInput.value = "";
    if (descInput) descInput.value = "";
    if (urlInput) urlInput.value = "";
    if (keywordInput) keywordInput.value = "";
    titleInput?.focus();
    update();
  });

  for (const el of [titleInput, descInput, urlInput, keywordInput]) {
    el?.addEventListener("input", update);
  }

  paintDeviceTabs();
  update();
}
