import { API_BASE } from "../../lib/api-base";

interface DnsResult {
  type: string;
  records: string[];
}

interface DnsResponse {
  domain: string;
  results: DnsResult[];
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

function renderResults(container: HTMLElement, data: DnsResponse) {
  container.innerHTML = "";

  if (data.results.length === 0) {
    container.innerHTML =
      '<p class="text-sm text-zinc-500">No DNS records found for this domain.</p>';
    container.classList.remove("hidden");
    return;
  }

  for (const { type, records } of data.results) {
    const section = document.createElement("div");
    section.className = "rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden";

    const header = document.createElement("div");
    header.className =
      "px-4 py-2 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-700 flex items-center gap-2";
    header.innerHTML = `
      <span class="text-xs font-bold font-mono text-zinc-700 dark:text-zinc-300 bg-zinc-200 dark:bg-zinc-700 px-2 py-0.5 rounded">${type}</span>
      <span class="text-xs text-zinc-600 dark:text-zinc-400">${records.length} record${records.length !== 1 ? "s" : ""}</span>
    `;

    const list = document.createElement("ul");
    list.className = "divide-y divide-zinc-100 dark:divide-zinc-800";

    for (const record of records) {
      const item = document.createElement("li");
      item.className = "px-4 py-2.5 text-sm font-mono text-zinc-800 dark:text-zinc-200 break-all";
      item.textContent = record;
      list.appendChild(item);
    }

    section.appendChild(header);
    section.appendChild(list);
    container.appendChild(section);
  }

  container.classList.remove("hidden");
}

export function mount(container: HTMLElement): void {
  const domainInput = container.querySelector<HTMLInputElement>("[data-domain]");
  const typeSelect = container.querySelector<HTMLSelectElement>("[data-type]");
  const btnLookup = container.querySelector<HTMLButtonElement>("[data-btn-lookup]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const results = container.querySelector<HTMLElement>("[data-results]");

  if (!domainInput || !typeSelect || !btnLookup || !status || !results) return;

  async function lookup() {
    const domain = domainInput.value.trim().toLowerCase().replace(/\.$/, "");
    if (!domain) {
      setStatus(status, "error", "Enter a domain name.");
      return;
    }

    btnLookup.disabled = true;
    results.classList.add("hidden");
    setStatus(status, "loading", "Looking up DNS records…");

    try {
      const type = typeSelect.value;
      const url = new URL(`${API_BASE}/api/dns`);
      url.searchParams.set("domain", domain);
      if (type) url.searchParams.set("type", type);

      const res = await fetch(url.toString());
      const json = await res.json();

      if (!res.ok) {
        setStatus(status, "error", `✕ ${json.error ?? "Lookup failed"}`);
        return;
      }

      setStatus(status, "clear");
      renderResults(results, json as DnsResponse);
    } catch {
      setStatus(status, "error", "✕ Could not reach the lookup service. Is the API running?");
    } finally {
      btnLookup.disabled = false;
    }
  }

  btnLookup.addEventListener("click", lookup);

  domainInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") lookup();
  });
}
