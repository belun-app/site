import {
  type Finger,
  type LetterStat,
  type SpeedLevel,
  type SpeedRule,
  type TimedKey,
  type TypingRun,
  type TypingTestStats,
  earlyFinish,
  evenness,
  fingerErrors,
  fingerOf,
  scoreByRules,
  speedDrift,
  speedLevel,
  speedSegments,
  typingPercentile,
  weakLetters,
} from "@belun/tool-engines/utility/typing-speed-test";
import { formatInt, formatNumber, formatPercent, pageLocale } from "../../lib/num";
import { countOf } from "../../lib/plural";

/** Page texts for the detailed result (JSON in `data-labels`). */
export interface TypingLabels {
  /** The unit the page leads with: big number of the card, chart, history */
  unit: "cpm" | "wpm";
  /** "{p}" = percent of participants, "{level}" = level name */
  verdict: string;
  levels: Record<SpeedLevel, string>;
  /** "{cpm}" and "{wpm}" = speed of the record before this run */
  newRecord: string;
  firstRecord: string;
  /** "{cpm}", "{wpm}" = speed, "{what}" = length and content of the run */
  record: string;
  cpmUnit: string;
  wpmUnit: string;
  /** Plural forms of "error" and "key press" */
  errors: string;
  presses: string;
  secondsShort: string;
  /** Length of a run that ended early: "{s}", and "{m}" with "{s}" */
  seconds: string;
  minutes: string;
  /** "{n}" = percent */
  driftDown: string;
  driftUp: string;
  driftFlat: string;
  /** "{misses}", "{total}" */
  letter: string;
  noLetters: string;
  /** "{finger}", "{misses}" */
  finger: string;
  fingers: Record<Finger, string>;
  rules: Record<SpeedRule, string>;
  accuracy: string;
  /** "{cpm}", "{wpm}", "{strokes}", "{accuracy}", "{what}", "{url}" */
  share: string;
  /** Keys "words-ru", "text-en", ... or "custom", "weak" */
  sources: Record<string, string>;
  /** Keys in seconds */
  durations: Record<string, string>;
  card: { title: string; study: string; file: string };
  historyCount: string;
  chart: string;
  /** Plural forms of "character" */
  chars: string;
  /** "{chars}" = number with its noun */
  customReady: string;
  customCut: string;
  customEmpty: string;
}

export interface RunDetails {
  stats: TypingTestStats;
  run: TypingRun;
  elapsedMs: number;
  keys: readonly TimedKey[];
  letters: ReadonlyMap<string, LetterStat>;
  /** Every character typed, spaces and fixed typos included */
  typedChars: number;
  /** Key presses of the typed text, Shift included */
  strokes: number;
  /** The record before this run, null when there was none; undefined when none is kept */
  previousBest: TypingRun | null | undefined;
}

export const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);

/** Share of participants slower than the result; "99,9 %" at the very top. */
export function percentText(wpm: number): string {
  const p = typingPercentile(wpm);
  return formatPercent(p > 99 ? Math.min(99.9, Math.floor(p * 10) / 10) : Math.round(p), {
    maxDecimals: 1,
  });
}

/** "2,5 с", "1 мин 15 с" */
function spentText(labels: TypingLabels, seconds: number): string {
  const tenths = Math.round(seconds * 10) / 10;
  if (tenths < 60) return fill(labels.seconds, { s: formatNumber(tenths, { maxDecimals: 1 }) });
  const whole = Math.round(seconds);
  return fill(labels.minutes, { m: formatInt(Math.floor(whole / 60)), s: formatInt(whole % 60) });
}

/** "1 минута, русские слова"; an own text that ended early shows its real time. */
export function runWhat(
  labels: TypingLabels,
  run: Pick<TypingRun, "duration" | "source" | "language" | "seconds">,
): string {
  const source = labels.sources[`${run.source}-${run.language}`] ?? labels.sources[run.source];
  const early = earlyFinish(run);
  if (early !== null) return `${spentText(labels, early)}, ${source}`;
  // Stored before the real time was kept: the selected length says nothing about it.
  if (run.source === "custom" && run.seconds === undefined) return source;
  return `${labels.durations[String(run.duration)] ?? run.duration}, ${source}`;
}

