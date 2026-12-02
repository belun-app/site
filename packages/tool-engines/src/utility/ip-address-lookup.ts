export interface IpLookupResult {
  ip: string;
  type: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  flag: string;
  postal: string;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  isp: string;
  org: string;
  asn: string;
}

const EMPTY: IpLookupResult = {
  ip: "",
  type: "",
  city: "",
  region: "",
  country: "",
  countryCode: "",
  flag: "",
  postal: "",
  latitude: null,
  longitude: null,
  timezone: "",
  isp: "",
  org: "",
  asn: "",
};

const str = (v: unknown): string => (v == null ? "" : String(v).trim());

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Convert a two-letter ISO country code to its flag emoji (regional indicators). */
export function countryFlagEmoji(code: string): string {
  if (!/^[a-z]{2}$/i.test(code)) return "";
  const cc = code.toUpperCase();
  const base = 0x1f1e6; // regional indicator symbol letter A
  return String.fromCodePoint(base + (cc.charCodeAt(0) - 65), base + (cc.charCodeAt(1) - 65));
}

function isValidIpv4(v: string): boolean {
  const parts = v.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    if (p.length > 1 && p.startsWith("0")) return false;
    return Number(p) <= 255;
  });
}

function isValidIpv6(input: string): boolean {
  if (!input.includes(":")) return false;
  // RFC 4291 §2.2 form 3: the last 32 bits may be written as dotted IPv4
  // (::ffff:192.168.1.1). Swap it for two hex groups and validate the rest as usual.
  let v = input;
  const embedded = v.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (embedded) {
    if (!isValidIpv4(embedded[2])) return false;
    v = `${embedded[1]}0:0`;
  }
  const halves = v.split("::");
  if (halves.length > 2) return false;
  const group = (g: string) => /^[0-9a-fA-F]{1,4}$/.test(g);
  const head = halves[0] ? halves[0].split(":") : [];
  if (halves.length === 1) {
    return head.length === 8 && head.every(group);
  }
  const tail = halves[1] ? halves[1].split(":") : [];
  const all = [...head, ...tail];
  return all.length <= 7 && all.every(group);
}

/** True when the string is a syntactically valid IPv4 or IPv6 address. */
export function isValidIp(value: string): boolean {
  const v = value.trim();
  return isValidIpv4(v) || isValidIpv6(v);
}

/**
 * Normalise a raw geo-IP API response into a flat, predictable result.
 * Understands both the nested ipwho.is shape and the flat ipapi.co shape.
 * Returns zero-values for empty or unrecognised input — never throws.
 */
export function parseIpLookup(raw: unknown): IpLookupResult {
  if (!raw || typeof raw !== "object") return { ...EMPTY };
  const d = raw as Record<string, unknown>;

  const ip = str(d.ip);
  if (!ip) return { ...EMPTY };

  const country = d.country as unknown;
  const countryStr = str(country);
  const countryCode = (
    str(d.country_code) || (countryStr.length === 2 ? countryStr : "")
  ).toUpperCase();
  const countryName = str(d.country_name) || (countryStr.length > 2 ? countryStr : "");

  const tz = d.timezone;
  const timezone = typeof tz === "string" ? tz : str((tz as Record<string, unknown> | null)?.id);

  const conn = (d.connection as Record<string, unknown> | undefined) ?? {};
  const isp = str(conn.isp) || str(d.isp) || str(conn.org) || str(d.org);
  const org = str(conn.org) || str(d.org) || str(conn.isp);

  const asnRaw = conn.asn ?? d.asn;
  let asn = "";
  if (typeof asnRaw === "number") asn = `AS${asnRaw}`;
  else if (asnRaw != null && asnRaw !== "") asn = str(asnRaw);

  const flagObj = d.flag as Record<string, unknown> | undefined;
  const flag =
    flagObj && typeof flagObj === "object" && flagObj.emoji
      ? str(flagObj.emoji)
      : countryFlagEmoji(countryCode);

  return {
    ip,
    type: str(d.type) || str(d.version),
    city: str(d.city),
    region: str(d.region) || str(d.region_name),
    country: countryName,
    countryCode,
    flag,
    postal: str(d.postal) || str(d.zip),
    latitude: num(d.latitude),
    longitude: num(d.longitude),
    timezone,
    isp,
    org,
    asn,
  };
}
