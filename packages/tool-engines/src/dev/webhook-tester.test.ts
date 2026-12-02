import { describe, expect, it } from "vitest";
import {
  type CapturedWebhookRequest,
  buildCurlExample,
  buildRequestView,
  detectBodyKind,
  formatBody,
  formatBytes,
  formatRelativeTime,
  isValidBinId,
  toFields,
} from "./webhook-tester.js";

// Bin creation and polling go through fetch in the browser UI layer; no network is used here.
// These tests cover the pure request-view helpers.

describe("isValidBinId", () => {
  it("accepts exactly 16 lowercase hex chars", () => {
    expect(isValidBinId("0123456789abcdef")).toBe(true);
    expect(isValidBinId(" 0123456789abcdef ")).toBe(true);
    expect(isValidBinId("0123456789ABCDEF")).toBe(false);
    expect(isValidBinId("0123456789abcde")).toBe(false);
    expect(isValidBinId("")).toBe(false);
  });
});

describe("formatBytes", () => {
  it("formats sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1048576)).toBe("1.00 MB");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });
});

describe("detectBodyKind", () => {
  it("trusts the content type first", () => {
    expect(detectBodyKind("application/json; charset=utf-8", "x")).toBe("json");
    expect(detectBodyKind("application/x-www-form-urlencoded", "a")).toBe("form");
    expect(detectBodyKind("text/xml", "x")).toBe("xml");
    expect(detectBodyKind("text/html", "x")).toBe("xml");
  });

  it("sniffs the body when the content type is missing or generic", () => {
    expect(detectBodyKind("", "  ")).toBe("empty");
    expect(detectBodyKind("", '{"a":1}')).toBe("json");
    expect(detectBodyKind("text/plain", "[1]")).toBe("json");
    expect(detectBodyKind("", "<a/>")).toBe("xml");
    expect(detectBodyKind("", "a=1&b=two")).toBe("form");
    expect(detectBodyKind("", "hello world")).toBe("text");
  });
});

describe("formatBody", () => {
  it("pretty-prints JSON and flags broken JSON", () => {
    expect(formatBody('{"a":[1,2]}', "application/json")).toEqual({
      kind: "json",
      formatted: '{\n  "a": [\n    1,\n    2\n  ]\n}',
      wellFormed: true,
    });
    expect(formatBody("{oops", "application/json")).toEqual({
      kind: "json",
      formatted: "{oops",
      wellFormed: false,
    });
  });

  it("decodes form bodies (+ as space, percent-escapes, bad escapes kept)", () => {
    const body = "name=John+Doe&city=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0&flag&bad=%E0%A4%A";
    expect(formatBody(body, "application/x-www-form-urlencoded").formatted).toBe(
      "name = John Doe\ncity = Москва\nflag\nbad = %E0%A4%A",
    );
    // without a content type, a key with no "=" makes the sniffer fall back to text
    expect(formatBody(body, "").kind).toBe("text");
  });

  it("indents XML and checks tag balance", () => {
    const r = formatBody('<?xml version="1.0"?><a><b>1</b><c/></a>', "application/xml");
    expect(r.formatted).toBe('<?xml version="1.0"?>\n<a>\n  <b>1</b>\n  <c/>\n</a>');
    expect(r.wellFormed).toBe(true);
    expect(formatBody("<a><b></a>", "text/xml").wellFormed).toBe(false);
  });

  it("returns empty and text bodies as-is", () => {
    expect(formatBody("", "application/json")).toEqual({
      kind: "empty",
      formatted: "",
      wellFormed: true,
    });
    expect(formatBody("plain", "text/plain").formatted).toBe("plain");
  });
});

describe("toFields / buildRequestView", () => {
  it("sorts fields by name", () => {
    expect(toFields({ b: "2", a: "1" })).toEqual([
      { name: "a", value: "1" },
      { name: "b", value: "2" },
    ]);
  });

  it("sorts field names in the given locale", () => {
    const names = (locale: string) => toFields({ z: "", ä: "", a: "" }, locale).map((f) => f.name);
    expect(names("sv")).toEqual(["a", "z", "ä"]);
    expect(names("de")).toEqual(["a", "ä", "z"]);
  });

  it("builds a view with case-insensitive header lookup and placeholders", () => {
    const req: CapturedWebhookRequest = {
      seq: 3,
      method: "POST",
      path: "/hook",
      query: { z: "1" },
      headers: { "Content-Type": "application/json", Host: "x" },
      body: '{"ok":true}',
      bodyBytes: 11,
      truncated: false,
      ip: "203.0.113.5",
      receivedAt: "2024-01-01T00:00:00Z",
    };
    const v = buildRequestView(req);
    expect(v.contentType).toBe("application/json");
    expect(v.userAgent).toBe("—");
    expect(v.sizeLabel).toBe("11 B");
    expect(v.headers.map((h) => h.name)).toEqual(["Content-Type", "Host"]);
    expect(v.body.kind).toBe("json");
    expect(buildRequestView({ ...req, headers: {} }).contentType).toBe("—");
  });
});

describe("formatRelativeTime", () => {
  const t0 = Date.parse("2024-01-01T00:00:00Z");
  const at = "2024-01-01T00:00:00Z";

  it("formats in English", () => {
    expect(formatRelativeTime(at, t0 + 2000, "en")).toBe("just now");
    expect(formatRelativeTime(at, t0 + 30_000, "en")).toBe("30s ago");
    expect(formatRelativeTime(at, t0 + 5 * 60_000, "en")).toBe("5m ago");
    expect(formatRelativeTime(at, t0 + 2 * 3600_000, "en")).toBe("2h ago");
    expect(formatRelativeTime(at, t0 + 125 * 60_000, "en")).toBe("2h 5m ago");
    // clock skew (server ahead of client) never shows negative time
    expect(formatRelativeTime(at, t0 - 10_000, "en")).toBe("just now");
  });

  it("formats in Russian", () => {
    expect(formatRelativeTime(at, t0, "ru")).toBe("только что");
    expect(formatRelativeTime(at, t0 + 30_000, "ru")).toBe("30 с назад");
    expect(formatRelativeTime(at, t0 + 125 * 60_000, "ru")).toBe("2 ч 5 мин назад");
  });

  it("returns unparseable timestamps unchanged", () => {
    expect(formatRelativeTime("garbage", t0, "en")).toBe("garbage");
  });
});

describe("buildCurlExample", () => {
  it("includes the URL, header and JSON body", () => {
    const s = buildCurlExample("https://example.com/b/0123456789abcdef");
    expect(s).toContain("curl -X POST https://example.com/b/0123456789abcdef");
    expect(s).toContain('-H "Content-Type: application/json"');
    expect(s).toContain(`-d '{"event":"test","ok":true}'`);
  });

  it("uses real shell line continuations", () => {
    const s = buildCurlExample("https://example.com/x");
    expect(s).toContain(" \\\n  -H");
    expect(s).not.toContain("\\n");
  });
});
