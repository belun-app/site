import type { PhaseRange, SleepMode, SleepOption } from "@belun/tool-engines/math/sleep-calculator";
import {
  EXACT_LIMITS,
  calculateSleep,
  checkNight,
  formatClock,
  nightTimeline,
  parseClock,
  sleepExactly,
  sleepRangeForAge,
  splitDuration,
} from "@belun/tool-engines/math/sleep-calculator";
import { bindArrowStep, readNum } from "../../lib/num";
import { countOf } from "../../lib/plural";

/** `check` is "I go to bed at X and get up at Y": two times, no list to choose from. */
type UiMode = SleepMode | "check";

interface Labels {
  /** Plural forms, "|"-separated: "cycle|cycles" (EN), "цикл|цикла|циклов" (RU). */
  cycleForms: string;
  recommended: string;
  yesterday: string;
  tomorrow: string;
  hour: string;
  minute: string;
  ofSleep: string;
  inBed: string;
  bedtimeHint: string;
  wakeHint: string;
  napHint: string;
  checkHint: string;
  /** Meta line of a short nap card, after its length: "20 min · light sleep only". */
  shortNap: string;
  /** Notes under the fields when a value is out of range or not a number; {n} = value used. */
  cycleRange: string;
  fallAsleepRange: string;
  invalid: string;
  /** Label of the time field per mode. */
  timeLabels: Record<UiMode, string>;
  /** Recommended range under the list; {a}, {b} in hours, {n} = cycle length. */
  rangeNote: string;
  rangeNone: string;
  /** "Exactly 8 h of sleep": {h} length, {t} clock time, {c} cycles breakdown. */
  exactBed: string;
  exactWake: string;
  exactRange: string;
  /** Breakdown of a night that is not a whole number of cycles: {c} cycles, {r} the rest. */
  cyclesRest: string;
  underCycle: string;
  /** Check mode. {s} sleep, {b} time in bed, {n} minutes, {a}–{z} norm, {g} gap. */
  checkTotal: string;
  seamExact: string;
  seamNear: string;
  seamMid: string;
  normBelow: string;
  normWithin: string;
  normAbove: string;
  sameTimes: string;
  noSleep: string;
  /** Night table. {bed}, {asleep}, {wake} clock times; {r} minutes of a cut cycle. */
  nightButton: string;
  nightCaption: string;
  nightPartial: string;
  phaseNone: string;
}

/** The English texts. The RU page overrides them in `data-labels`. */
const DEFAULT_LABELS: Labels = {
  cycleForms: "cycle|cycles",
  recommended: "Recommended",
  yesterday: "previous day",
  tomorrow: "next day",
  hour: "h",
  minute: "min",
  ofSleep: "of sleep",
  inBed: "in bed",
  bedtimeHint: "Go to bed at one of these times to wake up at",
  wakeHint: "Set your alarm for one of these times if you go to bed at",
  napHint: "Set your alarm for one of these times if you lie down for a nap at",
  checkHint: "Nearest cycle ends if you go to bed at",
  shortNap: "light sleep only",
  cycleRange: "A sleep cycle is 60–120 min, so {n} min is used. For a short nap, pick Nap.",
  fallAsleepRange: "Time to fall asleep can be 0–180 min, so {n} min is used.",
  invalid: "Enter a valid time to see the suggestions.",
  timeLabels: { bedtime: "Wake-up", wakeup: "Bedtime", nap: "Lying down at", check: "Bedtime" },
  rangeNote: "Recommended at this age: {a}–{b} h. The outlined options are inside it.",
  rangeNone:
    "Recommended at this age: {a}–{b} h. No whole number of {n}-minute cycles fits, so go by the exact time above.",
  exactBed: "Exactly {h} of sleep: go to bed at {t} ({c}).",
  exactWake: "Exactly {h} of sleep: wake up at {t} ({c}).",
  exactRange: "Enter 1 to 16 hours of sleep.",
  cyclesRest: "{c} and {r}",
  underCycle: "less than one cycle",
  checkTotal: "{s} of sleep, {b} in bed: {c}.",
  seamExact: "The alarm rings exactly at the end of a cycle.",
  seamNear: "The alarm rings {n} from the end of a cycle.",
  seamMid: "The nearest end of a cycle is {n} away, so the alarm rings inside one.",
  normBelow:
    "That is {g} short of the recommended {a}–{z} h. Don't set the alarm earlier just to hit the end of a cycle: the extra minutes of sleep matter more.",
  normWithin: "That is within the recommended {a}–{z} h.",
  normAbove: "That is {g} more than the recommended {a}–{z} h.",
  sameTimes: "Bedtime and wake-up time are the same. Enter two different times.",
  noSleep: "With this time to fall asleep there is no sleep left.",
  nightButton: "Phases by the hour",
  nightCaption: "Bedtime {bed}, asleep from {asleep}, alarm {wake}.",
  nightPartial: "cut short, {r}",
  phaseNone: "almost none",
};

