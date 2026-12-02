import {
  UTM_FIELDS,
  type UtmCampaignUrlInput,
  type UtmLinkCheck,
  checkTaggedLink,
} from "@belun/tool-engines/seo/utm-campaign-url-builder";
import { bindCopy } from "../../lib/copy";
import { formatNumber } from "../../lib/num";
import type { FormApi } from "./mount";
import { channelText, fill, issueItem } from "./texts";

const SAMPLE =
  "https://example.com/sale?utm_sourse=Flyer&amp;utm_medium=qr?utm_campaign=Spring Sale";

/** The "Check a link" panel. */
export function mountCheck(container: HTMLElement, form: FormApi): void {
  const $ = <T extends HTMLElement = HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`);
  const { labels } = form;
  const area = $<HTMLTextAreaElement>("data-check");
  const summary = $("data-check-summary");
  const list = $("data-check-issues");
  const box = $("data-check-result");
  const dl = $("data-check-params");
  const fixedBlock = $("data-fixed-block");
  const fixed = $("data-fixed");
  const clean = $("data-clean");
  if (!area || !summary || !list || !box || !dl || !fixed || !clean || !fixedBlock) return;

  let result: UtmLinkCheck | null = null;

  function render() {
    if (!area || !summary || !list || !box || !dl || !fixed || !clean || !fixedBlock) return;
    const value = area.value.trim();
    result = value ? checkTaggedLink(value) : null;
    list.replaceChildren(...(result?.issues ?? []).map((issue) => issueItem(labels, issue)));
    box.hidden = !result?.isLink;
    if (!result) {
      summary.textContent = "";
      return;
    }
    const real = result.issues.filter((i) => i.level !== "note").length;
    summary.textContent = !result.isLink
      ? ""
      : !result.params.length
        ? (labels.checkNone ?? "")
        : real
          ? fill(labels.checkBad ?? "", { n: formatNumber(real) })
          : (labels.checkOk ?? "");
    if (!result.isLink) return;

    const rows = [...result.params];
    if (result.params.length)
      rows.push([
        form.lang === "ru" ? "Канал GA4" : "GA4 channel",
        channelText(labels, result.verdict),
      ]);
    dl.replaceChildren(
      ...rows.flatMap(([name, v]) => {
        const dt = document.createElement("dt");
        dt.className = "font-mono text-zinc-600 dark:text-zinc-400";
        dt.textContent = name;
        const dd = document.createElement("dd");
        dd.className = "min-w-0 break-all font-medium";
        dd.textContent = v;
        return [dt, dd];
      }),
    );
    fixed.textContent = result.fixedUrl;
    fixedBlock.hidden = !real || !result.repaired || result.fixedUrl === value;
    clean.textContent = result.cleanUrl;
  }

  area.addEventListener("input", render);
  $("data-check-sample")?.addEventListener("click", () => {
    area.value = SAMPLE;
    render();
  });
  bindCopy($<HTMLButtonElement>("data-copy-fixed"), () => result?.fixedUrl);
  bindCopy($<HTMLButtonElement>("data-copy-clean"), () => result?.cleanUrl);
  $("data-to-form")?.addEventListener("click", () => {
    if (!result?.isLink) return;
    const input: Partial<UtmCampaignUrlInput> = { baseUrl: result.cleanUrl };
    for (const [field, name] of UTM_FIELDS)
      input[field] = result.params.find(([k]) => k === name)?.[1] ?? "";
    form.load(input);
    form.show("one");
    container.scrollIntoView({ block: "start" });
    container.querySelector<HTMLElement>("[data-url]")?.focus({ preventScroll: true });
  });

  render();
}
