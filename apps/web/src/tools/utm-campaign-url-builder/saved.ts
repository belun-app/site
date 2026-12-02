import {
  UTM_FIELDS,
  type UtmCampaignUrlInput,
  checkTaggedLink,
  csvCell,
} from "@belun/tool-engines/seo/utm-campaign-url-builder";
import { bindCopy } from "../../lib/copy";
import { formatNumber } from "../../lib/num";
import { saveText } from "./download";
import type { FormApi } from "./mount";

const KEY = "belun-utm-links";
const MAX = 200;

/** "My saved links": kept in localStorage, newest first. Also feeds the campaign suggestions. */
export function mountSaved(container: HTMLElement, form: FormApi, currentUrl: () => string): void {
  const $ = <T extends HTMLElement = HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`);
  const { labels } = form;
  const saveBtn = $<HTMLButtonElement>("data-save");
  const block = $("data-saved");
  const list = $("data-saved-list");
  const count = $("data-saved-count");
  const note = $("data-note");
  const campaigns = container.querySelector("#utm-campaign-list");
  const copyText = $("data-copy")?.textContent?.trim() ?? "";
  if (!saveBtn || !block || !list || !count) return;

  function load(): string[] {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return Array.isArray(raw)
        ? raw.filter((x): x is string => typeof x === "string").slice(0, MAX)
        : [];
    } catch {
      return [];
    }
  }

  function store(urls: string[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(urls.slice(0, MAX)));
      return true;
    } catch {
      return false;
    }
  }

  const say = (text: string | undefined) => {
    if (note) note.textContent = text ?? "";
  };

  const button = (text: string, onClick?: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      "min-h-11 px-3 py-2 text-sm font-medium rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";
    b.textContent = text;
    if (onClick) b.addEventListener("click", onClick);
    return b;
  };

  function openInForm(url: string) {
    const c = checkTaggedLink(url);
    const input: Partial<UtmCampaignUrlInput> = { baseUrl: c.cleanUrl || url };
    for (const [field, name] of UTM_FIELDS)
      input[field] = c.params.find(([k]) => k === name)?.[1] ?? "";
    form.load(input);
    container.scrollIntoView({ block: "start" });
    container.querySelector<HTMLElement>("[data-url]")?.focus({ preventScroll: true });
  }

  function render() {
    if (!block || !list || !count) return;
    const urls = load();
    block.hidden = !urls.length;
    count.textContent = formatNumber(urls.length);
    list.replaceChildren(
      ...urls.map((url) => {
        const li = document.createElement("li");
        li.className = "py-2 space-y-2";
        const text = document.createElement("div");
        text.className = "font-mono text-xs break-all";
        text.textContent = url;
        const row = document.createElement("div");
        row.className = "flex flex-wrap gap-2";
        const copy = button(copyText);
        bindCopy(copy, () => url);
        row.append(
          copy,
          button(labels.open ?? "", () => openInForm(url)),
          button(labels.remove ?? "", () => {
            store(load().filter((u) => u !== url));
            render();
            container.querySelector<HTMLElement>("[data-saved] summary")?.focus();
          }),
        );
        li.append(text, row);
        return li;
      }),
    );
    const names = new Set<string>();
    for (const url of urls) {
      const name = checkTaggedLink(url).params.find(([k]) => k === "utm_campaign")?.[1];
      if (name) names.add(name);
    }
    campaigns?.replaceChildren(
      ...[...names].slice(0, 30).map((value) => {
        const option = document.createElement("option");
        option.value = value;
        return option;
      }),
    );
  }

  saveBtn.addEventListener("click", () => {
    const url = currentUrl();
    if (!url) return;
    const urls = load();
    if (urls.includes(url)) {
      say(labels.savedAlready);
      return;
    }
    const ok = store([url, ...urls]);
    say(ok ? labels.saved : labels.storageOff);
    render();
  });

  $("data-saved-clear")?.addEventListener("click", () => {
    store([]);
    render();
    saveBtn.focus();
  });

  $("data-saved-csv")?.addEventListener("click", () => {
    const names = UTM_FIELDS.map(([, n]) => n);
    const lines = [["url", ...names]];
    for (const url of load()) {
      const c = checkTaggedLink(url);
      lines.push([url, ...names.map((n) => c.params.find(([k]) => k === n)?.[1] ?? "")]);
    }
    const csv = lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
    saveText(`${csv}\r\n`, labels.csvName ?? "utm-links.csv");
  });

  form.onChange(() => {
    saveBtn.disabled = !currentUrl();
    say("");
  });
  render();
}