const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );

export function mount(container: HTMLElement): void {
  const modeSelect = container.querySelector<HTMLSelectElement>("[data-mode]");
  const timeInput = container.querySelector<HTMLInputElement>("[data-time]");
  const cycleInput = container.querySelector<HTMLInputElement>("[data-cycle]");
  const fallAsleepInput = container.querySelector<HTMLInputElement>("[data-fall-asleep]");
  const formatSelect = container.querySelector<HTMLSelectElement>("[data-clock-format]");
  const nowButton = container.querySelector<HTMLButtonElement>("[data-now]");
  const list = container.querySelector<HTMLElement>("[data-options]");
  const hint = container.querySelector<HTMLElement>("[data-hint]");
  const hintTime = container.querySelector<HTMLElement>("[data-hint-time]");
  const cycleNote = container.querySelector<HTMLElement>("[data-cycle-note]");
  const fallAsleepNote = container.querySelector<HTMLElement>("[data-fall-asleep-note]");
  const timeLabel = container.querySelector<HTMLElement>("[data-time-label]");
  const wakeField = container.querySelector<HTMLElement>("[data-wake-field]");
  const wakeInput = container.querySelector<HTMLInputElement>("[data-wake]");
  const ageSelect = container.querySelector<HTMLSelectElement>("[data-age]");
  const exactInput = container.querySelector<HTMLInputElement>("[data-exact-hours]");
  const exactField = container.querySelector<HTMLElement>("[data-exact-field]");
  const exactLine = container.querySelector<HTMLElement>("[data-exact]");
  const rangeNote = container.querySelector<HTMLElement>("[data-range-note]");
  const checkPanel = container.querySelector<HTMLElement>("[data-check]");
  const night = container.querySelector<HTMLElement>("[data-night]");
  const nightCaption = container.querySelector<HTMLElement>("[data-night-caption]");
  const nightBody = container.querySelector<HTMLElement>("[data-night-body]");
  if (!modeSelect || !timeInput || !list) return;

  let labels = DEFAULT_LABELS;
  const rawLabels = container.getAttribute("data-labels");
  if (rawLabels) {
    try {
      labels = { ...DEFAULT_LABELS, ...(JSON.parse(rawLabels) as Partial<Labels>) };
    } catch {
      labels = DEFAULT_LABELS;
    }
  }

  let lastMode = modeSelect.value as UiMode;
  /** Cycle count of the card whose night is shown; null = the one nearest mid-range. */
  let chosenCycles: number | null = null;

  const num = (input: HTMLInputElement | null, fallback: number): number => {
    if (!input) return fallback;
    const value = readNum(input);
    return Number.isFinite(value) ? value : fallback;
  };

  /**
   * `<input type="time">` always hands us 24-hour values, so the 12-hour display is a
   * pure presentation choice made here rather than anything the engine knows about.
   */
  function display(minutes: number): string {
    const twelve = formatSelect?.value === "12";
    if (!twelve) return formatClock(minutes);
    const hours = Math.floor(minutes / 60);
    const rest = String(minutes % 60).padStart(2, "0");
    const suffix = hours < 12 ? "AM" : "PM";
    const shown = hours % 12 === 0 ? 12 : hours % 12;
    return `${shown}:${rest} ${suffix}`;
  }

  function durationText(minutes: number): string {
    const { hours, minutes: mins } = splitDuration(minutes);
    if (hours === 0) return `${mins} ${labels.minute}`;
    if (mins === 0) return `${hours} ${labels.hour}`;
    return `${hours} ${labels.hour} ${mins} ${labels.minute}`;
  }

  const dayNote = (dayOffset: number): string =>
    dayOffset < 0 ? ` · ${labels.yesterday}` : dayOffset > 0 ? ` · ${labels.tomorrow}` : "";

  /** "5 cycles" or "5 cycles and 30 min". */
  function cyclesText(fullCycles: number, restMinutes: number): string {
    if (fullCycles === 0) return labels.underCycle;
    const cycles = countOf(fullCycles, labels.cycleForms);
    if (restMinutes === 0) return cycles;
    return fill(labels.cyclesRest, { c: cycles, r: durationText(restMinutes) });
  }

  function toggle(el: HTMLElement | null, show: boolean) {
    el?.classList.toggle("hidden", !show);
  }

  function renderOption(option: SleepOption, onNight?: () => void): HTMLElement {
    const card = document.createElement("li");
    card.className = option.recommended
      ? "relative rounded-xl border-2 border-zinc-900 dark:border-zinc-100 bg-white dark:bg-zinc-900 p-4"
      : "rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4";

    const head = document.createElement("div");

    const time = document.createElement("div");
    time.className = "text-2xl font-bold tabular-nums whitespace-nowrap";
    time.textContent = display(option.timeMinutes);
    head.appendChild(time);

    if (option.recommended) {
      const badge = document.createElement("span");
      // On the card's top edge: next to the time, "11:15 PM" did not fit on one line.
      badge.className =
        "absolute -top-2.5 right-3 rounded-full bg-zinc-900 dark:bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white dark:text-zinc-900";
      badge.textContent = labels.recommended;
      head.appendChild(badge);
    }
    card.appendChild(head);

    const meta = document.createElement("div");
    meta.className = "mt-1 text-xs text-zinc-600 dark:text-zinc-400";
    const cycles = countOf(option.cycles, labels.cycleForms);
    const day = dayNote(option.dayOffset);
    meta.textContent = option.shortNap
      ? `${durationText(option.sleepMinutes)} · ${labels.shortNap}${day}`
      : `${cycles} · ${durationText(option.sleepMinutes)} ${labels.ofSleep}${day}`;
    card.appendChild(meta);

    const bed = document.createElement("div");
    // ≥ 4.5:1 in both themes: this is the line with the time actually spent in bed.
    bed.className = "mt-0.5 text-xs text-zinc-600 dark:text-zinc-400";
    bed.textContent = `${durationText(option.inBedMinutes)} ${labels.inBed}`;
    card.appendChild(bed);

    if (onNight) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.nightCycles = String(option.cycles);
      button.className =
        "mt-2 inline-flex min-h-11 sm:min-h-8 items-center text-xs underline decoration-dotted underline-offset-4 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 aria-pressed:font-semibold aria-pressed:decoration-solid";
      button.textContent = labels.nightButton;
      button.addEventListener("click", onNight);
      card.appendChild(button);
    }
    return card;
  }

  const phaseText = (range: PhaseRange): string => {
    if (range === null || range[1] === 0) return labels.phaseNone;
    return `${range[0]}–${range[1]} ${labels.minute}`;
  };

  /** The night cycle by cycle; hidden when there is no night to show. */
  function renderNight(
    plan: { bedMinutes: number; sleepMinutes: number } | null,
    cycleMinutes = 90,
    fallAsleepMinutes = 15,
  ) {
    if (!night || !nightBody) return;
    toggle(night, plan !== null);
    nightBody.textContent = "";
    if (!plan) return;
    const rows = nightTimeline({ ...plan, cycleMinutes, fallAsleepMinutes });
    if (nightCaption && rows.length > 0) {
      nightCaption.textContent = fill(labels.nightCaption, {
        bed: display(plan.bedMinutes),
        asleep: display(rows[0].startMinutes),
        wake: display(rows[rows.length - 1].endMinutes),
      });
    }
    for (const row of rows) {
      const tr = document.createElement("tr");
      tr.className = "border-t border-zinc-100 dark:border-zinc-800";
      const cell = (text: string, extra: string) => {
        const td = document.createElement("td");
        td.className = `px-2 sm:px-4 py-2 ${extra}`;
        td.textContent = text;
        tr.appendChild(td);
      };
      const muted = "text-right text-zinc-600 dark:text-zinc-400";
      cell(String(row.cycle), "tabular-nums");
      cell(`${display(row.startMinutes)}–${display(row.endMinutes)}`, "tabular-nums");
      if (row.partial) {
        const td = document.createElement("td");
        td.colSpan = 2;
        td.className = `px-2 sm:px-4 py-2 ${muted}`;
        td.textContent = fill(labels.nightPartial, { r: durationText(row.minutes) });
        tr.appendChild(td);
      } else {
        cell(phaseText(row.deep), muted);
        cell(phaseText(row.rem), muted);
      }
      nightBody.appendChild(tr);
    }
  }

  function showInvalid(text: string) {
    const empty = document.createElement("li");
    empty.className = "text-sm text-zinc-600 dark:text-zinc-400 sm:col-span-2 lg:col-span-4";
    empty.textContent = text;
    list.appendChild(empty);
  }

  function exactMinutes(): number | null {
    const raw = exactInput?.value.trim() ?? "";
    if (!exactInput || raw === "") return null;
    // "7:30" as well as "7,5" and "7.5".
    const clock = parseClock(raw);
    return clock ?? Math.round(readNum(exactInput) * 60);
  }

  function renderExact(mode: UiMode, cycleMinutes: number, fallAsleepMinutes: number) {
    if (!exactLine) return;
    const wanted = exactMinutes();
    const applies = mode === "bedtime" || mode === "wakeup";
    const off =
      applies && wanted !== null && !(wanted >= EXACT_LIMITS.min && wanted <= EXACT_LIMITS.max);
    exactInput?.setAttribute("aria-invalid", String(off));
    exactLine.textContent = "";
    if (off) exactLine.textContent = labels.exactRange;
    else if (applies && wanted !== null) {
      const exact = sleepExactly({
        mode,
        time: timeInput.value,
        sleepMinutes: wanted,
        cycleMinutes,
        fallAsleepMinutes,
      });
      if (exact) {
        exactLine.textContent = fill(mode === "bedtime" ? labels.exactBed : labels.exactWake, {
          h: durationText(exact.sleepMinutes),
          t: display(exact.timeMinutes),
          c: cyclesText(exact.fullCycles, exact.restMinutes),
        });
      }
    }
    toggle(exactLine, exactLine.textContent !== "");
  }

  function updateCheck() {
    const range = sleepRangeForAge(ageSelect?.value ?? "adult");
    const result = checkNight({
      bed: timeInput.value,
      wake: wakeInput?.value ?? "",
      cycleMinutes: num(cycleInput, 90),
      fallAsleepMinutes: num(fallAsleepInput, 15),
      range,
    });
    toggle(checkPanel, result.valid);
    if (hintTime) hintTime.textContent = result.valid ? display(result.bedMinutes) : "—";
    if (!result.valid) {
      const reasons = { time: labels.invalid, same: labels.sameTimes, noSleep: labels.noSleep };
      showInvalid(reasons[result.reason ?? "time"]);
      renderNight(null);
      return;
    }
    if (checkPanel) {
      const norm = {
        a: range.min / 60,
        z: range.max / 60,
        g: durationText(result.gapMinutes),
      };
      const minutes = durationText(result.seamDistance);
      const lines = [
        fill(labels.checkTotal, {
          s: durationText(result.sleepMinutes),
          b: durationText(result.inBedMinutes),
          c: cyclesText(result.fullCycles, result.restMinutes),
        }),
        result.verdict === "below"
          ? fill(labels.normBelow, norm)
          : result.verdict === "above"
            ? fill(labels.normAbove, norm)
            : fill(labels.normWithin, norm),
        result.seamDistance === 0
          ? labels.seamExact
          : fill(result.atSeam ? labels.seamNear : labels.seamMid, { n: minutes }),
      ];
      checkPanel.textContent = "";
      lines.forEach((text, i) => {
        const p = document.createElement("p");
        p.className =
          i === 0 ? "text-lg font-semibold" : "text-sm text-zinc-700 dark:text-zinc-300";
        p.textContent = text;
        checkPanel.appendChild(p);
      });
    }
    for (const option of [result.before, result.after]) {
      if (option) list.appendChild(renderOption(option));
    }
    renderNight(
      { bedMinutes: result.bedMinutes, sleepMinutes: result.sleepMinutes },
      result.cycleMinutes,
      result.fallAsleepMinutes,
    );
  }

  function updateList(mode: SleepMode) {
    const range = sleepRangeForAge(ageSelect?.value ?? "adult");
    const result = calculateSleep({
      mode,
      time: timeInput.value,
      cycleMinutes: num(cycleInput, 90),
      fallAsleepMinutes: num(fallAsleepInput, 15),
      range,
    });
    toggle(checkPanel, false);
    if (hintTime) {
      hintTime.textContent = result.valid ? display(result.anchorMinutes) : "—";
    }
    renderExact(mode, result.cycleMinutes, result.fallAsleepMinutes);
    if (rangeNote) {
      const any = result.options.some((o) => o.recommended);
      rangeNote.textContent = fill(any ? labels.rangeNote : labels.rangeNone, {
        a: range.min / 60,
        b: range.max / 60,
        n: result.cycleMinutes,
      });
      toggle(rangeNote, result.valid && mode !== "nap");
    }
    if (!result.valid) {
      showInvalid(labels.invalid);
      renderNight(null);
      return;
    }

    const planFor = (option: SleepOption) => ({
      bedMinutes: mode === "bedtime" ? option.timeMinutes : result.anchorMinutes,
      sleepMinutes: option.sleepMinutes,
    });
    const showNight = (option: SleepOption) => {
      for (const b of list.querySelectorAll<HTMLElement>("[data-night-cycles]")) {
        b.setAttribute("aria-pressed", String(b.dataset.nightCycles === String(option.cycles)));
      }
      renderNight(planFor(option), result.cycleMinutes, result.fallAsleepMinutes);
    };
    const withNight = night !== null && mode !== "nap";
    for (const option of result.options) {
      const pick = () => {
        chosenCycles = option.cycles;
        showNight(option);
      };
      list.appendChild(renderOption(option, withNight ? pick : undefined));
    }
    if (!withNight) {
      renderNight(null);
      return;
    }
    const middle = (range.min + range.max) / 2;
    const nearest = result.options.reduce((best, o) =>
      Math.abs(o.sleepMinutes - middle) < Math.abs(best.sleepMinutes - middle) ? o : best,
    );
    showNight(result.options.find((o) => o.cycles === chosenCycles) ?? nearest);
  }

  /** The engine replaced what is typed (out of range, not a number): say so, never hide it. */
  function flagReplaced(
    input: HTMLInputElement | null,
    note: HTMLElement | null,
    clamped: boolean,
    text: string,
    used: number,
  ) {
    const typed = (input?.value.trim() ?? "") !== "";
    const off = typed && (clamped || !Number.isFinite(readNum(input)));
    input?.setAttribute("aria-invalid", String(off));
    input?.classList.toggle("ring-2", off);
    input?.classList.toggle("ring-amber-500", off);
    if (note) note.textContent = off ? fill(text, { n: used }) : "";
    toggle(note, off);
  }

  function update() {
    const mode = modeSelect.value as UiMode;
    if (mode !== lastMode) {
      lastMode = mode;
      chosenCycles = null;
    }
    if (timeLabel) timeLabel.textContent = labels.timeLabels[mode];
    toggle(wakeField, mode === "check");
    toggle(exactField, mode === "bedtime" || mode === "wakeup");

    if (hint) {
      hint.textContent = {
        bedtime: labels.bedtimeHint,
        wakeup: labels.wakeHint,
        nap: labels.napHint,
        check: labels.checkHint,
      }[mode];
    }
    const { cycleClamped, cycleMinutes, fallAsleepClamped, fallAsleepMinutes } = calculateSleep({
      mode: "bedtime",
      time: "",
      cycleMinutes: num(cycleInput, 90),
      fallAsleepMinutes: num(fallAsleepInput, 15),
    });
    flagReplaced(cycleInput, cycleNote, cycleClamped, labels.cycleRange, cycleMinutes);
    flagReplaced(
      fallAsleepInput,
      fallAsleepNote,
      fallAsleepClamped,
      labels.fallAsleepRange,
      fallAsleepMinutes,
    );

    list.textContent = "";
    if (mode === "check") {
      renderExact(mode, cycleMinutes, 0);
      toggle(rangeNote, false);
      updateCheck();
    } else {
      updateList(mode);
    }
  }

  /** The time already typed keeps its meaning: an alarm stays an alarm, a bedtime a bedtime. */
  function carryTime() {
    const mode = modeSelect.value as UiMode;
    if (!wakeInput || mode === lastMode) return;
    if (mode === "check" && lastMode === "bedtime" && timeInput.value) {
      wakeInput.value = timeInput.value;
      timeInput.value = "23:00";
    } else if (mode === "bedtime" && lastMode === "check" && wakeInput.value) {
      timeInput.value = wakeInput.value;
    }
  }

  nowButton?.addEventListener("click", () => {
    const now = new Date();
    // "Now" means lying down now: a night's sleep, a nap, or the check if one is chosen.
    if (modeSelect.value === "bedtime") modeSelect.value = "wakeup";
    timeInput.value = formatClock(now.getHours() * 60 + now.getMinutes());
    update();
  });

  // Before `update`: it needs the mode the user is leaving.
  modeSelect.addEventListener("input", carryTime);
  modeSelect.addEventListener("change", carryTime);
  const controls = [
    modeSelect,
    timeInput,
    wakeInput,
    ageSelect,
    exactInput,
    cycleInput,
    fallAsleepInput,
    formatSelect,
  ];
  for (const control of controls) {
    control?.addEventListener("input", update);
    control?.addEventListener("change", update);
  }
  bindArrowStep(cycleInput, { step: 5, min: 60, max: 120 });
  bindArrowStep(fallAsleepInput, { min: 0, max: 180 });
  bindArrowStep(exactInput, { step: 0.5, min: 1, max: 16 });
  update();
}
