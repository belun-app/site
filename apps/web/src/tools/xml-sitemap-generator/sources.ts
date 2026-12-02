/**
 * The "what you already have" half of the tool: opening files and folders, pasting markup,
 * the report on an old sitemap, the crawl scripts and the extra download formats.
 * Everything here is opt-in by markup: a page without `[data-report]` gets none of it.
 */

import {
  type Partner,
  type SitemapCheckIssue,
  type SitemapResult,
  type SourceResult,
  type SourceSkips,
  type StaticPage,
  buildHtmlSitemap,
  buildUrlList,
  buildZip,
  crawlScript,
  crawlerFile,
  detectSource,
  imageSources,
  isBinary,
  isStaticPage,
  readSource,
  readStaticSite,
} from "@belun/tool-engines/seo/xml-sitemap-generator";
import { bindCopy } from "../../lib/copy";
import { formatInt, readNum } from "../../lib/num";
import { plural } from "../../lib/plural";

/** Wording owned by the page: `data-source-labels` holds one of these as JSON. */
interface SourceLabels {
  urlForms: string;
  read: string;
  index: string;
  robots: string;
  skipped: string;
  skips: Record<keyof SourceSkips, string>;
  droppedDates: string;
  /** "{images}" and "{alternates}" that came along; absent where the page does not carry them. */
  carried?: string;
  /** Entries with video or news tags, which the new file does not have. */
  media?: string;
  noBase: string;
  clean: string;
  found: string;
  errorForms: string;
  warningForms: string;
  rebuilt: string;
  line: string;
  lines: string;
  times: string;
  nothing: string;
  unreadable: string;
  tooBig: string;
  reading: string;
  pasted: string;
  folder: string;
  htmlTitle: string;
  htmlRoot: string;
  issues: Record<string, { label: string; text: string }>;
}

export interface SourceHost {
  container: HTMLElement;
  urlsEl: HTMLTextAreaElement;
  baseEl: HTMLInputElement | null;
  today: string;
  partner: Partner;
  /** Rebuilds the sitemap from the fields. */
  update: () => void;
  result: () => SitemapResult | null;
}

const MAX_FILE = 120 * 1024 * 1024;
/** A page's head is all that is read from a static file. */
const HEAD_BYTES = 128 * 1024;
/** Unless the page's pictures are wanted: those can be anywhere in it. */
const PAGE_BYTES = 4 * 1024 * 1024;

const dayOf = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Text of a file and its real encoding when that is not UTF-8. Throws on a binary file. */
async function decode(file: File): Promise<{ text: string; encoding: string }> {
  let buffer = await file.arrayBuffer();
  const magic = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (magic[0] === 0x1f && magic[1] === 0x8b) buffer = await gunzip(buffer);
  const bytes = new Uint8Array(buffer);
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    const encoding = bytes[0] === 0xff ? "utf-16le" : "utf-16be";
    return { text: new TextDecoder(encoding).decode(bytes), encoding };
  }
  if (isBinary(bytes)) throw new Error("binary file");
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes),
      encoding: "",
    };
  } catch {
    return { text: new TextDecoder("windows-1251").decode(bytes), encoding: "windows-1251" };
  }
}

