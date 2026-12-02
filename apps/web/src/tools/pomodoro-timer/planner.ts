import {
  type PlanBlock,
  type PlanStart,
  type PomodoroConfig,
  dayOffset,
  isDoubtfulDeadline,
  nextClockTime,
  planSessions,
  planSummary,
  planToIcs,
} from "@belun/tool-engines/utility/pomodoro-timer";
import { copyWithFeedback } from "../../lib/copy";
import { pageLang } from "../../lib/num";
import { countOf } from "../../lib/plural";
import { clockTime, fill, spellMinutes } from "../../lib/pomodoro-format";
import type { PomodoroScriptStrings } from "../../lib/pomodoro-strings";
import { dayName, momentOf } from "./moment";
import { download } from "./store";

export interface PlanContext {
  config: PomodoroConfig;
  /** Where the timer stands now; undefined for a fresh start. */
  from: PlanStart | undefined;
  /** Names of the coming sessions, from the task list. */
  labels: string[];
}

/** "Timetable for today": sessions and breaks by the clock, copyable and as a calendar file. */
export function mountPlanner(
  container: HTMLElement,
  s: PomodoroScriptStrings,
  context: () => PlanContext,
): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const form = $<HTMLFormElement>("[data-plan-form]");
  const mode = $<HTMLSelectElement>("[data-plan-mode]");
  const until = $<HTMLInputElement>("[data-plan-until]");
  const untilWrap = $("[data-plan-until-wrap]");
  const count = $<HTMLInputElement>("[data-plan-count]");
  const countWrap = $("[data-plan-count-wrap]");
  const summaryEl = $("[data-plan-summary]");
  const tomorrowBtn = $<HTMLButtonElement>("[data-plan-tomorrow]");
  const result = $("[data-plan-result]");
  const body = $("[data-plan-body]");
  const copyBtn = $<HTMLButtonElement>("[data-plan-copy]");
  const icsBtn = $<HTMLButtonElement>("[data-plan-ics]");
  if (!form || !body || !summaryEl) return;

  const lang = pageLang();
  const units = { hour: s.hour, minute: s.minute };
  let blocks: PlanBlock[] = [];
  let labels: string[] = [];

  if (until && !until.value) {
    // Three hours ahead, on the half hour; past midnight only when 23:30 is less than an hour off.
    const now = new Date();
    const at = new Date(now.getTime() + 3 * 3_600_000);
    at.setMinutes(at.getMinutes() < 30 ? 0 : 30);
    const early = now.getHours() * 60 + now.getMinutes() <= 22 * 60 + 30;
    const two = (n: number) => String(n).padStart(2, "0");
    until.value =
      at.getDate() !== now.getDate() && early
        ? "23:30"
        : `${two(at.getHours())}:${two(at.getMinutes())}`;
  }

  const blockName = (b: PlanBlock) =>
    b.phase === "work"
      ? `${b.session}. ${labels[b.session - 1] ?? s.planTask}`
      : b.phase === "longBreak"
        ? s.phase.longBreak
        : s.phase.shortBreak;
  const blockTime = (b: PlanBlock) => `${clockTime(b.startMs, lang)} – ${clockTime(b.endMs, lang)}`;
  const blockLength = (b: PlanBlock) => spellMinutes((b.endMs - b.startMs) / 60_000, units);
  /** The date, when block `i` is the first one of another day than the block before it. */
  const newDay = (b: PlanBlock, i: number) =>
    i > 0 && dayOffset(b.startMs, blocks[i - 1].startMs) !== 0 ? dayName(b.startMs, lang) : "";

  /** `confirmed`: the reader has said that a time already passed means tomorrow. */
  function build(confirmed = false) {
    hideQuestion();
    const { config, from, labels: names } = context();
    const startMs = Date.now();
    const byTime = mode?.value !== "count";
    labels = names;
    let limit = "";
    if (byTime) {
      const untilMs = nextClockTime(until?.value ?? "", startMs);
      if (untilMs === null) {
        blocks = [];
        show(s.planBadTime);
        return;
      }
      limit = clockTime(untilMs, lang);
      if (!confirmed && isDoubtfulDeadline(untilMs, startMs)) {
        blocks = [];
        const span = spellMinutes((untilMs - startMs) / 60_000, units);
        show(fill(s.planPassed, { time: limit, span }));
        if (tomorrowBtn) {
          tomorrowBtn.textContent = fill(s.planTomorrow, { time: limit });
          tomorrowBtn.hidden = false;
        }
        return;
      }
      blocks = planSessions({ startMs, config, from, untilMs });
    } else {
      const wanted = Math.min(60, Math.max(1, Math.floor(Number(count?.value) || 1)));
      if (count) count.value = String(wanted);
      blocks = planSessions({ startMs, config, from, sessions: wanted });
    }
    if (!blocks.length) {
      show(fill(s.planNone, { time: limit }));
      return;
    }
    const sum = planSummary(blocks, startMs);
    show(
      fill(s.planSummary, {
        sessions: countOf(sum.sessions, s.sessions),
        focus: spellMinutes(sum.focusMs / 60_000, units),
        breaks: spellMinutes(sum.breakMs / 60_000, units),
        time: momentOf(sum.endMs, startMs, lang, s),
      }),
    );
  }

  function show(message: string) {
    if (summaryEl) summaryEl.textContent = message;
    result?.classList.toggle("hidden", blocks.length === 0);
    body?.replaceChildren(
      ...blocks.flatMap((b, i) => {
        const day = newDay(b, i);
        const tr = document.createElement("tr");
        tr.className = `border-t border-zinc-100 dark:border-zinc-800 ${
          b.phase === "work" ? "" : "text-zinc-600 dark:text-zinc-400"
        }`;
        for (const [i, text] of [blockTime(b), blockName(b), blockLength(b)].entries()) {
          const td = document.createElement("td");
          td.className = `py-1.5 pr-3 ${i === 1 ? "[overflow-wrap:anywhere]" : "whitespace-nowrap"}`;
          td.textContent = text;
          tr.append(td);
        }
        return day ? [dayRow(day), tr] : [tr];
      }),
    );
  }

  function dayRow(day: string) {
    const tr = document.createElement("tr");
    tr.className = "border-t border-zinc-200 dark:border-zinc-700";
    const td = document.createElement("td");
    td.colSpan = 3;
    td.className = "pt-3 pb-1.5 font-medium first-letter:uppercase";
    td.dataset.planDay = "";
    td.textContent = day;
    tr.append(td);
    return tr;
  }

  function hideQuestion() {
    if (!tomorrowBtn || tomorrowBtn.hidden) return;
    tomorrowBtn.hidden = true;
    if (summaryEl) summaryEl.textContent = "";
  }

  mode?.addEventListener("change", () => {
    const byTime = mode.value !== "count";
    untilWrap?.classList.toggle("hidden", !byTime);
    countWrap?.classList.toggle("hidden", byTime);
    if (until) until.required = byTime;
    hideQuestion();
  });
  until?.addEventListener("input", hideQuestion);
  tomorrowBtn?.addEventListener("click", () => {
    build(true);
    // The button is gone: leave the focus next to the timetable it has made.
    form.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    build();
  });
  copyBtn?.addEventListener("click", () => {
    if (!blocks.length) return;
    const text = blocks
      .flatMap((b, i) => {
        const day = newDay(b, i);
        const line = `${blockTime(b)}\t${blockName(b)}\t${blockLength(b)}`;
        return day ? [day, line] : [line];
      })
      .join("\n");
    void copyWithFeedback(copyBtn, text);
  });
  icsBtn?.addEventListener("click", () => {
    if (!blocks.length) return;
    const names = blocks.filter((b) => b.phase === "work").map((b) => labels[b.session - 1]);
    download(
      planToIcs(
        blocks,
        names.map((n) => n ?? s.planTask),
        Date.now(),
      ),
      `${s.icsName}.ics`,
      "text/calendar",
    );
  });
}