/** "312 зн/мин" and "62 WPM", the page's own unit first. */
function speeds(labels: TypingLabels, r: { cpm: number; wpm: number }): [string, string] {
  const cpm = `${formatInt(r.cpm)} ${labels.cpmUnit}`;
  const wpm = `${formatInt(r.wpm)} ${labels.wpmUnit}`;
  return labels.unit === "wpm" ? [wpm, cpm] : [cpm, wpm];
}

/** "Ваш рекорд: 312 зн/мин (1 минута, русские слова)." */
export function bestText(labels: TypingLabels, best: TypingRun): string {
  return fill(labels.record, {
    cpm: formatInt(best.cpm),
    wpm: formatInt(best.wpm),
    what: runWhat(labels, best),
  });
}

export function verdictText(labels: TypingLabels, wpm: number): string {
  return fill(labels.verdict, { p: percentText(wpm), level: labels.levels[speedLevel(wpm)] });
}

function el(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function setText(root: HTMLElement, selector: string, text: string): void {
  const node = root.querySelector<HTMLElement>(selector);
  if (node) node.textContent = text;
}

function renderChart(root: HTMLElement, labels: TypingLabels, d: RunDetails): void {
  const box = root.querySelector<HTMLElement>("[data-chart]");
  if (!box) return;
  const segments = speedSegments(d.keys, d.elapsedMs);
  const shown = (cpm: number) => formatInt(labels.unit === "wpm" ? cpm / 5 : cpm);
  const top = Math.max(1, ...segments.map((s) => s.cpm));
  box.textContent = "";
  for (const s of segments) {
    const col = el("div", "flex min-w-0 flex-1 flex-col items-center justify-end");
    if (s.errors > 0) {
      const errors = el("span", "text-[11px] text-red-600 dark:text-red-400 tabular-nums");
      errors.textContent = `×${formatInt(s.errors)}`;
      col.append(errors);
    }
    col.append(
      el("span", "text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums", shown(s.cpm)),
    );
    const bar = el("div", "w-full rounded-t bg-emerald-600 dark:bg-emerald-500");
    bar.style.height = `${Math.max(2, Math.round((s.cpm / top) * 72))}px`;
    col.append(bar);
    col.append(
      el(
        "span",
        "mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums",
        formatInt(Math.round(s.toSec)),
      ),
    );
    box.append(col);
  }
  const spoken = segments.map((s) => {
    const span = `${formatInt(Math.round(s.fromSec))}–${formatInt(Math.round(s.toSec))}`;
    return `${span} ${labels.secondsShort}: ${shown(s.cpm)}`;
  });
  box.setAttribute("aria-label", `${labels.chart}: ${spoken.join("; ")}`);

  const even = evenness(segments);
  setText(root, "[data-evenness]", even === null ? "—" : formatPercent(even));
  const drift = speedDrift(segments);
  let driftText = "";
  if (drift !== null) {
    const n = formatPercent(Math.abs(drift));
    if (Math.abs(drift) < 3) driftText = labels.driftFlat;
    else driftText = fill(drift < 0 ? labels.driftDown : labels.driftUp, { n });
  }
  setText(root, "[data-drift]", driftText);
}

function renderLetters(root: HTMLElement, labels: TypingLabels, d: RunDetails): string[] {
  const list = root.querySelector<HTMLElement>("[data-letters]");
  const weak = weakLetters(d.letters);
  if (list) {
    list.textContent = "";
    for (const w of weak) {
      const li = el("li");
      li.append(el("span", "font-mono font-semibold", w.letter));
      const finger = fingerOf(w.letter);
      const text = fill(labels.letter, {
        misses: countOf(w.misses, labels.errors),
        total: countOf(w.total, labels.presses),
      });
      li.append(` — ${text}${finger ? ` (${labels.fingers[finger]})` : ""}`);
      list.append(li);
    }
    if (weak.length === 0) list.append(el("li", "", labels.noLetters));
  }
  const worst = fingerErrors(d.letters)[0];
  setText(
    root,
    "[data-finger]",
    worst && worst.misses > 1
      ? fill(labels.finger, {
          finger: labels.fingers[worst.finger],
          misses: countOf(worst.misses, labels.errors),
        })
      : "",
  );
  root.querySelector("[data-btn-weak]")?.classList.toggle("hidden", weak.length === 0);
  return weak.map((w) => w.letter);
}

function recordText(labels: TypingLabels, d: RunDetails): string {
  if (d.previousBest === undefined || d.stats.cpm <= 0) return "";
  if (d.previousBest === null) return labels.firstRecord;
  if (d.stats.cpm > d.previousBest.cpm) {
    return fill(labels.newRecord, {
      cpm: formatInt(d.previousBest.cpm),
      wpm: formatInt(d.previousBest.wpm),
    });
  }
  return bestText(labels, d.previousBest);
}

/** Fills everything below the basic numbers. Returns the letters worth a drill. */
export function renderDetails(root: HTMLElement, labels: TypingLabels, d: RunDetails): string[] {
  setText(root, "[data-verdict]", verdictText(labels, d.stats.wpm));
  setText(root, "[data-strokes]", formatInt(Math.round(d.strokes / (d.elapsedMs / 60000))));
  setText(root, "[data-record]", recordText(labels, d));
  renderChart(root, labels, d);
  const weak = renderLetters(root, labels, d);

  const rules = root.querySelector<HTMLElement>("[data-rules]");
  if (rules) {
    rules.textContent = "";
    for (const r of scoreByRules(d.stats, d.typedChars, d.elapsedMs)) {
      const tr = el("tr", "border-t border-zinc-200 dark:border-zinc-700");
      tr.dataset.rule = r.rule;
      tr.append(el("td", "py-1.5 pr-3", labels.rules[r.rule]));
      tr.append(el("td", "py-1.5 pr-3 tabular-nums text-right", formatInt(r.cpm)));
      tr.append(el("td", "py-1.5 tabular-nums text-right", formatInt(r.wpm)));
      rules.append(tr);
    }
  }
  return weak;
}

/** One line for a message or a CV. */
export function shareText(labels: TypingLabels, d: RunDetails, url: string): string {
  return fill(labels.share, {
    cpm: formatInt(d.stats.cpm),
    wpm: formatInt(d.stats.wpm),
    strokes: formatInt(Math.round(d.strokes / (d.elapsedMs / 60000))),
    accuracy: formatPercent(d.stats.accuracy, { maxDecimals: 1 }),
    what: runWhat(labels, d.run),
    url,
  });
}

/** The result as a 1200×630 picture. */
export function drawCard(labels: TypingLabels, d: RunDetails, name: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  const line = (text: string, y: number, size: number, weight: number, color: string) => {
    const font = (px: number) =>
      `${weight} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    let px = size;
    c.font = font(px);
    while (c.measureText(text).width > 1040 && px > 18) {
      px -= 2;
      c.font = font(px);
    }
    c.fillStyle = color;
    c.fillText(text, 80, y);
  };
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, 1200, 630);
  c.fillStyle = "#059669";
  c.fillRect(0, 0, 1200, 14);
  line(labels.card.title, 95, 34, 600, "#52525b");
  if (name) line(name, 155, 44, 700, "#18181b");
  const [first, second] = speeds(labels, d.stats);
  line(first, 290, 120, 700, "#18181b");
  const accuracy = formatPercent(d.stats.accuracy, { maxDecimals: 1 });
  line(`${second} · ${labels.accuracy} ${accuracy}`, 365, 44, 600, "#3f3f46");
  line(verdictText(labels, d.stats.wpm), 440, 34, 400, "#047857");
  const date = new Date(d.run.at).toLocaleDateString(pageLocale());
  line(`${runWhat(labels, d.run)} · ${date}`, 500, 32, 400, "#52525b");
  line(labels.card.study, 548, 24, 400, "#71717a");
  line("belun.app", 594, 28, 700, "#18181b");
  return canvas;
}

/** "23.11.2026, 14:05 — 312 зн/мин, 62 WPM, 97,8 % · 1 минута, русские слова" */
export function historyLine(labels: TypingLabels, r: TypingRun): string {
  const date = new Date(r.at).toLocaleString(pageLocale(), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const speed = speeds(labels, r).join(", ");
  const accuracy = formatPercent(r.accuracy, { maxDecimals: 1 });
  return `${date} — ${speed}, ${accuracy} · ${runWhat(labels, r)}`;
}
