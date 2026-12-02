import {
  CLIENT_HINT_NAMES,
  type ClientHints,
  MAX_UA_LENGTH,
  type UserAgentResult,
  applyClientHints,
  compareWithHints,
  describeHints,
  detectBot,
  detectIpadAsMac,
  differentHintPlatform,
  explainUserAgent,
  headerFromTrace,
  hintsContradict,
  parseUserAgent,
  selfChecks,
} from "@belun/tool-engines/utility/what-is-my-user-agent";
import { bindCopy, copyWithFeedback } from "../../lib/copy";
import { fill } from "../../lib/pomodoro-format";
import type { UaScriptStrings } from "../../lib/ua-strings";
import { mountList } from "./list";
import { cell, row } from "./rows";

type UaData = {
  getHighEntropyValues?: (hints: readonly string[]) => Promise<ClientHints>;
  platform?: string;
  brands?: Array<{ brand: string; version: string }>;
};

/** Cloudflare repeats the headers of the request here; it is part of belun.app itself. */
const TRACE_URL = "/cdn-cgi/trace";
const TRACE_TIMEOUT_MS = 5000;

/** Features only Gecko has: the string is not asked. */
function isGecko(): boolean {
  return (
    "buildID" in navigator ||
    "oscpu" in navigator ||
    (typeof CSS !== "undefined" && CSS.supports("(-moz-appearance: none)"))
  );
}

