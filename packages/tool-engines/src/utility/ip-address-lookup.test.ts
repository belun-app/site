import { describe, expect, it } from "vitest";
import { countryFlagEmoji, isValidIp, parseIpLookup } from "./ip-address-lookup.js";

// The network fetch lives in the mount; these tests feed recorded API response shapes.

describe("countryFlagEmoji", () => {
  it("builds regional-indicator flags", () => {
    expect(countryFlagEmoji("US")).toBe("🇺🇸");
    expect(countryFlagEmoji("by")).toBe("🇧🇾");
    expect(countryFlagEmoji("de")).toBe("\u{1F1E9}\u{1F1EA}");
  });

  it("returns '' for anything that is not two ASCII letters", () => {
    expect(countryFlagEmoji("")).toBe("");
    expect(countryFlagEmoji("USA")).toBe("");
    expect(countryFlagEmoji("1a")).toBe("");
    expect(countryFlagEmoji("ру")).toBe("");
  });
});

describe("isValidIp", () => {
  it("accepts valid IPv4", () => {
    for (const ip of ["0.0.0.0", "8.8.8.8", "192.168.1.1", "255.255.255.255", " 10.0.0.1 "]) {
      expect(isValidIp(ip)).toBe(true);
    }
  });

  it("rejects malformed IPv4", () => {
    for (const ip of ["256.1.1.1", "1.2.3", "1.2.3.4.5", "01.2.3.4", "a.b.c.d", "1..3.4", ""]) {
      expect(isValidIp(ip)).toBe(false);
    }
  });

  it("accepts full and compressed IPv6", () => {
    for (const ip of [
      "2001:0db8:85a3:0000:0000:8a2e:0370:7334",
      "2001:db8::1",
      "::1",
      "::",
      "fe80::",
      "1:2:3:4:5:6:7::",
    ]) {
      expect(isValidIp(ip)).toBe(true);
    }
  });

  it("rejects malformed IPv6", () => {
    for (const ip of [
      "2001:db8::1::1",
      "12345::1",
      "1:2:3:4:5:6:7",
      "1:2:3:4:5:6:7:8:9",
      "g::1",
      ":1:2",
    ]) {
      expect(isValidIp(ip)).toBe(false);
    }
  });

  it("accepts IPv4-mapped IPv6 such as ::ffff:192.168.1.1", () => {
    expect(isValidIp("::ffff:192.168.1.1")).toBe(true);
  });
});

describe("parseIpLookup", () => {
  it("returns the empty result for empty / non-object / ip-less input", () => {
    for (const raw of [null, undefined, "8.8.8.8", 42, {}, { city: "X" }]) {
      const r = parseIpLookup(raw);
      expect(r.ip).toBe("");
      expect(r.latitude).toBeNull();
    }
  });

  it("parses the nested ipwho.is shape", () => {
    const r = parseIpLookup({
      ip: "8.8.8.8",
      success: true,
      type: "IPv4",
      country: "United States",
      country_code: "US",
      region: "California",
      city: "Mountain View",
      postal: "94043",
      latitude: 37.386,
      longitude: -122.0838,
      flag: { emoji: "🇺🇸" },
      connection: { asn: 15169, org: "Google LLC", isp: "Google LLC" },
      timezone: { id: "America/Los_Angeles" },
    });
    expect(r).toEqual({
      ip: "8.8.8.8",
      type: "IPv4",
      city: "Mountain View",
      region: "California",
      country: "United States",
      countryCode: "US",
      flag: "🇺🇸",
      postal: "94043",
      latitude: 37.386,
      longitude: -122.0838,
      timezone: "America/Los_Angeles",
      isp: "Google LLC",
      org: "Google LLC",
      asn: "AS15169",
    });
  });

  it("parses the flat ipapi.co shape and derives the flag", () => {
    const r = parseIpLookup({
      ip: "203.0.113.7",
      version: "IPv4",
      city: "Exampleville",
      region: "Example Region",
      country: "NZ",
      country_name: "New Zealand",
      postal: "1010",
      latitude: "-36.85",
      longitude: "174.7633",
      timezone: "Pacific/Auckland",
      asn: "AS64500",
      org: "Example Networks Ltd",
    });
    expect(r).toMatchObject({
      type: "IPv4",
      country: "New Zealand",
      countryCode: "NZ",
      flag: "🇳🇿",
      latitude: -36.85,
      longitude: 174.7633,
      timezone: "Pacific/Auckland",
      asn: "AS64500",
      isp: "Example Networks Ltd",
      org: "Example Networks Ltd",
    });
  });

  it("trims strings, nulls bad coordinates and blanks a missing ASN", () => {
    const r = parseIpLookup({
      ip: "  1.1.1.1 ",
      country_code: "au",
      latitude: "",
      longitude: "abc",
      zip: "2000",
      region_name: "NSW",
    });
    expect(r).toMatchObject({
      ip: "1.1.1.1",
      countryCode: "AU",
      flag: "🇦🇺",
      latitude: null,
      longitude: null,
      postal: "2000",
      region: "NSW",
      asn: "",
      timezone: "",
    });
  });
});
