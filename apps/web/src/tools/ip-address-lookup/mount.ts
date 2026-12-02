import { type IpLookupResult, parseIpLookup } from "@belun/tool-engines/utility/ip-address-lookup";
import { bindCopy } from "../../lib/copy";

const PRIMARY = "https://ipwho.is";
const FALLBACK = "https://ipapi.co";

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
  // ipwho.is signals failure with success:false; ipapi.co with error:true
  if (json?.success === false) throw new Error(String(json.message ?? "Lookup failed"));
  if (json?.error) throw new Error(String(json.reason ?? "Lookup failed"));
  const result = parseIpLookup(json);
  if (!result.ip) throw new Error("No data returned");
  return result;
}

async function lookup(query: string): Promise<IpLookupResult> {
  const q = query.trim();
  const primaryUrl = q ? `${PRIMARY}/${encodeURIComponent(q)}` : `${PRIMARY}/`;
  try {
    return await fetchFrom(primaryUrl);
  } catch {
    const fallbackUrl = q ? `${FALLBACK}/${encodeURIComponent(q)}/json/` : `${FALLBACK}/json/`;
    return await fetchFrom(fallbackUrl);
  }
}

export function mount(container: HTMLElement): void {
  const queryInput = container.querySelector<HTMLInputElement>("[data-query]");
  const btnLookup = container.querySelector<HTMLButtonElement>("[data-btn-lookup]");
  const btnMyIp = container.querySelector<HTMLButtonElement>("[data-btn-myip]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const results = container.querySelector<HTMLElement>("[data-results]");
  const mapLink = container.querySelector<HTMLAnchorElement>("[data-map]");

  if (!queryInput || !btnLookup || !btnMyIp || !status || !results) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    ip: get("data-ip"),
    type: get("data-type"),
    city: get("data-city"),
    region: get("data-region"),
    country: get("data-country"),
    postal: get("data-postal"),
    timezone: get("data-timezone"),
    isp: get("data-isp"),
    org: get("data-org"),
    asn: get("data-asn"),
    coords: get("data-coords"),
  };

  let currentIp = "";

  function fill(el: HTMLElement | null, value: string) {
    if (el) el.textContent = value || "—";
  }

  function render(data: IpLookupResult) {
    currentIp = data.ip;
    fill(els.ip, data.ip);
    fill(els.type, data.type);
    fill(els.city, data.city);
    fill(els.region, data.region);
    fill(els.country, [data.flag, data.country].filter(Boolean).join(" "));
    fill(els.postal, data.postal);
    fill(els.timezone, data.timezone);
    fill(els.isp, data.isp);
    fill(els.org, data.org);
    fill(els.asn, data.asn);

    if (data.latitude != null && data.longitude != null) {
      const lat = data.latitude.toFixed(4);
      const lon = data.longitude.toFixed(4);
      fill(els.coords, `${lat}, ${lon}`);
      if (mapLink) {
        mapLink.href = `https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=11/${data.latitude}/${data.longitude}`;
        mapLink.classList.remove("hidden");
      }
    } else {
      fill(els.coords, "");
      if (mapLink) mapLink.classList.add("hidden");
    }

    results.classList.remove("hidden");
  }

  async function run(query: string) {
    btnLookup.disabled = true;
    btnMyIp.disabled = true;
    setStatus(status, "loading", query ? `Looking up ${query}…` : "Detecting your IP address…");
    try {
      const data = await lookup(query);
      setStatus(status, "clear");
      render(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Lookup failed";
      setStatus(status, "error", `✕ ${message}. Try again or check the address.`);
    } finally {
      btnLookup.disabled = false;
      btnMyIp.disabled = false;
    }
  }

  btnLookup.addEventListener("click", () => run(queryInput.value));
  btnMyIp.addEventListener("click", () => {
    queryInput.value = "";
    run("");
  });
  queryInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run(queryInput.value);
  });

  bindCopy(btnCopy, () => currentIp);

  // Auto-detect the visitor's own IP on load.
  run("");
}
