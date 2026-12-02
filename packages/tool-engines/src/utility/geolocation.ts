/**
 * Formatting helpers for a Geolocation API position: coordinates, accuracy, speed, compass
 * direction, a map link and error messages.
 */

export interface GeoResult {
  latitude: number | null;
  longitude: number | null;
  /** Radius of 68% confidence around lat/lon, in metres. */
  accuracy: number | null;
  /** Metres above the WGS84 ellipsoid, or null when unavailable. */
  altitude: number | null;
  altitudeAccuracy: number | null;
  /** Direction of travel in degrees clockwise from true north. */
  heading: number | null;
  /** Ground speed in metres per second. */
  speed: number | null;
  /** Epoch milliseconds when the position was acquired. */
  timestamp: number | null;
}

const EMPTY: GeoResult = {
  latitude: null,
  longitude: null,
  accuracy: null,
  altitude: null,
  altitudeAccuracy: null,
  heading: null,
  speed: null,
  timestamp: null,
};

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Minimal structural shape of the browser's GeolocationPosition. */
export interface PositionLike {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude: number | null;
    altitudeAccuracy: number | null;
    heading: number | null;
    speed: number | null;
  };
  timestamp: number;
}

/**
 * Flatten a browser GeolocationPosition into a predictable, serialisable result.
 * Returns all-null values for missing input — never throws.
 */
export function formatPosition(position: PositionLike | null | undefined): GeoResult {
  if (!position || typeof position !== "object" || !position.coords) return { ...EMPTY };
  const c = position.coords;
  return {
    latitude: num(c.latitude),
    longitude: num(c.longitude),
    accuracy: num(c.accuracy),
    altitude: num(c.altitude),
    altitudeAccuracy: num(c.altitudeAccuracy),
    heading: num(c.heading),
    speed: num(c.speed),
    timestamp: num(position.timestamp),
  };
}

/** Human-readable distance: metres under 1 km, otherwise kilometres. */
export function formatMeters(meters: number | null): string {
  if (meters == null) return "—";
  // Compare the rounded value, so 999.7 m reads "1.00 km" rather than "1000 m".
  if (Math.round(meters) < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 2 : 1)} km`;
}

/** Convert a speed in metres per second to km/h with one decimal. */
export function speedKmh(mps: number | null): string {
  if (mps == null) return "—";
  return `${(mps * 3.6).toFixed(1)} km/h`;
}

/** Compass direction from a heading in degrees, e.g. 45 → "NE". */
export function compassDirection(heading: number | null): string {
  if (heading == null || !Number.isFinite(heading)) return "—";
  const points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const idx = Math.round((((heading % 360) + 360) % 360) / 45) % 8;
  return points[idx];
}

/** OpenStreetMap link centred on the given coordinates. */
export function osmUrl(lat: number, lon: number, zoom = 15): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${zoom}/${lat}/${lon}`;
}

/**
 * Plain-language explanation for each Geolocation API error code.
 * 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT.
 */
export function geolocationErrorMessage(code: number): string {
  switch (code) {
    case 1:
      return "Permission denied. You blocked location access, or the browser requires a secure (HTTPS) connection.";
    case 2:
      return "Position unavailable. No GPS, Wi-Fi, or network signal could fix your location.";
    case 3:
      return "Request timed out before a location could be determined. Try again.";
    default:
      return "Could not determine your location.";
  }
}
