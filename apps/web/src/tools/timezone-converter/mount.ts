import {
  COMMON_TIMEZONES,
  type ZoneTime,
  convertToZones,
  getLocalTimeZone,
  getZoneWallFields,
  isValidTimeZone,
  prettyZoneName,
  zonedWallTimeToEpoch,
} from "@belun/tool-engines/utility/timezone-converter";

const ZONES_KEY = "belun:timezone-converter:zones";
const HOUR12_KEY = "belun:timezone-converter:hour12";

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable — run without persistence
  }
}

/** Full IANA list when the browser exposes it, otherwise the curated fallback. */
function allZoneIds(): string[] {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.("timeZone");
  if (Array.isArray(supported) && supported.length > 0) return supported;
  return COMMON_TIMEZONES.map((z) => z.id);
}

function uniqueValid(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!seen.has(id) && isValidTimeZone(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** Parse a stored zone list, tolerating missing or corrupt data. */
function parseStoredZones(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);

  const dateInput = $<HTMLInputElement>("[data-date]");
  const timeInput = $<HTMLInputElement>("[data-time]");
  const sourceSelect = $<HTMLSelectElement>("[data-source-zone]");
  const nowBtn = $<HTMLButtonElement>("[data-now]");
  const hour12Toggle = $<HTMLInputElement>("[data-hour12]");
  const addSelect = $<HTMLSelectElement>("[data-add-zone]");
  const addBtn = $<HTMLButtonElement>("[data-add-btn]");
  const list = $<HTMLElement>("[data-zones]");
  const empty = $<HTMLElement>("[data-empty]");

  if (!dateInput || !timeInput || !sourceSelect || !list) return;

  const locale = container.dataset.locale || "en-US";
  const nextDayLabel = container.dataset.dayNext || "Next day";
  const prevDayLabel = container.dataset.dayPrev || "Previous day";
  const removeLabel = container.dataset.removeLabel || "Remove";

  const zoneIds = allZoneIds();

  // ── State ────────────────────────────────────────────────────────────────
  let sourceZone = getLocalTimeZone();
  let hour12 = lsGet(HOUR12_KEY) === "1";
  let live = true; // follow the wall clock until the user pins a specific time

  let zones = uniqueValid(parseStoredZones(lsGet(ZONES_KEY)));
  if (zones.length === 0) {
    zones = uniqueValid([
      sourceZone,
      "UTC",
      "America/New_York",
      "Europe/London",
      "Asia/Tokyo",
    ]).filter((z) => z !== sourceZone);
  }

  function persistZones() {
    lsSet(ZONES_KEY, JSON.stringify(zones));
  }

  // ── Populate the zone <select>s ────────────────────────────────────────────
  function fillSelect(select: HTMLSelectElement, selected?: string) {
    const frag = document.createDocumentFragment();
    for (const id of zoneIds) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = prettyZoneName(id);
      if (selected && id === selected) opt.selected = true;
      frag.appendChild(opt);
    }
    select.appendChild(frag);
  }
  fillSelect(sourceSelect, sourceZone);
  if (addSelect) fillSelect(addSelect);

  if (hour12Toggle) hour12Toggle.checked = hour12;

  // ── Current instant ────────────────────────────────────────────────────────
  function currentEpoch(): number {
    if (live) return Date.now();
    const parts = convertibleWallEpoch();
    return Number.isFinite(parts) ? parts : Date.now();
  }

  function convertibleWallEpoch(): number {
    const d = dateInput?.value || "";
    const t = timeInput?.value || "";
    if (!d || !t) return Number.NaN;
    // Interpret the input fields as wall time in the source zone.
    return zonedWallTimeToEpoch(d, t, sourceZone);
  }

  function syncInputsToNow() {
    const fields = getZoneWallFields(sourceZone, Date.now());
    if (dateInput) dateInput.value = fields.date;
    if (timeInput) timeInput.value = fields.time;
  }

  function dayBadge(diff: number): string {
    if (diff === 1) return nextDayLabel;
    if (diff === -1) return prevDayLabel;
    if (diff > 1) return `+${diff}`;
    if (diff < -1) return String(diff);
    return "";
  }

  function render() {
    const epoch = currentEpoch();
    const results = convertToZones(epoch, zones, {
      hour12,
      locale,
      referenceTimeZone: sourceZone,
    });

    if (empty) empty.classList.toggle("hidden", results.length > 0);

    list.innerHTML = results.map((r) => cardHtml(r)).join("");
  }

  function cardHtml(r: ZoneTime): string {
    const badge = dayBadge(r.dayDiff);
    const badgeHtml = badge
      ? `<span class="inline-block ml-2 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[11px] font-medium align-middle">${badge}</span>`
      : "";
    const meta = r.isValid ? `${r.date} · ${r.offsetLabel}` : "—";
    return `<div class="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3">
      <div class="min-w-0">
        <div class="text-sm font-medium truncate">${prettyZoneName(r.timeZone)}</div>
        <div class="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">${meta}${badgeHtml}</div>
      </div>
      <div class="flex items-center gap-3 flex-none">
        <div class="text-xl sm:text-2xl font-mono tabular-nums">${r.time || "—"}</div>
        <button type="button" data-remove data-zone="${r.timeZone}" aria-label="${removeLabel} ${prettyZoneName(r.timeZone)}" class="w-8 h-8 grid place-items-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">✕</button>
      </div>
    </div>`;
  }

  // ── Events ──────────────────────────────────────────────────────────────────
  list.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-remove]");
    if (!btn) return;
    const id = btn.dataset.zone;
    if (!id) return;
    zones = zones.filter((z) => z !== id);
    persistZones();
    render();
  });

  addBtn?.addEventListener("click", () => {
    const id = addSelect?.value;
    if (!id || zones.includes(id) || !isValidTimeZone(id)) return;
    zones.push(id);
    persistZones();
    render();
  });

  sourceSelect.addEventListener("change", () => {
    sourceZone = sourceSelect.value;
    if (live) syncInputsToNow();
    render();
  });

  nowBtn?.addEventListener("click", () => {
    live = true;
    syncInputsToNow();
    render();
  });

  for (const input of [dateInput, timeInput]) {
    input.addEventListener("input", () => {
      live = false; // the user pinned a specific moment
      render();
    });
  }

  hour12Toggle?.addEventListener("change", () => {
    hour12 = hour12Toggle.checked;
    lsSet(HOUR12_KEY, hour12 ? "1" : "0");
    render();
  });

  // ── Live tick ────────────────────────────────────────────────────────────────
  window.setInterval(() => {
    if (!live) return;
    syncInputsToNow();
    render();
  }, 1000);

  // ── Init ─────────────────────────────────────────────────────────────────────
  syncInputsToNow();
  render();
}
