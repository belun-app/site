import {
  type ChangeFreq,
  type LastmodMode,
  type Partner,
  type PriorityMode,
  type SitemapFile,
  type SitemapInput,
  type SitemapIssue,
  type SitemapResult,
  type SlashMode,
  type SplitMode,
  generateSitemap,
} from "@belun/tool-engines/seo/xml-sitemap-generator";
import { bindCopy, copyWithFeedback } from "../../lib/copy";
import { bindArrowStep, formatInt, formatNumber, readNum } from "../../lib/num";
import { plural } from "../../lib/plural";
import { mountSources } from "./sources";

const PREVIEW_LIMIT = 400;

export function mount(container: HTMLElement): void {
  const field = (attr: string) =>
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[${attr}]`,
    );

  const urlsEl = field("data-urls");
  const baseEl = field("data-base");
  const lastmodModeEl = field("data-lastmod-mode");
  const lastmodValueEl = field("data-lastmod-value");
  const changefreqEl = field("data-changefreq");
  const priorityModeEl = field("data-priority-mode");
  const priorityValueEl = field("data-priority-value");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const issuesEl = container.querySelector<HTMLElement>("[data-issues]");
  const statsEl = container.querySelector<HTMLElement>("[data-stats]");
  const truncatedEl = container.querySelector<HTMLElement>("[data-truncated]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLAnchorElement>("[data-download]");
  const extraEl = container.querySelector<HTMLElement>("[data-extra-files]");
  // Optional controls: a page without them gets the plain generator.
  const excludeEl = field("data-exclude");
  const robotsEl = field("data-robots");
  const slashEl = field("data-slash");
  const splitEl = field("data-split");
  const fileNameEl = field("data-file-name");
  const localesEl = field("data-locales");
  const trackingEl = container.querySelector<HTMLInputElement>("[data-strip-tracking]");
  const httpsEl = container.querySelector<HTMLInputElement>("[data-force-https]");
  const formatButtons = container.querySelectorAll<HTMLButtonElement>("[data-format]");
  const zipBtn = container.querySelector<HTMLButtonElement>("[data-zip]");
  const robotsLineEl = container.querySelector<HTMLElement>("[data-robots-line]");

  if (!urlsEl || !output) return;

  let labels: Record<string, string> = {};
  let issueText: Record<string, string> = {};
  try {
    labels = JSON.parse(container.dataset.labels ?? "{}");
  } catch {
    labels = {};
  }
  try {
    issueText = JSON.parse(container.dataset.issueLabels ?? "{}");
  } catch {
    issueText = {};
  }

  // The engine the page checks next to Google.
  const partner: Partner = container.dataset.partner === "bing" ? "bing" : "yandex";
  const objectUrls: string[] = [];
  // The user's own calendar date: toISOString() would give UTC, which is tomorrow in the
  // evening in America and yesterday after midnight in Moscow.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  let lastResult: SitemapResult | null = null;

  if (lastmodValueEl && !lastmodValueEl.value) lastmodValueEl.value = today;

  function releaseUrls() {
    while (objectUrls.length > 0) {
      const url = objectUrls.pop();
      if (url) URL.revokeObjectURL(url);
    }
  }

  function makeUrl(content: string): string {
    const url = URL.createObjectURL(new Blob([content], { type: "application/xml" }));
    objectUrls.push(url);
    return url;
  }

  /** The fixed priority as the engine expects it; the field accepts "0,7" and "0.7". */
  function priorityString(): string {
    const n = readNum(priorityValueEl);
    return Number.isFinite(n) ? String(n) : (priorityValueEl?.value ?? "");
  }

  function describe(issue: SitemapIssue): string {
    const template = issueText[issue.code];
    if (!template) return issue.message;
    return template
      .replace("{value}", () => issue.value ?? "")
      .replace("{count}", formatInt(issue.count ?? 0));
  }

  function renderIssues(issues: SitemapIssue[]) {
    if (!issuesEl) return;
    issuesEl.textContent = "";
    if (issues.length === 0) {
      issuesEl.classList.add("hidden");
      return;
    }
    issuesEl.classList.remove("hidden");
    const tones = {
      error: "border-red-300 dark:border-red-800 text-red-700 dark:text-red-400",
      warning: "border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-500",
      info: "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400",
    };
    // What was done on request comes after what needs attention.
    const ordered = [
      ...issues.filter((issue) => issue.level !== "info"),
      ...issues.filter((issue) => issue.level === "info"),
    ];
    for (const issue of ordered) {
      const row = document.createElement("div");
      const tone = tones[issue.level];
      row.className = `rounded-lg border px-3 py-2 text-sm break-words ${tone}`;
      row.textContent = describe(issue);
      issuesEl.append(row);
    }
  }

  // A 50,000-URL sitemap would lock the page up if we painted all of it, so the
  // preview stops early while the download still carries every entry.
  function previewOf(content: string): { text: string; truncated: boolean } {
    let end = -1;
    for (let i = 0; i < PREVIEW_LIMIT; i++) {
      end = content.indexOf("\n", end + 1);
      if (end < 0) return { text: content, truncated: false };
    }
    if (end >= content.length - 1) return { text: content, truncated: false };
    return { text: `${content.slice(0, end)}\n…`, truncated: true };
  }

  function renderExtraFiles(files: SitemapFile[]) {
    if (!extraEl) return;
    extraEl.textContent = "";
    if (files.length <= 1) {
      extraEl.classList.add("hidden");
      return;
    }
    extraEl.classList.remove("hidden");
    for (const file of files.slice(1)) {
      const link = document.createElement("a");
      link.href = makeUrl(file.content);
      link.download = file.name;
      link.className =
        "inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-mono hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";
      link.textContent = file.name;
      extraEl.append(link);
    }
  }

  function update() {
    const lastmodMode = (lastmodModeEl?.value ?? "none") as LastmodMode;
    const priorityMode = (priorityModeEl?.value ?? "none") as PriorityMode;

    lastmodValueEl
      ?.closest("[data-lastmod-field]")
      ?.classList.toggle("hidden", lastmodMode !== "fixed");
    priorityValueEl
      ?.closest("[data-priority-field]")
      ?.classList.toggle("hidden", priorityMode !== "fixed");

    const values: SitemapInput = {
      urls: urlsEl?.value ?? "",
      baseUrl: baseEl?.value ?? "",
      lastmodMode,
      lastmodValue: lastmodValueEl?.value ?? "",
      changefreq: (changefreqEl?.value ?? "") as ChangeFreq | "",
      priorityMode,
      priorityValue: priorityString(),
      today,
      exclude: excludeEl?.value,
      robots: robotsEl?.value,
      partner,
      stripTracking: trackingEl?.checked,
      forceHttps: httpsEl?.checked,
      slash: (slashEl?.value || "keep") as SlashMode,
      split: (splitEl?.value || "limit") as SplitMode,
      fileName: fileNameEl?.value,
      locales: localesEl?.value,
    };

    const result = generateSitemap(values);
    // Same files as last time (a keystroke in a field that changes nothing in them):
    // keep the preview and the download links instead of rebuilding multi-megabyte blobs.
    const prev = lastResult;
    const sameFiles =
      prev !== null &&
      prev.files.length === result.files.length &&
      prev.files.every(
        (f, i) => f.name === result.files[i].name && f.content === result.files[i].content,
      );
    lastResult = result;
    if (!sameFiles) {
      releaseUrls();
      const preview = previewOf(result.content);
      if (output) output.textContent = preview.text;
      truncatedEl?.classList.toggle("hidden", !preview.truncated);
      renderExtraFiles(result.files);
    }
    renderIssues(result.issues);

    if (statsEl) {
      const kb = result.bytes / 1024;
      const size =
        kb >= 1024
          ? `${formatNumber(kb / 1024, { decimals: 1 })} ${labels.mb ?? "MB"}`
          : `${formatNumber(Math.max(kb, 0), { decimals: 1 })} ${labels.kb ?? "KB"}`;
      const urlWord =
        plural(result.urlCount, labels.urlForms) ||
        (result.urlCount === 1 ? (labels.url ?? "URL") : (labels.urls ?? "URLs"));
      const parts = [`${formatInt(result.urlCount)} ${urlWord}`, size];
      if (result.skippedCount > 0) {
        parts.push(`${formatInt(result.skippedCount)} ${labels.skipped ?? "skipped"}`);
      }
      statsEl.textContent = parts.join(" · ");
    }

    for (const button of formatButtons) button.disabled = result.files.length === 0;
    zipBtn?.classList.toggle("hidden", result.files.length < 2);
    if (robotsLineEl) {
      const root = result.entries[0]?.loc.match(/^https?:\/\/[^/]+/)?.[0] ?? "https://example.com";
      robotsLineEl.textContent = `Sitemap: ${root}/${result.files[0]?.name ?? "sitemap.xml"}`;
    }

    if (downloadBtn && !sameFiles) {
      const main = result.files[0];
      if (main) {
        downloadBtn.href = makeUrl(main.content);
        downloadBtn.download = main.name;
        downloadBtn.classList.remove("pointer-events-none", "opacity-50");
      } else {
        downloadBtn.removeAttribute("href");
        downloadBtn.classList.add("pointer-events-none", "opacity-50");
      }
    }
  }

  for (const el of [
    urlsEl,
    baseEl,
    lastmodValueEl,
    priorityValueEl,
    excludeEl,
    robotsEl,
    fileNameEl,
    localesEl,
  ]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(priorityValueEl as HTMLInputElement | null, { step: 0.1, min: 0, max: 1 });
  for (const el of [
    lastmodModeEl,
    changefreqEl,
    priorityModeEl,
    slashEl,
    splitEl,
    trackingEl,
    httpsEl,
  ]) {
    el?.addEventListener("change", update);
  }

  copyBtn?.addEventListener("click", async () => {
    // The last build already matches the fields: every change rebuilds it at once.
    const text = lastResult?.content ?? "";
    if (!text.trim()) return;
    await copyWithFeedback(copyBtn, text, { copiedLabel: labels.copied });
  });
  bindCopy(
    container.querySelector<HTMLButtonElement>("[data-robots-line-copy]"),
    () => robotsLineEl?.textContent,
  );

  mountSources({
    container,
    urlsEl: urlsEl as HTMLTextAreaElement,
    baseEl: baseEl as HTMLInputElement | null,
    today,
    partner,
    update,
    result: () => lastResult,
  });

  update();
}
