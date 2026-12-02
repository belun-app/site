import { type IpLookupResult, parseIpLookup } from "@belun/tool-engines/utility/ip-address-lookup";
import { copyWithFeedback } from "../../lib/copy";

const PRIMARY = "https://ipwho.is/";
const FALLBACK = "https://ipapi.co/json/";

function setStatus(el: HTMLElement, kind: "error" | "loading" | "clear", message = "") {
  const classes: Record<string, string> = {
    error:
      "text-xs px-3 py-2 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50",
    loading:
      "text-xs px-3 py-2 rounded-lg text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900",
    clear: "",
  };
  el.textContent = message;
  el.className = classes[kind];
}

async function fetchFrom(url: string): Promise<IpLookupResult> {
  const res = await fetch(url);
  const json = await res.json();
  if (json?.success === false) throw new Error(String(json.message ?? "Lookup failed"));
  if (json?.error) throw new Error(String(json.reason ?? "Lookup failed"));
  const result = parseIpLookup(json);
  if (!result.ip) throw new Error("No data returned");
  return result;
}

async function detect(): Promise<IpLookupResult> {
  try {
    return await fetchFrom(PRIMARY);
  } catch {
    return await fetchFrom(FALLBACK);
  }
}

export function mount(container: HTMLElement): void {
  const btnRefresh = container.querySelector<HTMLButtonElement>("[data-refresh]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-copy]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const results = container.querySelector<HTMLElement>("[data-results]");

  if (!status || !results) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    ip: get("data-ip"),
    type: get("data-type"),
    city: get("data-city"),
    country: get("data-country"),
    isp: get("data-isp"),
    timezone: get("data-timezone"),
  };

  let currentIp = "";

  const fill = (el: HTMLElement | null, value: string) => {
    if (el) el.textContent = value || "—";
  };

  function render(data: IpLookupResult) {
    currentIp = data.ip;
    fill(els.ip, data.ip);
    fill(els.type, data.type);
    fill(els.city, [data.city, data.region].filter(Boolean).join(", "));
    fill(els.country, [data.flag, data.country].filter(Boolean).join(" "));
    fill(els.isp, data.isp);
    fill(els.timezone, data.timezone);
    results.classList.remove("hidden");
  }

  async function run() {
    if (btnRefresh) btnRefresh.disabled = true;
    setStatus(status, "loading", "Detecting your IP address…");
    try {
      const data = await detect();
      setStatus(status, "clear");
      render(data);
    } catch {
      setStatus(
        status,
        "error",
        "✕ Could not detect your IP address. Check your connection and try again.",
      );
    } finally {
      if (btnRefresh) btnRefresh.disabled = false;
    }
  }

  btnRefresh?.addEventListener("click", run);

  btnCopy?.addEventListener("click", async () => {
    if (!currentIp) return;
    await copyWithFeedback(btnCopy, currentIp);
  });

  // Show the visitor's IP the moment the page loads.
  run();
}
