import type {
  CapturedWebhookRequest,
  WebhookRequestView,
} from "@belun/tool-engines/dev/webhook-tester";
import {
  buildCurlExample,
  buildRequestView,
  formatRelativeTime,
  isValidBinId,
} from "@belun/tool-engines/dev/webhook-tester";
import { API_BASE } from "../../lib/api-base";
import { copyWithFeedback } from "../../lib/copy";

const STORAGE_KEY = "belun:webhook-tester:bin";
const POLL_MS = 3000;

type Lang = "en" | "ru";

interface BinResponse {
  id: string;
  total: number;
  expiresAt: string;
  requests: CapturedWebhookRequest[];
}

const TEXT = {
  en: {
    creating: "Creating a request bin…",
    ready: "Waiting for requests. Send anything to the URL above.",
    expired: "This request bin has expired. Create a new one to keep testing.",
    offline: "Could not reach the capture service. Check your connection and try again.",
    copy: "Copy URL",
    copyCurl: "Copy curl",
    empty: "No requests captured yet.",
    emptyHint: "Paste the URL into your webhook provider, or run the curl command below.",
    counter: (n: number) => (n === 1 ? "1 request captured" : `${n} requests captured`),
    noBody: "No body",
    truncated: "Body truncated — only the first 8 KB is stored.",
    headers: "Headers",
    query: "Query string",
    body: "Body",
    malformedJson: "Invalid JSON — shown exactly as received.",
    malformedXml: "Unbalanced tags — shown exactly as received.",
    clearConfirm: "Delete every captured request in this bin?",
  },
  ru: {
    creating: "Создаём приёмник запросов…",
    ready: "Ждём запросы. Отправьте что-нибудь на адрес выше.",
    expired: "Срок жизни приёмника истёк. Создайте новый, чтобы продолжить.",
    offline: "Не удалось связаться со службой приёма. Проверьте соединение и попробуйте снова.",
    copy: "Копировать URL",
    copyCurl: "Копировать curl",
    empty: "Пока ни одного запроса.",
    emptyHint: "Вставьте адрес в настройки вебхука или выполните команду curl ниже.",
    counter: (n: number) => {
      const tail = n % 10;
      const teen = n % 100;
      if (teen >= 11 && teen <= 14) return `${n} запросов перехвачено`;
      if (tail === 1) return `${n} запрос перехвачен`;
      if (tail >= 2 && tail <= 4) return `${n} запроса перехвачено`;
      return `${n} запросов перехвачено`;
    },
    noBody: "Тело пустое",
    truncated: "Тело обрезано — сохраняются только первые 8 КБ.",
    headers: "Заголовки",
    query: "Параметры строки запроса",
    body: "Тело",
    malformedJson: "Некорректный JSON — показан как есть.",
    malformedXml: "Теги не сбалансированы — показано как есть.",
    clearConfirm: "Удалить все перехваченные запросы в этом приёмнике?",
  },
} as const;

