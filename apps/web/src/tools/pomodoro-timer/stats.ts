import {
  type PomodoroLog,
  dayRecord,
  dayStreak,
  lastDays,
  logToCsv,
  parseLog,
  recordInterruption,
  recordSession,
} from "@belun/tool-engines/utility/pomodoro-timer";
import { pageLang, pageLocale } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { fill, spellMinutes } from "../../lib/pomodoro-format";
import type { PomodoroScriptStrings } from "../../lib/pomodoro-strings";
import { KEYS, download, readStore, writeStore } from "./store";

export interface StatsPanel {
  session(endedAt: number, durationMs: number): void;
  interruption(): void;
  render(): void;
  reload(): void;
}

export function mountStats(container: HTMLElement, s: PomodoroScriptStrings): StatsPanel {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const todayLine = $("[data-today-line]");
  const line = $("[data-stats-line]");
  const week = $("[data-week]");
  const csvBtn = $<HTMLButtonElement>("[data-log-csv]");
  const clearBtn = $<HTMLButtonElement>("[data-log-clear]");
  const units = { hour: s.hour, minute: s.minute };
  const embedded = document.documentElement.hasAttribute("data-embed");
  let memory: PomodoroLog = {};

  /** Read before every change: another tab may have written a session meanwhile. */
  const log = (): PomodoroLog => {
    const text = readStore(KEYS.log);
    return text === null && Object.keys(memory).length ? memory : parseLog(text);
  };
  function save(next: PomodoroLog) {
    memory = next;
    writeStore(KEYS.log, Object.keys(next).length ? JSON.stringify(next) : null);
    render();
  }

  let shown = "";
  function render() {
    if (embedded) return;
    const now = Date.now();
    const current = log();
    const today = dayRecord(current, now);
    const days = lastDays(current, now, 7);
    const key = JSON.stringify([days, dayStreak(current, now)]);
    if (key === shown) return;
    shown = key;

    const todayText = today.sessions
      ? fill(s.today, {
          sessions: countOf(today.sessions, s.sessions),
          focus: spellMinutes(today.minutes, units),
        })
      : s.todayEmpty;
    if (todayLine) todayLine.textContent = todayText;
    if (line) {
      const parts = [todayText];
      if (today.interruptions) parts.push(countOf(today.interruptions, s.interrupted));
      const streak = dayStreak(current, now);
      if (streak > 1) parts.push(fill(s.streak, { n: streak }));
      line.textContent = `${parts.join(". ")}.`;
    }
    if (!week) return;
    const top = Math.max(60, ...days.map((d) => d.record.minutes));
    const weekday = new Intl.DateTimeFormat(pageLocale(), { weekday: "short" });
    const full = new Intl.DateTimeFormat(pageLocale(), { weekday: "long" });
    week.replaceChildren(
      ...days.map(({ day, record }) => {
        const date = new Date(`${day}T12:00:00`);
        const li = document.createElement("li");
        li.className = "flex flex-col items-center gap-1";
        li.setAttribute(
          "aria-label",
          `${full.format(date)}: ${spellMinutes(record.minutes, units)}, ${countOf(record.sessions, s.sessions)}`,
        );
        const value = document.createElement("span");
        value.textContent = String(record.minutes);
        const track = document.createElement("span");
        track.className = "flex items-end w-full h-16 rounded bg-zinc-100 dark:bg-zinc-800";
        const bar = document.createElement("span");
        bar.className = "w-full rounded bg-zinc-700 dark:bg-zinc-300";
        bar.style.height = `${Math.round((record.minutes / top) * 100)}%`;
        track.append(bar);
        const name = document.createElement("span");
        name.textContent = weekday.format(date);
        li.append(value, track, name);
        return li;
      }),
    );
  }

  csvBtn?.addEventListener("click", () => {
    // Russian Excel splits a CSV on ";".
    download(
      logToCsv(log(), s.csvHeaders.split("|"), pageLang() === "ru" ? ";" : ","),
      `${s.csvName}.csv`,
      "text/csv",
      true,
    );
  });
  clearBtn?.addEventListener("click", () => {
    if (!window.confirm(s.confirmClear)) return;
    save({});
  });

  render();
  return {
    session: (endedAt, durationMs) => save(recordSession(log(), endedAt, durationMs)),
    interruption: () => save(recordInterruption(log(), Date.now())),
    render,
    reload: () => {
      // Cleared or changed in another tab: what this tab remembers is out of date.
      memory = {};
      render();
    },
  };
}
