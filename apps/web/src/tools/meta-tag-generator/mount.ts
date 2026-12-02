import {
  type LengthStatus,
  type MetaTagInput,
  generateMetaTags,
} from "@belun/tool-engines/seo/meta-tag-generator";
import { copyWithFeedback } from "../../lib/copy";

const COUNT_OK = "text-emerald-600 dark:text-emerald-400";
const COUNT_WARN = "text-amber-600 dark:text-amber-400";
const COUNT_BAD = "text-red-600 dark:text-red-400";
const COUNT_NEUTRAL = "text-zinc-400 dark:text-zinc-500";

function countClass(status: LengthStatus): string {
  if (status === "ok") return COUNT_OK;
  if (status === "short") return COUNT_WARN;
  if (status === "long") return COUNT_BAD;
  return COUNT_NEUTRAL;
}

export function mount(container: HTMLElement): void {
  const field = (attr: string) =>
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[${attr}]`,
    );

  const inputs = {
    title: field("data-title"),
    description: field("data-description"),
    url: field("data-url"),
    siteName: field("data-site-name"),
    imageUrl: field("data-image"),
    twitterHandle: field("data-twitter"),
    ogType: field("data-og-type"),
    twitterCard: field("data-twitter-card"),
  };

  const output = container.querySelector<HTMLElement>("[data-output]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const titleCount = container.querySelector<HTMLElement>("[data-title-count]");
  const descCount = container.querySelector<HTMLElement>("[data-desc-count]");
  const serpTitle = container.querySelector<HTMLElement>("[data-serp-title]");
  const serpUrl = container.querySelector<HTMLElement>("[data-serp-url]");
  const serpDesc = container.querySelector<HTMLElement>("[data-serp-desc]");

  if (!output) return;

  const serpPlaceholders = {
    title: serpTitle?.textContent ?? "",
    url: serpUrl?.textContent ?? "",
    desc: serpDesc?.textContent ?? "",
  };

  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }

  function update() {
    const values: MetaTagInput = {
      title: inputs.title?.value ?? "",
      description: inputs.description?.value ?? "",
      url: inputs.url?.value ?? "",
      siteName: inputs.siteName?.value ?? "",
      imageUrl: inputs.imageUrl?.value ?? "",
      twitterHandle: inputs.twitterHandle?.value ?? "",
      ogType: inputs.ogType?.value ?? "website",
      twitterCard: inputs.twitterCard?.value ?? "summary_large_image",
    };
    const result = generateMetaTags(values);

    if (output) output.textContent = result.html || (labels.placeholder ?? "");

    if (titleCount) {
      titleCount.textContent = `${result.titleLength} / 60`;
      titleCount.className = `text-xs font-mono ${countClass(result.titleStatus)}`;
    }
    if (descCount) {
      descCount.textContent = `${result.descriptionLength} / 160`;
      descCount.className = `text-xs font-mono ${countClass(result.descriptionStatus)}`;
    }

    if (serpTitle) serpTitle.textContent = values.title.trim() || serpPlaceholders.title;
    if (serpUrl) serpUrl.textContent = values.url.trim() || serpPlaceholders.url;
    if (serpDesc) serpDesc.textContent = values.description.trim() || serpPlaceholders.desc;
  }

  for (const input of Object.values(inputs)) {
    input?.addEventListener("input", update);
    input?.addEventListener("change", update);
  }

  copyBtn?.addEventListener("click", async () => {
    const text = output?.textContent ?? "";
    if (!text || text === labels.placeholder) return;
    await copyWithFeedback(copyBtn, text, { copiedLabel: labels.copied });
  });

  update();
}
