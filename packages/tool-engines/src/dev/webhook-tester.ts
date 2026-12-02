/**
 * Display helpers for captured webhook requests: body type detection and pretty-printing
 * (JSON, form, XML, text), header and query tables, relative times and a curl command.
 */

export type WebhookBodyKind = "empty" | "json" | "form" | "xml" | "text";

export interface WebhookField {
  name: string;
  value: string;
}

export interface WebhookBodyView {
  kind: WebhookBodyKind;
  formatted: string;
  /** False when the body claims to be JSON or XML but does not parse. */
  wellFormed: boolean;
}

export interface CapturedWebhookRequest {
  seq: number;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: string;
  bodyBytes: number;
  truncated: boolean;
  ip: string;
  receivedAt: string;
}

export interface WebhookRequestView {
  seq: number;
  method: string;
  path: string;
  receivedAt: string;
  sizeLabel: string;
  contentType: string;
  userAgent: string;
  ip: string;
  truncated: boolean;
  headers: WebhookField[];
  query: WebhookField[];
  body: WebhookBodyView;
}

const BIN_ID_RE = /^[0-9a-f]{16}$/;

export function isValidBinId(id: string): boolean {
  return BIN_ID_RE.test(id.trim());
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function headerValue(headers: Record<string, string>, name: string): string {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return "";
}

export function detectBodyKind(contentType: string, body: string): WebhookBodyKind {
  const trimmed = body.trim();
  if (!trimmed) return "empty";

  const type = contentType.toLowerCase();
  if (type.includes("json")) return "json";
  if (type.includes("x-www-form-urlencoded")) return "form";
  if (type.includes("xml") || type.includes("html")) return "xml";

  // Content-Type lies often enough that sniffing the first character pays off.
  const first = trimmed[0];
  if (first === "{" || first === "[") return "json";
  if (first === "<") return "xml";
  if (/^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(trimmed)) return "form";
  return "text";
}

function formatForm(body: string): string {
  const pairs = body.trim().split("&").filter(Boolean);
  const decode = (part: string) => {
    try {
      return decodeURIComponent(part.replace(/\+/g, " "));
    } catch {
      return part;
    }
  };
  return pairs
    .map((pair) => {
      const eq = pair.indexOf("=");
      if (eq === -1) return decode(pair);
      return `${decode(pair.slice(0, eq))} = ${decode(pair.slice(eq + 1))}`;
    })
    .join("\n");
}

function formatXml(xml: string): string {
  const lines = xml.trim().replace(/>\s+</g, "><").replace(/></g, ">\n<").split("\n");
  const out: string[] = [];
  let depth = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const isClosing = line.startsWith("</");
    const isSelfContained =
      line.startsWith("<?") ||
      line.startsWith("<!") ||
      line.endsWith("/>") ||
      /^<([^\s/>]+)[^>]*>.*<\/\1>$/.test(line);

    if (isClosing) depth = Math.max(0, depth - 1);
    out.push("  ".repeat(depth) + line);
    if (!isClosing && !isSelfContained) depth += 1;
  }

  return out.join("\n");
}

export function formatBody(body: string, contentType: string): WebhookBodyView {
  const kind = detectBodyKind(contentType, body);

  if (kind === "empty") {
    return { kind, formatted: "", wellFormed: true };
  }

  if (kind === "json") {
    try {
      return { kind, formatted: JSON.stringify(JSON.parse(body), null, 2), wellFormed: true };
    } catch {
      return { kind, formatted: body, wellFormed: false };
    }
  }

  if (kind === "form") {
    return { kind, formatted: formatForm(body), wellFormed: true };
  }

  if (kind === "xml") {
    const open = (body.match(/<[^!?/][^>]*>/g) ?? []).length;
    const close = (body.match(/<\/[^>]+>/g) ?? []).length;
    const selfClosing = (body.match(/<[^>]+\/>/g) ?? []).length;
    return { kind, formatted: formatXml(body), wellFormed: open - selfClosing === close };
  }

  return { kind, formatted: body, wellFormed: true };
}

/**
 * Name/value pairs sorted by name. `locale` (BCP 47) sets the alphabetical order; default
 * the host's default locale.
 */
export function toFields(
  record: Record<string, string>,
  locale?: string | string[],
): WebhookField[] {
  const compare = textCompare(locale);
  return Object.entries(record)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => compare(a.name, b.name));
}

/** String comparison for the locale; an invalid locale falls back to the host default. */
function textCompare(locale?: string | string[]): (a: string, b: string) => number {
  try {
    return new Intl.Collator(locale).compare;
  } catch {
    return new Intl.Collator().compare;
  }
}

export function buildRequestView(request: CapturedWebhookRequest): WebhookRequestView {
  const contentType = headerValue(request.headers, "content-type");
  return {
    seq: request.seq,
    method: request.method,
    path: request.path,
    receivedAt: request.receivedAt,
    sizeLabel: formatBytes(request.bodyBytes),
    contentType: contentType || "—",
    userAgent: headerValue(request.headers, "user-agent") || "—",
    ip: request.ip,
    truncated: request.truncated,
    headers: toFields(request.headers),
    query: toFields(request.query),
    body: formatBody(request.body, contentType),
  };
}

export function formatRelativeTime(receivedAt: string, nowMs: number, lang: "en" | "ru"): string {
  const then = Date.parse(receivedAt);
  if (Number.isNaN(then)) return receivedAt;

  const seconds = Math.max(0, Math.round((nowMs - then) / 1000));
  if (seconds < 5) return lang === "ru" ? "только что" : "just now";
  if (seconds < 60) return lang === "ru" ? `${seconds} с назад` : `${seconds}s ago`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return lang === "ru" ? `${minutes} мин назад` : `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (lang === "ru") {
    return restMinutes ? `${hours} ч ${restMinutes} мин назад` : `${hours} ч назад`;
  }
  return restMinutes ? `${hours}h ${restMinutes}m ago` : `${hours}h ago`;
}

export function buildCurlExample(url: string): string {
  // each line ends in a backslash + real newline (a shell line continuation)
  return `curl -X POST ${url} \\\n  -H "Content-Type: application/json" \\\n  -d '{"event":"test","ok":true}'`;
}
