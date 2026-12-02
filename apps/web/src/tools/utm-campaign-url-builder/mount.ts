import {
  UTM_FIELDS,
  type UtmCampaignUrlInput,
  type UtmField,
  type UtmOptions,
  buildUtmUrl,
  collectParams,
  decodeForm,
  encodeForm,
  findMacros,
  ga4Channel,
  isTemplateBase,
  lintUtmValues,
  utmQuery,
} from "@belun/tool-engines/seo/utm-campaign-url-builder";
import { announce, bindCopy, copyWithFeedback } from "../../lib/copy";
import { mountBulk } from "./bulk";
import { mountCheck } from "./check";
import { mountFolds } from "./folds";
import { mountQr } from "./qr";
import { mountSaved } from "./saved";
import { type Labels, fill, issueItem } from "./texts";

type FieldKey = keyof UtmCampaignUrlInput;

interface PresetData {
  values: Partial<Record<UtmField, string>>;
  paste: string;
  note: string;
  docs: string;
}

/** What the panels share: read and write the form, switch panels. */
export interface FormApi {
  labels: Labels;
  lang: "en" | "ru";
  read: () => UtmCampaignUrlInput;
  options: () => UtmOptions;
  /** Replaces the whole form. */
  load: (input: Partial<UtmCampaignUrlInput>, options?: UtmOptions) => void;
  show: (panel: string) => void;
  onChange: (fn: () => void) => void;
}

