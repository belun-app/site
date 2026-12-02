import {
  type GeoResult,
  compassDirection,
  formatPosition,
  geolocationErrorMessage,
  osmUrl,
} from "@belun/tool-engines/utility/geolocation";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt, formatNumber, pageLocale } from "../../lib/num";

const COMPASS_EN = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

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

/** Build the plain object the browser handed back — coords are non-enumerable on the live object. */
function rawResponse(position: GeolocationPosition): Record<string, unknown> {
  const c = position.coords;
  return {
    coords: {
      latitude: c.latitude,
      longitude: c.longitude,
      accuracy: c.accuracy,
      altitude: c.altitude,
      altitudeAccuracy: c.altitudeAccuracy,
      heading: c.heading,
      speed: c.speed,
    },
    timestamp: position.timestamp,
  };
}

export function mount(container: HTMLElement): void {
  const btnDetect = container.querySelector<HTMLButtonElement>("[data-detect]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const results = container.querySelector<HTMLElement>("[data-results]");
  const raw = container.querySelector<HTMLElement>("[data-raw]");
  const btnCopyRaw = container.querySelector<HTMLButtonElement>("[data-copy-raw]");
  const mapLink = container.querySelector<HTMLAnchorElement>("[data-map]");

  if (!btnDetect || !status || !results) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    latitude: get("data-latitude"),
    longitude: get("data-longitude"),
    accuracy: get("data-accuracy"),
    altitude: get("data-altitude"),
    altitudeAccuracy: get("data-altitude-accuracy"),
    heading: get("data-heading"),
    speed: get("data-speed"),
    timestamp: get("data-timestamp"),
  };

  // Units and fallback texts come from the page (EN defaults).
  const d = container.dataset;
  const unit = { m: d.unitM ?? "m", km: d.unitKm ?? "km", kmh: d.unitKmh ?? "km/h" };
  const notAvailable = d.msgNotAvailable ?? "Not available";
  const notMoving = d.msgNotMoving ?? "Not moving";
  const compass = (d.compass ?? COMPASS_EN.join("|")).split("|");

  /** 999.7 m reads "1.00 km" (compare the rounded value), like the engine's formatMeters. */
  const meters = (m: number) =>
    Math.round(m) < 1000
      ? `${formatInt(Math.round(m))} ${unit.m}`
      : `${formatNumber(m / 1000, { decimals: m < 10000 ? 2 : 1 })} ${unit.km}`;
  const kmh = (mps: number) => `${formatNumber(mps * 3.6, { decimals: 1 })} ${unit.kmh}`;
  const direction = (heading: number) => {
    const en = compassDirection(heading);
    return compass[COMPASS_EN.indexOf(en)] ?? en;
  };

  const fill = (el: HTMLElement | null, value: string) => {
    if (el) el.textContent = value || "—";
  };

  function render(data: GeoResult) {
    const lat = data.latitude;
    const lon = data.longitude;
    fill(els.latitude, lat != null ? lat.toFixed(6) : "");
    fill(els.longitude, lon != null ? lon.toFixed(6) : "");
    fill(els.accuracy, data.accuracy != null ? `± ${meters(data.accuracy)}` : "");
    fill(els.altitude, data.altitude != null ? meters(data.altitude) : notAvailable);
    fill(
      els.altitudeAccuracy,
      data.altitudeAccuracy != null ? `± ${meters(data.altitudeAccuracy)}` : notAvailable,
    );
    fill(
      els.heading,
      data.heading != null
        ? `${formatInt(Math.round(data.heading))}° (${direction(data.heading)})`
        : notMoving,
    );
    fill(els.speed, data.speed != null ? kmh(data.speed) : notMoving);
    fill(
      els.timestamp,
      data.timestamp != null ? new Date(data.timestamp).toLocaleString(pageLocale()) : "",
    );

    if (lat != null && lon != null && mapLink) {
      mapLink.href = osmUrl(lat, lon);
      mapLink.classList.remove("hidden");
    } else if (mapLink) {
      mapLink.classList.add("hidden");
    }

    results.classList.remove("hidden");
  }

  function detect() {
    if (!("geolocation" in navigator)) {
      setStatus(status, "error", "✕ Your browser does not support the Geolocation API.");
      return;
    }
    btnDetect.disabled = true;
    setStatus(
      status,
      "loading",
      "Requesting your location… allow the permission prompt to continue.",
    );

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setStatus(status, "clear");
        render(formatPosition(position));
        if (raw) raw.textContent = JSON.stringify(rawResponse(position), null, 2);
        btnDetect.disabled = false;
        btnDetect.textContent = btnDetect.dataset.againLabel ?? "Update location";
      },
      (error) => {
        setStatus(status, "error", `✕ ${geolocationErrorMessage(error.code)}`);
        btnDetect.disabled = false;
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  btnDetect.addEventListener("click", detect);

  btnCopyRaw?.addEventListener("click", async () => {
    if (!raw?.textContent) return;
    await copyWithFeedback(btnCopyRaw, raw.textContent);
  });
}
