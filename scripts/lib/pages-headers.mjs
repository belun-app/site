/**
 * A small model of Cloudflare Pages `_headers` (developers.cloudflare.com/pages/configuration/headers/),
 * so the framing policy in apps/web/public/_headers can be tested without a
 * deploy (`astro preview` ignores the file).
 *
 * Semantics modelled:
 *  - a rule is a URL pattern line followed by indented `Name: value` lines;
 *    `#` lines are comments;
 *  - a request inherits the headers of EVERY rule whose pattern matches, in
 *    file order; a header set twice is joined with ", ";
 *  - `! Name` removes what earlier rules added (a detach above the rule it is
 *    meant to override has no effect);
 *  - `*` (one per pattern) greedily matches any characters, `:name` matches one
 *    path segment; patterns starting with https:// match the full URL, others
 *    the path only (the query string is not part of the match);
 *  - header names are case-insensitive.
 */

/**
 * @param {string} text
 * @returns {{ pattern: string, ops: ({ op: "set", name: string, value: string } | { op: "detach", name: string })[] }[]}
 */
export function parseHeaders(text) {
  const rules = [];
  let current = null;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), ops: [] };
      rules.push(current);
      continue;
    }
    if (!current) throw new Error(`_headers line ${i + 1}: header before any URL pattern`);
    const body = line.trim();
    if (body.startsWith("!")) {
      current.ops.push({ op: "detach", name: body.slice(1).trim().toLowerCase() });
      continue;
    }
    const colon = body.indexOf(":");
    if (colon <= 0) throw new Error(`_headers line ${i + 1}: expected "Name: value"`);
    current.ops.push({
      op: "set",
      name: body.slice(0, colon).trim().toLowerCase(),
      value: body.slice(colon + 1).trim(),
    });
  }
  return rules;
}

/** @param {string} pattern */
function patternRegex(pattern) {
  if ((pattern.match(/\*/g) ?? []).length > 1) throw new Error(`more than one splat: ${pattern}`);
  let src = "";
  for (const part of pattern.split(/(\*|:[A-Za-z0-9_]+)/)) {
    if (part === "*") src += ".*";
    else if (/^:[A-Za-z0-9_]+$/.test(part)) src += "[^/]+";
    else src += part.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${src}$`);
}

/**
 * Headers (lower-case names) that `_headers` adds to a response for `url`.
 * @param {ReturnType<typeof parseHeaders>} rules
 * @param {string} url absolute URL or a path
 * @returns {Map<string, string>}
 */
export function headersFor(rules, url) {
  const u = new URL(url, "https://belun.app");
  const out = new Map();
  for (const rule of rules) {
    const target = /^https?:\/\//.test(rule.pattern) ? `${u.origin}${u.pathname}` : u.pathname;
    if (!patternRegex(rule.pattern).test(target)) continue;
    for (const op of rule.ops) {
      if (op.op === "detach") out.delete(op.name);
      else out.set(op.name, out.has(op.name) ? `${out.get(op.name)}, ${op.value}` : op.value);
    }
  }
  return out;
}

/**
 * Whether a document served with these headers may be framed by a page on
 * `parentOrigin` (CSP frame-ancestors wins over X-Frame-Options, as in browsers;
 * a comma-joined CSP is several policies and every one must allow it).
 * @param {Map<string, string>} headers
 * @param {string} selfOrigin
 * @param {string} parentOrigin
 */
export function frameAllowed(headers, selfOrigin, parentOrigin) {
  const csp = headers.get("content-security-policy");
  const policies = csp ? csp.split(",").map((p) => p.trim()) : [];
  const ancestorLists = policies
    .map((p) =>
      p
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .find((d) => d[0]?.toLowerCase() === "frame-ancestors"),
    )
    .filter(Boolean)
    .map((d) => d.slice(1));
  if (ancestorLists.length) {
    return ancestorLists.every((sources) =>
      sources.some(
        (s) => s === "*" || (s === "'self'" && parentOrigin === selfOrigin) || s === parentOrigin,
      ),
    );
  }
  const xfo = headers.get("x-frame-options")?.toUpperCase();
  if (xfo === "DENY") return false;
  if (xfo === "SAMEORIGIN") return parentOrigin === selfOrigin;
  return true;
}