function readJson<T>(raw: string | undefined, fallback: T): T {
  try {
    return JSON.parse(raw ?? "") as T;
  } catch {
    return fallback;
  }
}

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement = HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`);
  const field = (attr: string) => $<HTMLInputElement>(attr);

  const inputs: Record<FieldKey, HTMLInputElement | null> = {
    baseUrl: field("data-url"),
    id: field("data-id"),
    source: field("data-source"),
    medium: field("data-medium"),
    campaign: field("data-campaign"),
    term: field("data-term"),
    content: field("data-content"),
    sourcePlatform: field("data-source-platform"),
    creativeFormat: field("data-creative-format"),
    marketingTactic: field("data-marketing-tactic"),
  };

  const output = $("data-output");
  const copyBtn = $<HTMLButtonElement>("data-copy");
  const status = $("data-status");
  const mediumHint = $("data-medium-hint");
  const more = $<HTMLDetailsElement>("data-more");
  const lowercase = $<HTMLInputElement>("data-lowercase");
  const spaces = $<HTMLSelectElement>("data-spaces");
  const checks = $("data-checks");
  const issuesList = $("data-issues");
  const fixAll = $<HTMLButtonElement>("data-fix-all");
  const suffixBlock = $("data-suffix-block");
  const suffixBox = $("data-suffix");
  const macroNote = $("data-macro-note");
  const templateBlock = $("data-template-block");
  const templateBox = $("data-template");
  const preset = $<HTMLSelectElement>("data-preset");
  const presetNote = $("data-preset-note");

  if (!output) return;

  const labels = readJson<Labels>(container.dataset.labels, {});
  const presets = readJson<Record<string, PresetData>>(container.dataset.presets, {});
  const lang = container.dataset.lang === "ru" ? "ru" : "en";

  let currentUrl = "";
  let currentSuffix = "";
  let currentTemplate = "";
  let checksKey = "";
  const listeners: Array<() => void> = [];

  const read = (): UtmCampaignUrlInput => ({
    baseUrl: inputs.baseUrl?.value ?? "",
    id: inputs.id?.value ?? "",
    source: inputs.source?.value ?? "",
    medium: inputs.medium?.value ?? "",
    campaign: inputs.campaign?.value ?? "",
    term: inputs.term?.value ?? "",
    content: inputs.content?.value ?? "",
    sourcePlatform: inputs.sourcePlatform?.value ?? "",
    creativeFormat: inputs.creativeFormat?.value ?? "",
    marketingTactic: inputs.marketingTactic?.value ?? "",
  });

  const options = (): UtmOptions => ({
    lowercase: !!lowercase?.checked,
    spaces: spaces?.value === "_" || spaces?.value === "-" ? spaces.value : "keep",
  });

  /** Sets fields without an update; opens the details block when one of them is in it. */
  function write(values: Partial<Record<FieldKey, string>>) {
    for (const [key, value] of Object.entries(values)) {
      const input = inputs[key as FieldKey];
      if (!input || value === undefined) continue;
      input.value = value;
      if (value && more && !more.open && more.contains(input)) more.open = true;
    }
  }

  /** Applies a fix given by parameter name (utm_medium → "social"). */
  function applyFix(fix: Record<string, string>) {
    for (const [name, value] of Object.entries(fix)) {
      const key = UTM_FIELDS.find(([, n]) => n === name)?.[0];
      if (key) write({ [key]: value });
    }
  }

  /**
   * Which GA4 channel the typed tags lead to (cpc is Paid Search from google but Paid Social from
   * vk.com); a warning when GA4 has no rule for them.
   */
  function showChannel(source: string, medium: string, campaign: string) {
    if (!mediumHint) return;
    const v = ga4Channel(source, medium, campaign);
    let text = "";
    if (v.kind === "channel") text = fill(labels.channel ?? "", { channel: v.channel });
    else if (v.kind === "paid") text = labels.paid ?? "";
    else if (v.kind === "unassigned" && !findMacros(medium).length)
      text = fill(labels.unassigned ?? "", { medium: medium.trim() });
    mediumHint.textContent = text;
    mediumHint.hidden = !text;
    const warn = v.kind === "unassigned";
    mediumHint.classList.toggle("text-amber-700", warn);
    mediumHint.classList.toggle("dark:text-amber-400", warn);
  }

  function showChecks(params: Array<[string, string]>, length: number) {
    if (!checks || !issuesList) return;
    const issues = lintUtmValues(params, length);
    // Rebuild only when something changed, so a screen reader is not told the same list twice.
    const key = JSON.stringify([params.length > 0, issues]);
    if (key === checksKey) return;
    checksKey = key;
    checks.hidden = params.length === 0;
    issuesList.replaceChildren(
      ...issues.map((issue) =>
        issueItem(labels, issue, (fix) => {
          applyFix(fix);
          update();
          (issuesList.querySelector<HTMLElement>("button") ?? copyBtn)?.focus();
        }),
      ),
    );
    if (params.length && !issues.length) {
      const li = document.createElement("li");
      li.className = "text-sm text-emerald-700 dark:text-emerald-400";
      li.textContent = labels.ok ?? "";
      issuesList.append(li);
    }
    if (fixAll) fixAll.hidden = issues.filter((i) => i.fix).length < 2;
  }

  function update() {
    if (!output) return;
    const values = read();
    const opts = options();
    const result = buildUtmUrl(values, opts);
    const params = collectParams(values, opts);
    currentUrl = result.url;
    currentSuffix = utmQuery(values, opts);

    if (result.isValid) {
      output.textContent = result.url;
      output.classList.remove("text-zinc-500", "dark:text-zinc-400");
    } else {
      output.textContent = values.baseUrl.trim()
        ? (labels.invalid ?? "")
        : (labels.placeholder ?? "");
      output.classList.add("text-zinc-500", "dark:text-zinc-400");
    }
    if (status) {
      status.textContent = result.isValid
        ? `${labels.params}: ${result.utmParamCount} · ${labels.length}: ${result.urlLength}`
        : "";
    }

    const get = (name: string) => params.find(([k]) => k === name)?.[1] ?? "";
    showChannel(get("utm_source"), get("utm_medium"), get("utm_campaign"));
    showChecks(params, result.urlLength);

    if (suffixBlock && suffixBox) {
      suffixBlock.hidden = !currentSuffix;
      suffixBox.textContent = currentSuffix;
    }
    if (macroNote) macroNote.hidden = !params.some(([, v]) => findMacros(v).length);
    const ads = /^(google|bing|microsoft)$/i.test(get("utm_source"));
    currentTemplate =
      ads && currentSuffix && !isTemplateBase(values.baseUrl) ? `{lpurl}?${currentSuffix}` : "";
    if (templateBlock && templateBox) {
      templateBlock.hidden = !currentTemplate || !params.some(([, v]) => findMacros(v).length);
      templateBox.textContent = currentTemplate;
    }
    for (const fn of listeners) fn();
  }

  /** Values that came from the address while it is being edited, so typing on updates them. */
  const adopted = new Map<UtmField, string>();

  /**
   * A link that is already tagged: its utm_* values move into the empty fields (the builder
   * replaces them in the URL anyway), so nothing is lost from the result while it is typed.
   */
  function adoptExistingTags() {
    const { existingUtm, isValid } = buildUtmUrl(read());
    // A half-typed address: keep what was adopted until it is an address again.
    if (!isValid && inputs.baseUrl?.value.trim()) return;
    const inUrl = new Map(existingUtm);
    for (const [key, name] of UTM_FIELDS) {
      const current = inputs[key]?.value ?? "";
      const mine = adopted.get(key);
      if (current.trim() && current !== mine) continue;
      const value = inUrl.get(name) ?? "";
      if (value === current) continue;
      if (!value && mine === undefined) continue;
      write({ [key]: value });
      if (value) adopted.set(key, value);
      else adopted.delete(key);
    }
  }

  // ---- Presets ----

  let lastPreset: PresetData["values"] = {};

  function applyPreset() {
    const p = presets[preset?.value ?? ""];
    const current = read();
    // What the previous preset filled in and the user did not touch goes away with it.
    for (const [key, value] of Object.entries(lastPreset))
      if (current[key as UtmField] === value) write({ [key]: "" });
    lastPreset = p?.values ?? {};
    if (p) {
      for (const [key, value] of Object.entries(p.values) as Array<[UtmField, string]>) {
        // Source and medium are the point of a preset; the rest gives way to typed values.
        if (key === "source" || key === "medium" || !inputs[key]?.value.trim())
          write({ [key]: value });
      }
    }
    if (presetNote) {
      const parts: Array<string | Node> = [];
      if (p?.paste) parts.push(`${fill(labels.paste ?? "", { field: p.paste })} `);
      if (p?.note) parts.push(`${p.note} `);
      if (p?.docs) {
        const a = document.createElement("a");
        a.href = p.docs;
        a.target = "_blank";
        a.rel = "noopener nofollow";
        a.className = "underline underline-offset-2";
        a.textContent = labels.docs ?? "";
        parts.push(a);
      }
      presetNote.replaceChildren(...parts);
      presetNote.hidden = !parts.length;
    }
    update();
  }

  preset?.addEventListener("change", applyPreset);

  // ---- Panels ----

  const tabs = [...container.querySelectorAll<HTMLButtonElement>("[data-tab]")];
  const panels = [...container.querySelectorAll<HTMLElement>("[data-panel]")];

  function show(name: string) {
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.tab === name));
    for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
  }
  for (const tab of tabs) tab.addEventListener("click", () => show(tab.dataset.tab ?? "one"));

  function load(input: Partial<UtmCampaignUrlInput>, opts?: UtmOptions) {
    const all: Partial<Record<FieldKey, string>> = {};
    for (const key of Object.keys(inputs) as FieldKey[]) all[key] = input[key] ?? "";
    write(all);
    adopted.clear();
    lastPreset = {};
    if (preset) preset.value = "";
    if (presetNote) presetNote.hidden = true;
    if (opts) {
      if (lowercase) lowercase.checked = !!opts.lowercase;
      if (spaces) spaces.value = opts.spaces ?? "keep";
    }
    update();
  }

  const api: FormApi = {
    labels,
    lang,
    read,
    options,
    load,
    show,
    onChange: (fn) => listeners.push(fn),
  };

  mountBulk(container, api);
  mountCheck(container, api);
  mountSaved(container, api, () => currentUrl);
  mountQr(container, api, () => currentUrl);

  // ---- Form events ----

  inputs.baseUrl?.addEventListener("input", adoptExistingTags);
  // Once the address is left, the moved values belong to the form.
  inputs.baseUrl?.addEventListener("change", () => adopted.clear());
  for (const input of Object.values(inputs)) input?.addEventListener("input", update);
  lowercase?.addEventListener("change", update);
  spaces?.addEventListener("change", update);

  copyBtn?.addEventListener("click", async () => {
    if (!currentUrl) return;
    await copyWithFeedback(copyBtn, currentUrl, { copiedLabel: labels.copied });
  });
  bindCopy($<HTMLButtonElement>("data-copy-suffix"), () => currentSuffix);
  bindCopy($<HTMLButtonElement>("data-copy-template"), () => currentTemplate);

  fixAll?.addEventListener("click", () => {
    // Fixes can uncover others (a swap, then a case fix), so re-check after each one.
    for (let i = 0; i < 40; i++) {
      const params = collectParams(read(), options());
      const next = lintUtmValues(params).find((x) => x.fix);
      if (!next?.fix) break;
      applyFix(next.fix);
    }
    update();
    copyBtn?.focus();
  });

  $("data-clear")?.addEventListener("click", () => {
    load({});
    inputs.baseUrl?.focus();
  });

  $<HTMLButtonElement>("data-share")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const hash = encodeForm(read(), options());
    const note = $("data-note");
    if (note) note.textContent = hash ? "" : (labels.shareEmpty ?? "");
    if (hash) await copyWithFeedback(btn, `${location.origin}${location.pathname}${hash}`);
  });

  const openShared = () => {
    const shared = decodeForm(location.hash);
    if (!shared) return false;
    show("one");
    load(shared.input, shared.options);
    return true;
  };
  window.addEventListener("hashchange", () => {
    if (openShared()) announce(status?.textContent ?? "");
  });

  // "Load" buttons in the reference tables below the tool.
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-load-preset]")) {
    btn.addEventListener("click", () => {
      if (!preset) return;
      show("one");
      preset.value = btn.dataset.loadPreset ?? "";
      applyPreset();
      container.scrollIntoView({ block: "start" });
      preset.focus({ preventScroll: true });
    });
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-load-check]")) {
    btn.addEventListener("click", () => {
      show("check");
      const box = $<HTMLTextAreaElement>("data-check");
      if (!box) return;
      box.value = btn.dataset.loadCheck ?? "";
      box.dispatchEvent(new Event("input", { bubbles: true }));
      container.scrollIntoView({ block: "start" });
      box.focus({ preventScroll: true });
    });
  }

  mountFolds();
  if (!openShared()) update();
}
