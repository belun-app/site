import { formatPercent } from "@belun/tool-engines/_num";
import {
  CLASSIC_POMODORO,
  type PomodoroConfig,
  focusShare,
  normalizeConfig,
  planSessions,
  planSummary,
  pomodoroHash,
  setMinutes,
} from "@belun/tool-engines/utility/pomodoro-timer";
import { TIME_UNITS, spellMinutes } from "./pomodoro-format";

/**
 * Reference tables of the Pomodoro timer pages. Every length and finish time is computed by
 * the engine that runs the timer, so a table cannot promise what the clock does not do.
 */

type Lang = "en" | "ru";

const cfg = (work: number, short: number, long: number, every = 4): PomodoroConfig =>
  normalizeConfig({
    workMinutes: work,
    shortBreakMinutes: short,
    longBreakMinutes: long,
    sessionsUntilLongBreak: every,
  });

/** Buttons above the clock. */
export const TOOL_PRESETS: readonly PomodoroConfig[] = [
  CLASSIC_POMODORO,
  cfg(15, 3, 15),
  cfg(50, 10, 20),
  cfg(52, 17, 17),
  cfg(90, 20, 30, 2),
];

/** Midnight of an arbitrary day without a clock change; only differences are printed. */
const DAY = Date.UTC(2026, 0, 5);
const MIN = 60_000;

/** Minutes of the first `sessions` work sessions with the breaks between them. */
function totalMinutes(sessions: number, config: PomodoroConfig) {
  const sum = planSummary(planSessions({ startMs: DAY, config, sessions }), DAY);
  if (sum.sessions !== sessions) throw new Error(`pomodoro-tables: ${sessions} sessions`);
  return { focus: sum.focusMs / MIN, total: (sum.endMs - DAY) / MIN };
}

/** "9:00 AM" / "11:55" for a UTC moment of the table's day. */
function tableClock(ms: number, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  })
    .format(ms)
    .replace(/ /g, " ");
}

// ---------------------------------------------------------------- how long N sessions take

const COUNTS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16];
const START_HOUR = 9;

export function countRows(lang: Lang) {
  return COUNTS.map((n) => {
    const { focus, total } = totalMinutes(n, CLASSIC_POMODORO);
    return {
      n,
      focus: spellMinutes(focus, TIME_UNITS[lang]),
      total: spellMinutes(total, TIME_UNITS[lang]),
      finish: tableClock(DAY + (START_HOUR * 60 + total) * MIN, lang),
    };
  });
}

// ---------------------------------------------------------------- how many fit

const SPANS = [60, 90, 120, 180, 240, 360, 480];

/** Whole classic sessions that fit into a span, the last one finished. */
export function sessionsIn(minutes: number, config: PomodoroConfig = CLASSIC_POMODORO): number {
  return planSessions({ startMs: DAY, config, untilMs: DAY + minutes * MIN }).length
    ? planSummary(planSessions({ startMs: DAY, config, untilMs: DAY + minutes * MIN })).sessions
    : 0;
}

export function spanRows(lang: Lang) {
  const long50 = cfg(50, 10, 20);
  return SPANS.map((span) => ({
    span: spellMinutes(span, TIME_UNITS[lang]),
    classic: sessionsIn(span),
    classicFocus: spellMinutes(sessionsIn(span) * CLASSIC_POMODORO.workMinutes, TIME_UNITS[lang]),
    fifty: sessionsIn(span, long50),
    fiftyFocus: spellMinutes(sessionsIn(span, long50) * long50.workMinutes, TIME_UNITS[lang]),
  }));
}

// ---------------------------------------------------------------- patterns

interface Pattern {
  config: PomodoroConfig;
  en: string;
  ru: string;
}

const PATTERNS: Pattern[] = [
  {
    config: CLASSIC_POMODORO,
    en: "Cirillo's original: the default here",
    ru: "Исходная схема Чирилло, она же по умолчанию",
  },
  {
    config: cfg(25, 5, 30),
    en: "The original with the longest break it allows",
    ru: "Та же схема с самым длинным отдыхом",
  },
  {
    config: cfg(15, 3, 15),
    en: "Getting started on something you keep putting off, children's homework",
    ru: "Дело, которое всё откладывается; уроки с ребёнком",
  },
  {
    config: cfg(24, 6, 15),
    en: "The systematic breaks of the 2023 Maastricht study",
    ru: "Перерывы из исследования 2023 года в Маастрихте",
  },
  {
    config: cfg(45, 15, 15),
    en: "Fits a lesson and a full hour",
    ru: "Как урок с переменой: ровно час",
  },
  {
    config: cfg(50, 10, 20),
    en: "Writing, code, reading: one session per clock hour",
    ru: "Тексты, код, чтение: одна сессия в час",
  },
  {
    config: cfg(52, 17, 17),
    en: "DeskTime 2014: what its most productive 10% did on average",
    ru: "DeskTime, 2014: средний ритм самых продуктивных 10 %",
  },
  {
    config: cfg(90, 20, 30, 2),
    en: "Deep work with few interruptions, two blocks before the long break",
    ru: "Глубокая работа без помех, два блока до длинного перерыва",
  },
  {
    config: cfg(112, 26, 26, 2),
    en: "DeskTime 2021: the same measurement seven years later",
    ru: "DeskTime, 2021: тот же замер семь лет спустя",
  },
];

export function patternRows(lang: Lang) {
  return PATTERNS.map(({ config, en, ru }) => ({
    href: pomodoroHash(config),
    name: `${config.workMinutes}/${config.shortBreakMinutes}`,
    long: config.longBreakMinutes,
    every: config.sessionsUntilLongBreak,
    set: spellMinutes(setMinutes(config), TIME_UNITS[lang]),
    share: formatPercent(focusShare(config) * 100, lang, { maxDecimals: 0 }),
    sessions8h: sessionsIn(480, config),
    focus8h: spellMinutes(sessionsIn(480, config) * config.workMinutes, TIME_UNITS[lang]),
    note: lang === "ru" ? ru : en,
  }));
}

// ---------------------------------------------------------------- numbers used in the prose

export function classicFacts(lang: Lang) {
  const units = TIME_UNITS[lang];
  const set = totalMinutes(4, CLASSIC_POMODORO);
  const ten = totalMinutes(8, CLASSIC_POMODORO);
  return {
    /** Four sessions and the three breaks between them. */
    setWork: spellMinutes(set.total, units),
    setFocus: spellMinutes(set.focus, units),
    /** With the long break after them. */
    setFull: spellMinutes(setMinutes(CLASSIC_POMODORO), units),
    share: formatPercent(focusShare(CLASSIC_POMODORO) * 100, lang, { maxDecimals: 0 }),
    eight: spellMinutes(ten.total, units),
    eightFocus: spellMinutes(ten.focus, units),
    inEightHours: sessionsIn(480),
    inTwoHours: sessionsIn(120),
    inOneHour: sessionsIn(60),
    focusInEightHours: spellMinutes(sessionsIn(480) * CLASSIC_POMODORO.workMinutes, units),
  };
}

// The page says these in words; a change of the engine must not leave them behind.
if (setMinutes(CLASSIC_POMODORO) !== 130) throw new Error("pomodoro-tables: classic set");
if (totalMinutes(4, CLASSIC_POMODORO).total !== 115) throw new Error("pomodoro-tables: four");
