import {
  type BotInfo,
  CURRENT_UA_STRINGS,
  DOCUMENTED_BOTS,
  UA_VERSIONS,
  UA_VERSIONS_DATE,
  type UaString,
  type UserAgentResult,
  explainUserAgent,
  parseUserAgent,
  uaStringById,
  windowsFromPlatformVersion,
} from "@belun/tool-engines/utility/what-is-my-user-agent";
import { fill } from "./pomodoro-format";
import { UA_STRINGS } from "./ua-strings";

/**
 * Reference data of the user-agent pages. Every reading comes out of the engine at build time,
 * so a table cannot promise what the tool does not do.
 */
type Lang = "en" | "ru";

const botSample = (name: string): string => {
  const found = DOCUMENTED_BOTS.find((b) => b.name === name)?.sample;
  if (!found) throw new Error(`no documented string for ${name}`);
  return found;
};

/** The strings behind the "Try:" buttons. */
export const EXAMPLE_IDS = [
  "chrome-windows",
  "safari-ios",
  "chrome-android",
  "firefox-macos",
  "Googlebot",
  "GPTBot",
] as const;
export type ExampleId = (typeof EXAMPLE_IDS)[number];

const EXAMPLE_LABELS: Record<Lang, Record<ExampleId, string>> = {
  en: {
    "chrome-windows": "Chrome on Windows",
    "safari-ios": "Safari on iPhone",
    "chrome-android": "Chrome on Android",
    "firefox-macos": "Firefox on Mac",
    Googlebot: "Googlebot",
    GPTBot: "GPTBot",
  },
  ru: {
    "chrome-windows": "Chrome на Windows",
    "safari-ios": "Safari на iPhone",
    "chrome-android": "Chrome на Android",
    "firefox-macos": "Firefox на Mac",
    Googlebot: "Googlebot",
    GPTBot: "GPTBot",
  },
};

export function exampleOf(id: ExampleId, lang: Lang): { label: string; ua: string } {
  const ua = id === "Googlebot" || id === "GPTBot" ? botSample(id) : uaStringById(id).ua;
  // A documented crawler string has a placeholder where the Chrome version goes.
  return {
    label: EXAMPLE_LABELS[lang][id],
    ua: ua.replace("W.X.Y.Z", `${UA_VERSIONS.chrome}.0.0.0`),
  };
}

export interface PartRow {
  text: string;
  meaning: string;
  frozen: boolean;
}

/** A current string taken apart, in the words the tool itself uses. */
export function partRows(id: string, lang: Lang): PartRow[] {
  const { part } = UA_STRINGS[lang].script;
  return explainUserAgent(uaStringById(id).ua).map((p) => ({
    text: p.text,
    meaning: fill(part[p.code], { v: p.value }),
    frozen: p.frozen,
  }));
}

export interface FrozenRow {
  token: string;
  truth: string;
  where: string;
  /** What the engine makes of a string with this token */
  read: string;
}

const readOs = (r: UserAgentResult, hidden: string) =>
  r.osVersion ? `${r.osName} ${r.osVersion}` : `${r.osName} ${hidden}`;

/** Placeholders browsers send instead of the real value. */
export function frozenRows(lang: Lang): FrozenRow[] {
  const en = lang === "en";
  const hidden = UA_STRINGS[lang].script.frozen;
  const of = (id: string) => readOs(parseUserAgent(uaStringById(id).ua), hidden);
  const major = UA_VERSIONS.chrome;
  return [
    {
      token: "Windows NT 10.0",
      truth: en ? "Windows 10 or Windows 11" : "Windows 10 или Windows 11",
      where: en ? "Every browser on both" : "Все браузеры на обеих",
      read: of("chrome-windows"),
    },
    {
      token: "Intel Mac OS X 10_15_7",
      truth: en
        ? "Any macOS from Catalina on, Intel or Apple silicon"
        : "Любая macOS начиная с Catalina, Intel или Apple silicon",
      where: en
        ? "Chrome, Edge, Safari; Firefox sends 10.15"
        : "Chrome, Edge, Safari; Firefox пишет 10.15",
      read: of("chrome-macos"),
    },
    {
      token: "Android 10; K",
      truth: en ? "Any Android version, any model" : "Любая версия Android и любая модель",
      where: en
        ? "Chrome from 110 on, Edge, Samsung Internet from 24"
        : "Chrome с версии 110, Edge, Samsung Internet с версии 24",
      read: of("chrome-android"),
    },
    {
      token: "iPhone OS 18_7",
      truth: en
        ? "iOS 26 and 27 too; Safari puts the real number after Version/"
        : "В том числе iOS 26 и 27; настоящее число Safari пишет после Version/",
      where: en ? "Safari from 26 on, Firefox for iOS" : "Safari с версии 26, Firefox для iOS",
      read: of("safari-ios"),
    },
    {
      token: `Chrome/${major}.0.0.0`,
      truth: en ? `Any build of Chrome ${major}` : `Любая сборка Chrome ${major}`,
      where: "Chrome, Edge, Opera, Samsung Internet",
      read: `Chrome ${parseUserAgent(uaStringById("chrome-windows").ua).browserVersion}`,
    },
  ];
}

export interface CurrentGroup {
  browser: string;
  rows: UaString[];
}

/** Current strings grouped by browser, in the order of the engine's list. */
export function currentGroups(): CurrentGroup[] {
  const groups: CurrentGroup[] = [];
  for (const s of CURRENT_UA_STRINGS) {
    const group = groups.find((g) => g.browser === s.browser);
    if (group) group.rows.push(s);
    else groups.push({ browser: s.browser, rows: [s] });
  }
  return groups;
}

const SYSTEM_LABELS: Record<UaString["system"], string> = {
  windows: "Windows 10 / 11",
  macos: "macOS",
  linux: "Linux",
  chromeos: "ChromeOS",
  android: "Android",
  ios: "iPhone",
};

export function systemLabel(s: UaString, lang: Lang): string {
  if (s.id === "safari-ipad") return "iPad";
  if (s.form === "tablet") return lang === "en" ? "Android tablet" : "Планшет Android";
  if (s.form === "webview") return lang === "en" ? "Android app" : "Приложение Android";
  return SYSTEM_LABELS[s.system];
}

/** "24 November 2026" / "24 ноября 2026" */
export function versionsDate(lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${UA_VERSIONS_DATE}T00:00:00Z`))
    .replace(/\s?г\.$/, "");
}

export interface BotRow extends BotInfo {
  purposeLabel: string;
}

/** Crawlers with a published string or name, one row each. */
export function botRows(lang: Lang): BotRow[] {
  const { purpose } = UA_STRINGS[lang].script;
  return DOCUMENTED_BOTS.map((b) => ({ ...b, purposeLabel: purpose[b.purpose] }));
}

/** platformVersion of Client Hints -> Windows, from the function the tool uses. */
export const WINDOWS_HINT_ROWS = [
  { value: "0.x", windows: windowsFromPlatformVersion("0.3.0") },
  { value: "1.0.0 – 10.0.0", windows: windowsFromPlatformVersion("10.0.0") },
  { value: "13.0.0 +", windows: windowsFromPlatformVersion("13.0.0") },
];
