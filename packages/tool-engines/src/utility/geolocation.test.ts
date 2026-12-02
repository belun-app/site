import { describe, expect, it } from "vitest";
import {
  type PositionLike,
  compassDirection,
  formatMeters,
  formatPosition,
  geolocationErrorMessage,
  osmUrl,
  speedKmh,
} from "./geolocation.js";

// navigator.geolocation itself is browser-bound (mount only); these helpers format its output.

describe("formatPosition", () => {
  it("flattens a GeolocationPosition", () => {
    const pos: PositionLike = {
      coords: {
        latitude: 51.4779,
        longitude: -0.0015,
        accuracy: 25,
        altitude: 220.5,
        altitudeAccuracy: 10,
        heading: 90,
        speed: 1.5,
      },
      timestamp: 1_700_000_000_000,
    };
    expect(formatPosition(pos)).toEqual({
      latitude: 51.4779,
      longitude: -0.0015,
      accuracy: 25,
      altitude: 220.5,
      altitudeAccuracy: 10,
      heading: 90,
      speed: 1.5,
      timestamp: 1_700_000_000_000,
    });
  });

  it("keeps nulls for unavailable fields and drops NaN", () => {
    const r = formatPosition({
      coords: {
        latitude: 0,
        longitude: 0,
        accuracy: 1000,
        altitude: null,
        altitudeAccuracy: null,
        heading: Number.NaN,
        speed: null,
      },
      timestamp: 0,
    });
    expect(r).toMatchObject({
      latitude: 0,
      longitude: 0,
      altitude: null,
      heading: null,
      timestamp: 0,
    });
  });

  it("returns all nulls for missing input", () => {
    for (const r of [
      formatPosition(null),
      formatPosition(undefined),
      formatPosition({} as PositionLike),
    ]) {
      expect(Object.values(r).every((v) => v === null)).toBe(true);
    }
  });
});

describe("formatMeters / speedKmh", () => {
  it("uses metres under 1 km and km above", () => {
    expect(formatMeters(null)).toBe("—");
    expect(formatMeters(0)).toBe("0 m");
    expect(formatMeters(12.4)).toBe("12 m");
    expect(formatMeters(1500)).toBe("1.50 km");
    expect(formatMeters(9999)).toBe("10.00 km");
    expect(formatMeters(10_000)).toBe("10.0 km");
    expect(formatMeters(123_456)).toBe("123.5 km");
  });

  it("never prints 1000 m", () => {
    expect(formatMeters(999.7)).toBe("1.00 km");
  });

  it("converts m/s to km/h", () => {
    expect(speedKmh(null)).toBe("—");
    expect(speedKmh(0)).toBe("0.0 km/h");
    // 10 m/s * 3.6 = 36 km/h
    expect(speedKmh(10)).toBe("36.0 km/h");
    expect(speedKmh(1.5)).toBe("5.4 km/h");
  });
});

describe("compassDirection", () => {
  it("maps headings to 8 compass points with wrap-around", () => {
    expect(compassDirection(0)).toBe("N");
    expect(compassDirection(45)).toBe("NE");
    expect(compassDirection(90)).toBe("E");
    expect(compassDirection(180)).toBe("S");
    expect(compassDirection(270)).toBe("W");
    expect(compassDirection(337.4)).toBe("NW");
    expect(compassDirection(350)).toBe("N");
    expect(compassDirection(-45)).toBe("NW");
    expect(compassDirection(720 + 90)).toBe("E");
  });

  it("returns a dash for null / non-finite headings", () => {
    expect(compassDirection(null)).toBe("—");
    expect(compassDirection(Number.NaN)).toBe("—");
  });
});

describe("osmUrl / geolocationErrorMessage", () => {
  it("builds an OpenStreetMap link", () => {
    expect(osmUrl(51.48, -0.0015)).toBe(
      "https://www.openstreetmap.org/?mlat=51.48&mlon=-0.0015#map=15/51.48/-0.0015",
    );
    expect(osmUrl(-33.86, 151.2, 10)).toContain("#map=10/-33.86/151.2");
  });

  it("explains each Geolocation API error code", () => {
    expect(geolocationErrorMessage(1)).toMatch(/Permission denied/);
    expect(geolocationErrorMessage(2)).toMatch(/Position unavailable/);
    expect(geolocationErrorMessage(3)).toMatch(/timed out/);
    expect(geolocationErrorMessage(0)).toBe("Could not determine your location.");
  });
});