async function readHeader(): Promise<string | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TRACE_TIMEOUT_MS);
  try {
    const res = await fetch(TRACE_URL, { cache: "no-store", signal: abort.signal });
    return res.ok ? headerFromTrace(await res.text()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-ua-input]");
  if (!textarea) return;
  const input: HTMLTextAreaElement = textarea;
  const s: UaScriptStrings = JSON.parse(container.dataset.strings ?? "{}");
  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const els = {
    caption: get("data-caption"),
    summary: get("data-summary"),
    length: get("data-length"),
    browser: get("data-browser"),
    inApp: get("data-in-app"),
    engine: get("data-engine"),
    os: get("data-os"),
    device: get("data-device"),
    platform: get("data-platform"),
    bot: get("data-bot"),
    botWho: get("data-bot-who"),
    botVerify: get("data-bot-verify"),
    botLinks: get("data-bot-links"),
    partsBody: get("data-parts-body"),
    hints: container.querySelector<HTMLDetailsElement>("[data-hints]"),
    hintsNote: get("data-hints-note"),
    hintsTable: get("data-hints-table"),
    hintsBody: get("data-hints-body"),
    checks: container.querySelector<HTMLDetailsElement>("[data-checks]"),
    checksList: get("data-checks-list"),
  };

  const own = navigator.userAgent;
  const uaData = (navigator as Navigator & { userAgentData?: UaData }).userAgentData;
  const ownParsed = parseUserAgent(own);
  /** The visitor's own UA, improved with Client Hints / touch once they are known. */
  let ownResult: UserAgentResult = detectIpadAsMac(ownParsed, own, navigator.maxTouchPoints ?? 0);
  let hints: ClientHints | null = null;
  let hintsAsked = false;
  /** What Client Hints name instead, when the visitor's own string cannot be true */
  let spoofedAs = "";

  const set = (el: HTMLElement | null, value: string) => {
    if (el) el.textContent = value || "—";
  };
  const isOwn = () => input.value.trim() === own;

  /** "iOS 18.6 or later" when the token is only a lower bound, else "iOS 17.2". */
  function osShort(r: UserAgentResult): string {
    if (!r.osName) return "";
    if (r.osVersion && r.osAtLeast)
      return `${r.osName} ${s.atLeast.replace("{version}", r.osVersion)}`;
    return r.osVersion ? `${r.osName} ${r.osVersion}` : r.osName;
  }

  function osText(r: UserAgentResult): string {
    if (!r.osName) return "";
    if (r.osVersion) return osShort(r);
    return r.osFrozen ? `${r.osName} ${s.frozen}` : r.osName;
  }

  const browserText = (r: UserAgentResult) =>
    [r.browserName, r.browserVersion].filter(Boolean).join(" ");
  const platformText = (r: UserAgentResult) =>
    [r.architecture, r.model].filter(Boolean).join(" · ");
  const current = () => (isOwn() ? ownResult : parseUserAgent(input.value));

  function renderBot(ua: string, r: UserAgentResult): void {
    if (!els.bot || !els.botWho || !els.botVerify || !els.botLinks) return;
    const bot = r.deviceKind === "bot" ? detectBot(ua) : null;
    els.bot.hidden = !bot;
    if (!bot) return;
    const info = bot.info;
    els.botWho.textContent = info
      ? fill(s.bot, { name: bot.name, owner: info.owner, purpose: s.purpose[info.purpose] })
      : s.botUnknown;
    const hosts = info?.hosts?.join(", ");
    els.botVerify.textContent = hosts
      ? fill(s.botVerifyHosts, { hosts })
      : info?.ipList
        ? ""
        : s.botVerifyNone;
    els.botVerify.hidden = !els.botVerify.textContent;
    els.botLinks.replaceChildren();
    const link = (label: string, href: string) => {
      const a = document.createElement("a");
      a.href = href;
      a.rel = "noopener";
      a.target = "_blank";
      a.className = "underline break-all";
      a.textContent = label;
      els.botLinks?.append(a);
    };
    if (info?.ipList)
      link(`${s.botVerifyIps} ${new URL(info.ipList).pathname.slice(1)}`, info.ipList);
    if (info?.docs) link(s.botDocs, info.docs);
    els.botLinks.hidden = !els.botLinks.childElementCount;
  }

  function renderParts(ua: string): void {
    els.partsBody?.replaceChildren(
      ...explainUserAgent(ua).map((p) => {
        const code = document.createElement("code");
        code.textContent = p.text;
        code.className = "break-all";
        const meaning = document.createElement("span");
        meaning.textContent = fill(s.part[p.code], { v: p.value });
        const second = cell(meaning);
        if (p.frozen) {
          const tag = document.createElement("span");
          tag.className =
            "ml-2 inline-block rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap";
          tag.textContent = s.partFrozen;
          second.append(tag);
        }
        const first = cell(code);
        first.classList.add("w-2/5");
        return row(first, second);
      }),
    );
  }

  function renderHints(): void {
    if (!els.hintsNote || !els.hintsTable || !els.hintsBody) return;
    const note = !isOwn() ? s.hintOwnOnly : hintsAsked && !hints ? s.hintUnsupported : "";
    els.hintsNote.textContent = note;
    els.hintsNote.hidden = !note;
    els.hintsTable.hidden = Boolean(note) || !hints;
    if (note || !hints) return;
    els.hintsBody.replaceChildren(
      ...compareWithHints(ownParsed, hints).map((h) =>
        row(
          cell(s.field[h.field]),
          cell(h.said || "—"),
          cell(!h.real ? s.hintNone : h.same ? `${h.real} (${s.hintSame})` : h.real),
        ),
      ),
    );
  }

  function render(): void {
    const ua = input.value.trim();
    const mine = isOwn();
    const r = current();
    const os = osText(r);
    set(els.browser, browserText(r));
    set(els.engine, r.engineName);
    set(els.os, os);
    set(els.device, s.device[r.deviceKind]);
    set(els.platform, platformText(r));
    if (els.inApp) {
      els.inApp.textContent = r.inApp ? fill(s.inApp, { app: r.inApp }) : "";
      els.inApp.hidden = !r.inApp;
    }
    if (els.summary) {
      // "You are using…" only describes the visitor's own browser, not a pasted string.
      const text =
        r.browserName && os
          ? fill(!mine ? s.summaryPasted : spoofedAs ? s.summarySpoofed : s.summaryOwn, {
              browser: r.browserName,
              os: osShort(r),
              actual: spoofedAs,
            })
          : "";
      if (els.summary.textContent !== text) els.summary.textContent = text;
      els.summary.hidden = !text;
    }
    if (els.caption) els.caption.textContent = mine ? s.captionOwn : s.captionPasted;
    if (els.length) {
      els.length.textContent = !ua
        ? ""
        : ua.length > MAX_UA_LENGTH
          ? `${fill(s.length, { n: ua.length })}. ${fill(s.tooLong, { n: MAX_UA_LENGTH })}`
          : fill(s.length, { n: ua.length });
    }
    renderBot(ua, r);
    renderParts(ua);
    renderHints();
  }

  function show(ua: string): void {
    input.value = ua;
    render();
  }

  /** "#ua=…" carries a string to decode; nothing of it reaches the server. */
  function fromHash(): string {
    const m = location.hash.match(/^#ua=(.+)$/);
    if (!m) return "";
    try {
      return decodeURIComponent(m[1].replace(/\+/g, " ")).slice(0, MAX_UA_LENGTH);
    } catch {
      return "";
    }
  }

  function report(): string {
    const r = current();
    const mine = isOwn();
    const t = s.report;
    const lines: Array<[string, string]> = [
      [t.ua, input.value.trim()],
      [t.browser, browserText(r) + (r.inApp ? ` (${fill(s.inApp, { app: r.inApp })})` : "")],
      [t.engine, r.engineName],
      [t.os, osText(r)],
      [t.device, s.device[r.deviceKind]],
      [t.platform, platformText(r)],
    ];
    if (mine) {
      lines.push(
        [t.languages, (navigator.languages ?? [navigator.language]).join(", ")],
        [t.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""],
        [
          t.screen,
          fill(s.report.screenValue, {
            w: screen.width,
            h: screen.height,
            iw: innerWidth,
            ih: innerHeight,
            dpr: Math.round(devicePixelRatio * 100) / 100,
          }),
        ],
        [t.cookies, navigator.cookieEnabled ? t.on : t.off],
        [t.hints, hints ? JSON.stringify(hints) : ""],
      );
    }
    lines.push([t.date, new Date().toISOString().slice(0, 16).replace("T", " ").concat(" UTC")]);
    return lines
      .filter(([, value]) => value)
      .map(([label, value]) => `${label}: ${value}`)
      .join("\n");
  }

  /** Runs once per opening: a request is sent only when the visitor asks for the checks. */
  async function runChecks(): Promise<void> {
    if (!els.checksList) return;
    const header = await readHeader();
    const list = selfChecks({
      ua: own,
      parsed: ownParsed,
      header,
      platform: navigator.platform ?? "",
      hintPlatform: uaData?.platform ?? "",
      hintBrands: uaData?.brands ?? [],
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
      webdriver: navigator.webdriver === true,
      gecko: isGecko(),
    });
    const tone = {
      ok: "text-emerald-800 dark:text-emerald-300",
      note: "text-zinc-700 dark:text-zinc-300",
      warn: "text-rose-700 dark:text-rose-300",
    };
    els.checksList.replaceChildren(
      ...list.map((c) => {
        const li = document.createElement("li");
        li.dataset.check = c.code;
        const level = document.createElement("strong");
        level.className = `mr-2 ${tone[c.level]}`;
        level.textContent = s.level[c.level];
        const text = document.createElement("span");
        text.className = "break-words [overflow-wrap:anywhere]";
        text.textContent = fill(s.check[c.code], { said: c.said, actual: c.actual });
        li.append(level, text);
        return li;
      }),
    );
  }

  input.addEventListener("input", render);
  get("data-reset")?.addEventListener("click", () => {
    if (location.hash.startsWith("#ua="))
      history.replaceState(null, "", location.pathname + location.search);
    show(own);
  });
  bindCopy(container.querySelector<HTMLButtonElement>("[data-copy]"), () => input.value.trim());
  bindCopy(container.querySelector<HTMLButtonElement>("[data-copy-report]"), () =>
    input.value.trim() ? report() : "",
  );
  bindCopy(container.querySelector<HTMLButtonElement>("[data-copy-link]"), () => {
    const ua = input.value.trim().slice(0, MAX_UA_LENGTH);
    return ua ? `${location.origin}${location.pathname}#ua=${encodeURIComponent(ua)}` : "";
  });
  for (const btn of container.querySelectorAll<HTMLButtonElement>("[data-example]"))
    btn.addEventListener("click", () => show(btn.dataset.example ?? ""));

  // Buttons of the tables below the tool: "Copy" and "Decode" next to every listed string.
  document.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest<HTMLButtonElement>(
      "[data-ua-copy],[data-ua-decode]",
    );
    if (!btn) return;
    const ua = btn.closest("[data-ua-row]")?.querySelector("code")?.textContent?.trim() ?? "";
    if (!ua) return;
    if (btn.hasAttribute("data-ua-copy")) {
      void copyWithFeedback(btn, ua);
      return;
    }
    show(ua);
    input.focus({ preventScroll: true });
    container.scrollIntoView({ block: "start" });
  });

  els.checks?.addEventListener("toggle", () => {
    if (els.checks?.open) void runChecks();
  });
  window.addEventListener("hashchange", () => {
    const ua = fromHash();
    if (ua) show(ua);
  });
  mountList(container, s);

  // Show the visitor's own user agent (or the one in the address) the moment the page loads…
  show(fromHash() || own);

  // …then replace the frozen parts (Windows 10/11, macOS 10.15.7, Android 10; K) with
  // the real values Chromium browsers give through User-Agent Client Hints.
  if (typeof uaData?.getHighEntropyValues !== "function") {
    hintsAsked = true;
    renderHints();
    return;
  }
  uaData
    .getHighEntropyValues(CLIENT_HINT_NAMES)
    .then((answer) => {
      hints = { platform: uaData.platform, ...answer };
      if (hintsContradict(ownParsed, hints)) {
        // The string is not this browser's: show it as it is, and what the hints say next to it.
        ownResult = ownParsed;
        const real = describeHints(hints);
        const otherSystem = differentHintPlatform(ownParsed.osName, hints.platform ?? "");
        const system = otherSystem || !real.browserName ? real : { osName: "", osVersion: "" };
        spoofedAs = [real.browserName, [system.osName, system.osVersion].filter(Boolean).join(" ")]
          .filter(Boolean)
          .join(", ");
      } else ownResult = applyClientHints(ownResult, hints);
    })
    .catch(() => {
      // Hints refused (permissions policy, old Chromium): the parsed string stays.
    })
    .finally(() => {
      hintsAsked = true;
      if (isOwn()) render();
    });
}