const METHOD_COLORS: Record<string, string> = {
  GET: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  POST: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  PUT: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  PATCH: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  DELETE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setStatus(el: HTMLElement, kind: "info" | "error" | "loading" | "clear", message = "") {
  const classes: Record<string, string> = {
    info: "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50",
    error:
      "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50",
    loading:
      "text-xs px-3 py-2 rounded-lg text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900",
    clear: "",
  };
  el.textContent = message;
  el.className = classes[kind];
}

function fieldTable(title: string, fields: { name: string; value: string }[]): string {
  if (fields.length === 0) return "";
  const rows = fields
    .map(
      (f) =>
        `<tr class="border-t border-zinc-100 dark:border-zinc-800 align-top">
          <td class="py-1.5 pr-4 font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap">${escapeHtml(f.name)}</td>
          <td class="py-1.5 text-zinc-800 dark:text-zinc-200 break-all">${escapeHtml(f.value)}</td>
        </tr>`,
    )
    .join("");
  return `<div class="space-y-1">
      <h4 class="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">${escapeHtml(title)}</h4>
      <table class="w-full text-xs font-mono"><tbody>${rows}</tbody></table>
    </div>`;
}

function bodyWarning(view: WebhookRequestView, lang: Lang): string {
  const t = TEXT[lang];
  if (view.body.wellFormed) return "";
  if (view.body.kind === "json") return t.malformedJson;
  if (view.body.kind === "xml") return t.malformedXml;
  return "";
}

function renderRequest(view: WebhookRequestView, lang: Lang, nowMs: number): string {
  const t = TEXT[lang];
  const methodClass =
    METHOD_COLORS[view.method] ?? "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300";
  const warning = bodyWarning(view, lang);

  const bodyBlock =
    view.body.kind === "empty"
      ? `<p class="text-xs italic text-zinc-500 dark:text-zinc-400">${t.noBody}</p>`
      : `<pre class="text-xs font-mono whitespace-pre-wrap break-all bg-zinc-50 dark:bg-zinc-900 rounded-lg p-3 max-h-96 overflow-auto">${escapeHtml(view.body.formatted)}</pre>`;

  return `<details class="rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
      <summary class="cursor-pointer list-none px-4 py-3 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center gap-2">
        <span class="text-xs font-bold font-mono px-2 py-0.5 rounded ${methodClass}">${escapeHtml(view.method)}</span>
        <span class="flex-1 min-w-32 font-mono text-xs text-zinc-700 dark:text-zinc-300 break-all">${escapeHtml(view.path)}</span>
        <span class="text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(view.sizeLabel)}</span>
        <span data-time="${escapeHtml(view.receivedAt)}" class="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">${escapeHtml(formatRelativeTime(view.receivedAt, nowMs, lang))}</span>
      </summary>
      <div class="px-4 py-4 space-y-4 border-t border-zinc-200 dark:border-zinc-700">
        <div class="grid gap-2 sm:grid-cols-3 text-xs">
          <div><span class="text-zinc-500 dark:text-zinc-400">Content-Type</span><br /><span class="font-mono text-zinc-800 dark:text-zinc-200 break-all">${escapeHtml(view.contentType)}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">User-Agent</span><br /><span class="font-mono text-zinc-800 dark:text-zinc-200 break-all">${escapeHtml(view.userAgent)}</span></div>
          <div><span class="text-zinc-500 dark:text-zinc-400">IP</span><br /><span class="font-mono text-zinc-800 dark:text-zinc-200 break-all">${escapeHtml(view.ip)}</span></div>
        </div>
        ${fieldTable(t.query, view.query)}
        <div class="space-y-1">
          <h4 class="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">${t.body}</h4>
          ${warning ? `<p class="text-xs text-amber-600 dark:text-amber-400">${escapeHtml(warning)}</p>` : ""}
          ${view.truncated ? `<p class="text-xs text-amber-600 dark:text-amber-400">${t.truncated}</p>` : ""}
          ${bodyBlock}
        </div>
        ${fieldTable(t.headers, view.headers)}
      </div>
    </details>`;
}

export function mount(container: HTMLElement): void {
  const lang: Lang = container.dataset.lang === "ru" ? "ru" : "en";
  const t = TEXT[lang];

  const urlInput = container.querySelector<HTMLInputElement>("[data-url]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnCurl = container.querySelector<HTMLButtonElement>("[data-btn-curl]");
  const btnNew = container.querySelector<HTMLButtonElement>("[data-btn-new]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const counter = container.querySelector<HTMLElement>("[data-count]");
  const list = container.querySelector<HTMLElement>("[data-requests]");
  const curlBlock = container.querySelector<HTMLElement>("[data-curl]");

  if (!urlInput || !btnCopy || !btnCurl || !btnNew || !btnClear) return;
  if (!status || !counter || !list || !curlBlock) return;

  let binId = "";
  let hookUrl = "";
  let requests: CapturedWebhookRequest[] = [];
  let renderedSignature = "";
  let pollTimer: number | undefined;
  let clockTimer: number | undefined;

  function signature(): string {
    return requests.map((r) => r.seq).join(",");
  }

  /** Rewrite only the "3m ago" labels so an expanded request stays expanded. */
  function refreshTimes() {
    if (!list) return;
    const nowMs = Date.now();
    for (const el of list.querySelectorAll<HTMLElement>("[data-time]")) {
      const iso = el.dataset.time;
      if (iso) el.textContent = formatRelativeTime(iso, nowMs, lang);
    }
  }

  function render() {
    if (!list || !counter) return;
    counter.textContent = t.counter(requests.length);
    renderedSignature = signature();

    if (requests.length === 0) {
      list.innerHTML = `<div class="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 px-4 py-10 text-center space-y-1">
          <p class="text-sm text-zinc-600 dark:text-zinc-400">${t.empty}</p>
          <p class="text-xs text-zinc-500 dark:text-zinc-500">${t.emptyHint}</p>
        </div>`;
      return;
    }

    const nowMs = Date.now();
    list.innerHTML = requests.map((r) => renderRequest(buildRequestView(r), lang, nowMs)).join("");
  }

  function stopPolling() {
    if (pollTimer !== undefined) window.clearInterval(pollTimer);
    if (clockTimer !== undefined) window.clearInterval(clockTimer);
    pollTimer = undefined;
    clockTimer = undefined;
  }

  async function poll() {
    if (!binId || !status) return;
    try {
      const res = await fetch(`${API_BASE}/api/webhook/${binId}`);
      if (res.status === 404) {
        stopPolling();
        setStatus(status, "error", t.expired);
        return;
      }
      if (!res.ok) return;

      const data = (await res.json()) as BinResponse;
      requests = data.requests;
      if (signature() !== renderedSignature) render();
    } catch {
      // One dropped poll is not worth an error banner — the next tick retries.
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = window.setInterval(poll, POLL_MS);
    clockTimer = window.setInterval(refreshTimes, 10000);
  }

  function useBin(id: string, url: string) {
    if (!urlInput || !curlBlock || !status) return;
    binId = id;
    hookUrl = url;
    urlInput.value = url;
    curlBlock.textContent = buildCurlExample(url);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, url }));
    } catch {
      // storage disabled (private mode) — the bin still works for this session
    }
    setStatus(status, "info", t.ready);
    render();
    startPolling();
    poll();
  }

  async function createBin() {
    if (!status) return;
    stopPolling();
    setStatus(status, "loading", t.creating);
    try {
      const res = await fetch(`${API_BASE}/api/webhook/new`);
      if (!res.ok) throw new Error("bin creation failed");
      const data = (await res.json()) as { id: string; url: string };
      requests = [];
      useBin(data.id, data.url);
    } catch {
      setStatus(status, "error", t.offline);
    }
  }

  async function restoreOrCreate() {
    let saved: { id: string; url: string } | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as { id: string; url: string };
    } catch {
      saved = null;
    }

    if (!saved || typeof saved.id !== "string" || !isValidBinId(saved.id)) {
      await createBin();
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/webhook/${saved.id}`);
      if (!res.ok) {
        await createBin();
        return;
      }
      const data = (await res.json()) as BinResponse;
      requests = data.requests;
      useBin(saved.id, saved.url);
    } catch {
      if (status) setStatus(status, "error", t.offline);
    }
  }

  function copyText(button: HTMLButtonElement, text: string) {
    if (!text) return;
    void copyWithFeedback(button, text);
  }

  btnCopy.addEventListener("click", () => copyText(btnCopy, hookUrl));
  btnCurl.addEventListener("click", () => copyText(btnCurl, buildCurlExample(hookUrl)));
  btnNew.addEventListener("click", () => {
    createBin();
  });

  btnClear.addEventListener("click", async () => {
    if (!binId || requests.length === 0) return;
    if (!window.confirm(t.clearConfirm)) return;
    try {
      await fetch(`${API_BASE}/api/webhook/${binId}/clear`, { method: "POST" });
      requests = [];
      render();
    } catch {
      if (status) setStatus(status, "error", t.offline);
    }
  });

  urlInput.addEventListener("focus", () => urlInput.select());

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopPolling();
    } else if (binId) {
      startPolling();
      poll();
    }
  });

  restoreOrCreate();
}