export function mountSources(host: SourceHost): void {
  const { container, urlsEl, baseEl, today, partner } = host;
  const report = container.querySelector<HTMLElement>("[data-report]");
  if (!report) return;
  const find = <T extends HTMLElement>(attr: string) => container.querySelector<T>(`[${attr}]`);

  let labels: SourceLabels;
  try {
    labels = JSON.parse(container.dataset.sourceLabels ?? "");
  } catch {
    return;
  }

  const titles = new Map<string, string>();
  const select = (attr: string) => find<HTMLSelectElement>(attr);
  const defaultUrls = urlsEl.value;
  /** Fields as they were before the last import. */
  let before: Record<string, string> | null = null;
  const remembered: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = {};
  for (const [name, el] of Object.entries({
    urls: urlsEl,
    base: baseEl,
    lastmod: select("data-lastmod-mode"),
    changefreq: select("data-changefreq"),
    priority: select("data-priority-mode"),
  }))
    if (el) remembered[name] = el;

  // A newer import wins over one that is still reading its files.
  let token = 0;

  const say = (template: string, values: Record<string, string | number> = {}) =>
    template.replace(/\{(\w+)\}/g, (whole, key) =>
      key in values
        ? typeof values[key] === "number"
          ? formatInt(values[key] as number)
          : String(values[key])
        : whole,
    );
  const row = (text: string, className = "") => {
    const p = document.createElement("p");
    p.className = className;
    p.textContent = text;
    return p;
  };
  const countOf = (n: number, forms: string) => `${formatInt(n)} ${plural(n, forms)}`;

  function clearReport() {
    report?.replaceChildren();
    report?.classList.add("hidden");
  }

  function show(nodes: Node[], canUndo: boolean) {
    if (!report) return;
    report.replaceChildren(...nodes);
    if (canUndo) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.undo = "";
      button.className =
        "min-h-11 sm:min-h-8 text-sm underline underline-offset-2 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100";
      button.textContent = container.dataset.undoLabel ?? "Undo";
      button.addEventListener("click", () => {
        token += 1;
        if (before)
          for (const [name, value] of Object.entries(before)) remembered[name].value = value;
        before = null;
        titles.clear();
        forgetFolder();
        clearReport();
        host.update();
        urlsEl.focus();
      });
      report.append(button);
    }
    report.classList.remove("hidden");
  }

  function issueRow(issue: SitemapCheckIssue): HTMLElement {
    const wording = labels.issues[issue.code] ?? { label: issue.code, text: "" };
    const li = document.createElement("li");
    li.dataset.code = issue.code;
    li.className =
      issue.level === "error"
        ? "border-l-2 border-red-400 dark:border-red-700 pl-3"
        : "border-l-2 border-amber-400 dark:border-amber-700 pl-3";
    const strong = document.createElement("strong");
    strong.className = "font-semibold";
    strong.textContent = wording.label;
    const where =
      issue.lines.length === 1
        ? say(labels.line, { n: issue.lines[0] })
        : say(labels.lines, {
            n: issue.lines.map((n) => formatInt(n)).join(", ") + (issue.count > 5 ? "…" : ""),
          });
    const times = issue.count > 1 ? `, ${say(labels.times, { n: issue.count })}` : "";
    li.append(strong, ` — ${say(wording.text, { value: issue.value })} (${where}${times})`);
    return li;
  }

  function describe(name: string, source: SourceResult): Node[] {
    const nodes: Node[] = [];
    if (source.kind === "robots") return [row(say(labels.robots, { name }))];
    if (source.kind === "index") nodes.push(row(say(labels.index, { name })));
    else if (source.lines.length === 0) nodes.push(row(say(labels.nothing, { name })));
    else
      nodes.push(
        row(
          say(labels.read, { name, count: countOf(source.lines.length, labels.urlForms) }),
          "font-medium",
        ),
      );
    const skips = (Object.keys(labels.skips) as (keyof SourceSkips)[])
      .filter((key) => source.skipped[key] > 0)
      .map((key) => `${labels.skips[key]} — ${formatInt(source.skipped[key])}`);
    if (skips.length > 0) nodes.push(row(say(labels.skipped, { list: skips.join("; ") })));
    if (source.droppedDates)
      nodes.push(row(say(labels.droppedDates, { date: source.droppedDates })));
    if (labels.carried && source.images + source.alternates > 0)
      nodes.push(
        row(say(labels.carried, { images: source.images, alternates: source.alternates })),
      );
    if (labels.media && source.media > 0)
      nodes.push(row(say(labels.media, { count: source.media })));
    if (source.kind === "sitemap" || source.kind === "index") {
      const errors = source.issues.filter((i) => i.level === "error").length;
      const warnings = source.issues.length - errors;
      if (source.issues.length === 0) nodes.push(row(labels.clean));
      else {
        const counts = [
          errors > 0 ? countOf(errors, labels.errorForms) : "",
          warnings > 0 ? countOf(warnings, labels.warningForms) : "",
        ].filter(Boolean);
        nodes.push(row(say(labels.found, { counts: counts.join(", ") }), "font-medium"));
        const ul = document.createElement("ul");
        ul.className = "space-y-1.5 break-words";
        ul.append(...source.issues.map(issueRow));
        nodes.push(ul);
        if (source.kind === "sitemap" && source.lines.length > 0) nodes.push(row(labels.rebuilt));
      }
      if (source.kind === "index" && source.lines.length > 0) {
        const ul = document.createElement("ul");
        ul.className = "font-mono text-xs space-y-0.5 break-all";
        for (const line of source.lines.slice(0, 20)) {
          const li = document.createElement("li");
          li.textContent = line;
          ul.append(li);
        }
        nodes.push(ul);
      }
    }
    return nodes;
  }

  /** Puts what was read into the list and reports on it. */
  function apply(sources: { name: string; source: SourceResult }[], again = false) {
    const nodes = sources.flatMap(({ name, source }) => describe(name, source));
    const lists = sources.filter(
      ({ source }) =>
        source.kind !== "index" && source.kind !== "robots" && source.lines.length > 0,
    );
    if (lists.length === 0) {
      show(nodes, false);
      host.update();
      return;
    }
    // Reading the same folder another way is one import: undo goes back to before the first.
    if (!again || !before)
      before = Object.fromEntries(Object.entries(remembered).map(([name, el]) => [name, el.value]));
    titles.clear();
    for (const { source } of lists) {
      for (const [key, value] of source.titles) {
        let loc = key;
        try {
          loc = new URL(key).href;
        } catch {
          // A path: the HTML sitemap looks those up as they are.
        }
        titles.set(loc, value);
      }
    }
    urlsEl.value = lists.flatMap(({ source }) => source.lines).join("\n");
    const base = lists.find(({ source }) => source.base)?.source.base ?? "";
    const known = baseEl?.value.trim() ?? "";
    if (baseEl && base && (!known || before.urls === defaultUrls)) baseEl.value = base;
    // The source knows its own dates; stamping today's over the gaps would be made up.
    if (remembered.lastmod) remembered.lastmod.value = "none";
    if (lists.every(({ source }) => source.kind === "sitemap")) {
      if (remembered.changefreq) remembered.changefreq.value = "";
      if (remembered.priority) remembered.priority.value = "none";
    }
    if (
      baseEl &&
      !baseEl.value.trim() &&
      lists.some(({ source }) => !source.base && !/^https?:/i.test(source.lines[0]))
    )
      nodes.push(row(labels.noBase, "font-medium"));
    show(nodes, true);
    host.update();
    showCommand();
  }

  /** A robots.txt is a filter, not a list: it goes to its own field. */
  function takeRobots(text: string): boolean {
    const robotsEl = find<HTMLTextAreaElement>("data-robots");
    if (!robotsEl) return false;
    robotsEl.value = text;
    const panel = robotsEl.closest("details");
    if (panel) panel.open = true;
    return true;
  }

  async function readFiles(files: File[]) {
    if (files.length === 0) return;
    token += 1;
    const mine = token;
    forgetFolder();
    show([row(labels.reading)], false);
    const sources: { name: string; source: SourceResult }[] = [];
    const failed: Node[] = [];
    for (const file of files) {
      if (file.size > MAX_FILE) {
        failed.push(row(say(labels.tooBig, { name: file.name })));
        continue;
      }
      try {
        const { text, encoding } = await decode(file);
        if (mine !== token) return;
        if (/robots\.txt$/i.test(file.name) || detectSource(text) === "robots") {
          if (takeRobots(text))
            sources.push({ name: file.name, source: { ...readSource(""), kind: "robots" } });
          continue;
        }
        sources.push({
          name: file.name,
          source: readSource(text, { base: baseEl?.value, encoding, today, partner }),
        });
      } catch {
        if (mine !== token) return;
        failed.push(row(say(labels.unreadable, { name: file.name })));
      }
    }
    if (sources.length > 0) apply(sources);
    else show([], false);
    report?.prepend(...failed);
  }

  let folderPages: { name: string; pages: StaticPage[] } | null = null;

  function forgetFolder() {
    folderPages = null;
    find("data-folder-options")?.classList.add("hidden");
  }

  function applyFolder(again = false) {
    if (!folderPages) return;
    const source = readStaticSite(folderPages.pages, {
      base: baseEl?.value,
      dropExtension: find<HTMLInputElement>("data-drop-ext")?.checked,
      images: find<HTMLInputElement>("data-folder-images")?.checked,
    });
    apply([{ name: say(labels.folder, { name: folderPages.name }), source }], again);
  }

  async function readFolder(files: File[]) {
    token += 1;
    const mine = token;
    show([row(labels.reading)], false);
    const withImages = find("data-folder-images") !== null;
    const name = files[0]?.webkitRelativePath.split("/")[0] ?? "";
    const pages: StaticPage[] = [];
    for (const file of files) {
      const path = file.webkitRelativePath.split("/").slice(1).join("/") || file.name;
      if (!isStaticPage(path)) continue;
      try {
        const html = await file.slice(0, withImages ? PAGE_BYTES : HEAD_BYTES).text();
        if (mine !== token) return;
        pages.push({
          path,
          html: html.slice(0, HEAD_BYTES),
          modified: dayOf(file.lastModified),
          ...(withImages && { images: imageSources(html) }),
        });
      } catch {
        // A file that vanished between the listing and the reading is not a page any more.
      }
    }
    if (mine !== token) return;
    folderPages = { name, pages };
    const options = find("data-folder-options");
    options?.classList.toggle("hidden", pages.length === 0);
    applyFolder();
  }

  const bindPicker = (
    buttonAttr: string,
    inputAttr: string,
    read: (files: File[]) => Promise<void>,
  ) => {
    const button = find<HTMLButtonElement>(buttonAttr);
    const picker = find<HTMLInputElement>(inputAttr);
    if (!button || !picker) return;
    button.addEventListener("click", () => picker.click());
    picker.addEventListener("change", () => {
      const files = [...(picker.files ?? [])];
      // The same file can be chosen again after it was fixed on disk.
      picker.value = "";
      if (files.length > 0) void read(files);
    });
  };
  bindPicker("data-pick-files", "data-files", readFiles);
  const folderInput = find<HTMLInputElement>("data-folder");
  if (folderInput && !("webkitdirectory" in folderInput))
    find("data-pick-folder")?.classList.add("hidden");
  bindPicker("data-pick-folder", "data-folder", readFolder);
  for (const attr of ["data-drop-ext", "data-folder-images"])
    find(attr)?.addEventListener("change", () => applyFolder(true));

  find("data-clear")?.addEventListener("click", () => {
    token += 1;
    urlsEl.value = "";
    titles.clear();
    forgetFolder();
    before = null;
    clearReport();
    host.update();
    urlsEl.focus();
  });

  urlsEl.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text.trim()) return;
    const kind = detectSource(text);
    const source =
      kind === "list" && !/^[^\n]*[,;\t][^\n]*\n/.test(text)
        ? null
        : readSource(text, { base: baseEl?.value, today, partner });
    const structured = source !== null && source.kind !== "list" && source.kind !== "robots";
    if (structured && (source.lines.length > 0 || source.issues.length > 0)) {
      event.preventDefault();
      token += 1;
      forgetFolder();
      apply([{ name: labels.pasted, source }]);
      return;
    }
    if (kind === "robots" && takeRobots(text)) {
      event.preventDefault();
      apply([{ name: labels.pasted, source: readSource(text) }]);
      return;
    }
    // Nobody wants example.com in their sitemap: the first paste replaces the sample.
    if (urlsEl.value === defaultUrls && urlsEl.selectionStart === urlsEl.selectionEnd) {
      event.preventDefault();
      urlsEl.value = text;
      host.update();
    }
  });

  const drop = find("data-drop");
  const highlight = (on: boolean) => drop?.classList.toggle("ring-2", on);
  drop?.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    highlight(true);
  });
  drop?.addEventListener("dragleave", () => highlight(false));
  drop?.addEventListener("drop", (event) => {
    highlight(false);
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    void readFiles(files);
  });

  // ---- Crawl scripts ----
  const maxEl = find<HTMLInputElement>("data-crawl-max");
  const pauseEl = find<HTMLInputElement>("data-crawl-pause");
  const imagesEl = find<HTMLInputElement>("data-crawl-images");
  const codeEl = find("data-crawl-code");
  const script = () =>
    crawlScript({ max: readNum(maxEl), pause: readNum(pauseEl), images: imagesEl?.checked });
  const showScript = () => {
    if (codeEl) codeEl.textContent = script();
  };
  maxEl?.addEventListener("input", showScript);
  pauseEl?.addEventListener("input", showScript);
  imagesEl?.addEventListener("change", showScript);
  bindCopy(find<HTMLButtonElement>("data-crawl-copy"), script);
  showScript();

  const commandEl = find("data-crawler-command");
  /** The site the page already knows about, else a placeholder nobody can crawl by mistake. */
  const crawlStart = () => {
    const typed = baseEl?.value.trim() ?? "";
    const known =
      typed || (urlsEl.value === defaultUrls ? "" : (host.result()?.entries[0]?.loc ?? ""));
    try {
      return new URL(/^https?:\/\//i.test(known) ? known : `https://${known}`).origin;
    } catch {
      return "https://yourdomain.com";
    }
  };
  const command = () => `node sitemap-crawler.mjs ${crawlStart()}`;
  function showCommand() {
    if (commandEl) commandEl.textContent = command();
  }
  // After mount's own listeners, which rebuild the list first.
  baseEl?.addEventListener("input", showCommand);
  urlsEl.addEventListener("input", showCommand);
  bindCopy(find<HTMLButtonElement>("data-crawler-command-copy"), command);
  find("data-crawler-save")?.addEventListener("click", () =>
    save(
      "sitemap-crawler.mjs",
      crawlerFile({
        start: crawlStart(),
        max: readNum(find<HTMLInputElement>("data-crawler-max")),
        pause: readNum(pauseEl),
        images: imagesEl?.checked,
        exclude: find<HTMLTextAreaElement>("data-exclude")?.value,
        ru: document.documentElement.lang === "ru",
      }),
      "text/javascript;charset=utf-8",
    ),
  );
  showCommand();

  // ---- Other formats ----
  function save(name: string, data: BlobPart, type: string) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  const onResult = (attr: string, run: (result: SitemapResult) => void | Promise<void>) => {
    find(attr)?.addEventListener("click", () => {
      const result = host.result();
      if (result && result.files.length > 0) void run(result);
    });
  };
  if (typeof CompressionStream === "undefined") find("data-gzip")?.classList.add("hidden");
  onResult("data-gzip", async (result) => {
    const pack = (text: string) =>
      new Response(
        new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer();
    const [main] = result.files;
    save(`${main.name}.gz`, await pack(main.content), "application/gzip");
  });
  onResult("data-zip", (result) => {
    const encoder = new TextEncoder();
    const entries = result.files.map((f) => ({ name: f.name, data: encoder.encode(f.content) }));
    save("sitemaps.zip", buildZip(entries) as BlobPart, "application/zip");
  });
  onResult("data-txt", (result) =>
    save("sitemap.txt", buildUrlList(result.entries), "text/plain;charset=utf-8"),
  );
  onResult("data-html", (result) =>
    save(
      "sitemap.html",
      buildHtmlSitemap(result.entries, titles, {
        lang: document.documentElement.lang,
        title: labels.htmlTitle,
        root: labels.htmlRoot,
      }),
      "text/html;charset=utf-8",
    ),
  );
}
