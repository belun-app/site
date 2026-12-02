import {
  BULK_MAX_ROWS,
  type BulkResult,
  buildBulk,
  bulkCsv,
  campaignKit,
  collectParams,
  utmPresetsFor,
} from "@belun/tool-engines/seo/utm-campaign-url-builder";
import { bindCopy } from "../../lib/copy";
import { formatNumber } from "../../lib/num";
import { saveText } from "./download";
import type { FormApi } from "./mount";
import { channelText, fill, issueText } from "./texts";

const SHOWN = 200;
const MAX_FILE = 5 * 1024 * 1024;

/** The "Many links" panel. */
export function mountBulk(container: HTMLElement, form: FormApi): void {
  const $ = <T extends HTMLElement = HTMLElement>(attr: string) =>
    container.querySelector<T>(`[${attr}]`);
  const { labels } = form;
  const area = $<HTMLTextAreaElement>("data-bulk");
  const unify = $<HTMLInputElement>("data-unify");
  const summary = $("data-bulk-summary");
  const spellings = $("data-spellings");
  const resultBox = $("data-bulk-result");
  const tbody = $("data-bulk-rows");
  const defaults = $("data-bulk-defaults");
  const file = $<HTMLInputElement>("data-bulk-file");
  if (!area || !summary || !spellings || !resultBox || !tbody) return;

  let result: BulkResult | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cell = (text: string, className: string) => {
    const td = document.createElement("td");
    td.className = `py-2 px-3 align-top ${className}`;
    td.textContent = text;
    return td;
  };

  function render() {
    clearTimeout(timer);
    if (!area || !summary || !spellings || !resultBox || !tbody) return;
    const values = form.read();
    if (defaults) {
      const params = collectParams(values, form.options());
      defaults.hidden = !params.length;
      defaults.textContent = `${defaults.dataset.prefix}: ${params.map(([k, v]) => `${k}=${v}`).join(" · ")}`;
    }
    if (!area.value.trim()) {
      result = null;
      summary.textContent = "";
      spellings.replaceChildren();
      resultBox.hidden = true;
      return;
    }
    // The form's address is not a default for rows: a row without one is a mistake to show.
    result = buildBulk(
      area.value,
      { ...values, baseUrl: "" },
      { ...form.options(), unify: !!unify?.checked },
    );
    const parts = [
      fill(labels.bulkSummary ?? "", {
        valid: formatNumber(result.valid),
        rows: formatNumber(result.rows.length),
      }),
    ];
    if (result.duplicates)
      parts.push(fill(labels.bulkDup ?? "", { n: formatNumber(result.duplicates) }));
    if (result.dropped)
      parts.push(
        fill(labels.bulkDropped ?? "", {
          max: formatNumber(BULK_MAX_ROWS),
          n: formatNumber(result.dropped),
        }),
      );
    if (result.rows.length > SHOWN)
      parts.push(fill(labels.bulkShown ?? "", { n: formatNumber(SHOWN) }));
    summary.textContent = parts.join(" ");

    spellings.replaceChildren(
      ...result.spellings.slice(0, 20).map((g) => {
        const li = document.createElement("li");
        li.textContent = fill(labels.bulkSpelling ?? "", {
          param: g.param,
          variants: g.variants.map((v) => `${v.value} (${v.count})`).join(", "),
        });
        return li;
      }),
    );

    resultBox.hidden = !result.rows.length;
    tbody.replaceChildren(
      ...result.rows.slice(0, SHOWN).map((r) => {
        const tr = document.createElement("tr");
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        tr.append(
          cell(String(r.row), "text-zinc-500 dark:text-zinc-400"),
          cell(r.isValid ? r.url : r.input, "font-mono break-all"),
          cell(r.isValid ? channelText(labels, r.verdict) : "", ""),
          cell(
            r.isValid
              ? r.issues.map((x) => issueText(labels, x)).join(" ")
              : (labels.notLink ?? ""),
            r.isValid ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400",
          ),
        );
        return tr;
      }),
    );
  }

  area.addEventListener("input", () => {
    clearTimeout(timer);
    // Typing stays smooth on a long list; a short one is recomputed at once.
    if (area.value.length < 20_000) render();
    else timer = setTimeout(render, 250);
  });
  unify?.addEventListener("change", render);
  form.onChange(() => {
    if (area.value.trim() || defaults) {
      clearTimeout(timer);
      timer = setTimeout(render, 150);
    }
  });

  $("data-kit")?.addEventListener("click", () => {
    const { baseUrl, campaign } = form.read();
    if (!baseUrl.trim()) {
      summary.textContent = labels.bulkNeedUrl ?? "";
      return;
    }
    const ids = utmPresetsFor(form.lang)
      .filter((p) => p.group === "own")
      .map((p) => p.id);
    area.value = campaignKit(baseUrl, campaign, ids);
    render();
  });

  $("data-bulk-open")?.addEventListener("click", () => file?.click());
  async function openFile(f: File) {
    if (!area || !summary) return;
    if (f.size > MAX_FILE) {
      summary.textContent = labels.fileBig ?? "";
      return;
    }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        // Excel on a Russian Windows saves CSV in Windows-1251.
        text = new TextDecoder(form.lang === "ru" ? "windows-1251" : "windows-1252").decode(bytes);
      }
      area.value = text;
      render();
    } catch {
      summary.textContent = labels.fileFailed ?? "";
    }
  }
  file?.addEventListener("change", () => {
    const f = file.files?.[0];
    if (f) void openFile(f);
    file.value = "";
  });
  area.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  area.addEventListener("drop", (e) => {
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    e.preventDefault();
    void openFile(f);
  });

  bindCopy($<HTMLButtonElement>("data-bulk-copy"), () => {
    render();
    return result?.rows
      .filter((r) => r.isValid)
      .map((r) => r.url)
      .join("\n");
  });
  $("data-bulk-csv")?.addEventListener("click", () => {
    render();
    if (result) saveText(bulkCsv(result), labels.csvName ?? "utm-links.csv");
  });
}
