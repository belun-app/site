import {
  OPTIONAL_BOTS,
  ROBOTS_PRESETS,
  type RobotsGroupInput,
  type RobotsIssue,
  type RobotsTxtInput,
  TEST_AGENTS,
  generateRobotsTxt,
  testRobotsUrl,
} from "@belun/tool-engines/seo/robots-txt-generator";
import { copyWithFeedback } from "../../lib/copy";
import { bindArrowStep, formatInt, pageLang } from "../../lib/num";
import { plural } from "../../lib/plural";

type Preset = (typeof ROBOTS_PRESETS)[keyof typeof ROBOTS_PRESETS];

export function mount(container: HTMLElement): void {
  const field = (attr: string) =>
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[${attr}]`,
    );

  const presetEl = field("data-preset");
  const disallowEl = field("data-disallow");
  const allowEl = field("data-allow");
  const crawlDelayEl = field("data-crawl-delay");
  const sitemapsEl = field("data-sitemaps");
  const cleanParamEl = field("data-clean-param");
  const testUrlEl = field("data-test-url");
  const aiEl = container.querySelector<HTMLInputElement>("[data-block-ai]");
  const botsWrap = container.querySelector<HTMLElement>("[data-bots]");
  const output = container.querySelector<HTMLElement>("[data-output]");
  const issuesEl = container.querySelector<HTMLElement>("[data-issues]");
  const statsEl = container.querySelector<HTMLElement>("[data-stats]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const downloadBtn = container.querySelector<HTMLAnchorElement>("[data-download]");
  const customFields = container.querySelector<HTMLElement>("[data-custom-fields]");
  const groupsWrap = container.querySelector<HTMLElement>("[data-groups]");
  const groupTemplate = container.querySelector<HTMLTemplateElement>("[data-group-template]");
  const addGroupBtn = container.querySelector<HTMLButtonElement>("[data-add-group]");
  const testResults = container.querySelector<HTMLElement>("[data-test-results]");

  if (!output) return;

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

  let downloadUrl: string | null = null;

  // Build the "block these crawlers" checkbox row from the engine's list so the
  // page markup and the engine can never drift apart.
  if (botsWrap) {
    for (const bot of OPTIONAL_BOTS) {
      const label = document.createElement("label");
      label.className =
        "inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-sm cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = bot;
      box.className = "accent-zinc-900 dark:accent-zinc-100";
      const span = document.createElement("span");
      span.className = "font-mono text-xs";
      span.textContent = bot;
      label.append(box, span);
      botsWrap.append(label);
    }
  }

  function selectedBots(): string[] {
    if (!botsWrap) return [];
    return Array.from(botsWrap.querySelectorAll<HTMLInputElement>("input:checked")).map(
      (box) => box.value,
    );
  }

  function groups(): RobotsGroupInput[] {
    if (!groupsWrap) return [];
    return Array.from(groupsWrap.querySelectorAll<HTMLElement>("[data-group]")).map((el) => ({
      agent: el.querySelector<HTMLInputElement>("[data-group-agent]")?.value ?? "",
      disallow: el.querySelector<HTMLTextAreaElement>("[data-group-disallow]")?.value ?? "",
      allow: el.querySelector<HTMLTextAreaElement>("[data-group-allow]")?.value ?? "",
      inherit: el.querySelector<HTMLInputElement>("[data-group-inherit]")?.checked ?? true,
    }));
  }

  function addGroup() {
    if (!groupsWrap || !groupTemplate) return;
    const fragment = groupTemplate.content.cloneNode(true) as DocumentFragment;
    const group = fragment.querySelector<HTMLElement>("[data-group]");
    if (!group) return;
    group.querySelector("[data-group-remove]")?.addEventListener("click", () => {
      group.remove();
      update();
      addGroupBtn?.focus();
    });
    groupsWrap.append(group);
    group.querySelector<HTMLInputElement>("[data-group-agent]")?.focus();
    update();
  }

  function describe(issue: RobotsIssue): string {
    const template = issueText[issue.code];
    if (!template) return issue.message;
    return issue.value ? template.replace("{value}", issue.value) : template;
  }

  function renderIssues(issues: RobotsIssue[]) {
    if (!issuesEl) return;
    issuesEl.textContent = "";
    if (issues.length === 0) {
      issuesEl.classList.add("hidden");
      return;
    }
    issuesEl.classList.remove("hidden");
    for (const issue of issues) {
      const row = document.createElement("div");
      const tone =
        issue.level === "error"
          ? "border-red-300 dark:border-red-800 text-red-700 dark:text-red-400"
          : "border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-500";
      row.className = `rounded-lg border px-3 py-2 text-sm ${tone}`;
      row.dataset.issue = issue.code;
      row.textContent = describe(issue);
      issuesEl.append(row);
    }
  }

  function renderTest(content: string, extraAgents: string[]) {
    if (!testResults) return;
    testResults.textContent = "";
    const result = testRobotsUrl(content, testUrlEl?.value ?? "", [...TEST_AGENTS, ...extraAgents]);
    if (!result) {
      testResults.classList.add("hidden");
      return;
    }
    testResults.classList.remove("hidden");
    for (const verdict of result.verdicts) {
      const row = document.createElement("li");
      row.className = "flex flex-wrap items-baseline gap-x-2";
      row.dataset.agent = verdict.agent;
      row.dataset.allowed = String(verdict.allowed);
      const agent = document.createElement("span");
      agent.className = "font-mono text-xs w-36 shrink-0";
      agent.textContent = verdict.agent;
      const state = document.createElement("strong");
      state.className = verdict.allowed
        ? "text-emerald-700 dark:text-emerald-400"
        : "text-red-700 dark:text-red-400";
      state.textContent = verdict.allowed
        ? (labels.allowed ?? "allowed")
        : (labels.blocked ?? "blocked");
      const rule = document.createElement("span");
      rule.className = "text-zinc-500 font-mono text-xs";
      rule.textContent = verdict.rule ?? labels.noRule ?? "no rule matches";
      row.append(agent, state, rule);
      testResults.append(row);
    }
  }

  function currentPreset(): Preset {
    const id = (presetEl?.value ?? "custom") as keyof typeof ROBOTS_PRESETS;
    return ROBOTS_PRESETS[id] ?? ROBOTS_PRESETS.custom;
  }

  function update() {
    const preset = currentPreset();
    customFields?.classList.toggle("hidden", preset.mode !== "custom");

    const extraGroups = groups();
    const values: RobotsTxtInput = {
      mode: preset.mode,
      disallow: disallowEl?.value ?? "",
      allow: allowEl?.value ?? "",
      crawlDelay: crawlDelayEl?.value ?? "",
      lang: pageLang(),
      blockAiCrawlers: aiEl?.checked ?? false,
      blockedBots: selectedBots(),
      sitemaps: sitemapsEl?.value ?? "",
      cleanParam: cleanParamEl?.value ?? "",
      groups: extraGroups,
      aiComment: labels.aiComment,
      blockedComment: labels.blockedComment,
    };

    const result = generateRobotsTxt(values);
    if (output) output.textContent = result.content;
    renderIssues(result.issues);
    renderTest(
      result.content,
      extraGroups.flatMap((g) => g.agent.split(/[\r\n,]+/).map((a) => a.trim())),
    );

    if (statsEl) {
      const count = (n: number, forms: string | undefined, one: string, many: string) =>
        `${formatInt(n)} ${plural(n, forms) || (n === 1 ? one : many)}`;
      statsEl.textContent = [
        count(
          result.groupCount,
          labels.groupForms,
          labels.group ?? "group",
          labels.groups ?? "groups",
        ),
        count(result.ruleCount, labels.ruleForms, labels.rule ?? "rule", labels.rules ?? "rules"),
        count(
          result.sitemapCount,
          labels.sitemapForms,
          labels.sitemap ?? "sitemap",
          labels.sitemaps ?? "sitemaps",
        ),
      ].join(" · ");
    }

    if (downloadBtn) {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(new Blob([result.content], { type: "text/plain" }));
      downloadBtn.href = downloadUrl;
      downloadBtn.download = "robots.txt";
    }
  }

  presetEl?.addEventListener("change", () => {
    const preset = currentPreset();
    if (disallowEl) disallowEl.value = preset.disallow;
    if (allowEl) allowEl.value = preset.allow;
    update();
  });

  for (const el of [disallowEl, allowEl, crawlDelayEl, sitemapsEl, cleanParamEl, testUrlEl]) {
    el?.addEventListener("input", update);
  }
  bindArrowStep(crawlDelayEl as HTMLInputElement | null, { min: 1 });
  aiEl?.addEventListener("change", update);
  botsWrap?.addEventListener("change", update);
  groupsWrap?.addEventListener("input", update);
  groupsWrap?.addEventListener("change", update);
  addGroupBtn?.addEventListener("click", addGroup);

  copyBtn?.addEventListener("click", async () => {
    const text = output?.textContent ?? "";
    if (!text.trim()) return;
    await copyWithFeedback(copyBtn, text, { copiedLabel: labels.copied });
  });

  update();
}
