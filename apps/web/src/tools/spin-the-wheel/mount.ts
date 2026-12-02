import {
  type ParsedWheel,
  type Removal,
  type SpinRecord,
  WHEEL_MODES,
  type WheelMode,
  type WheelSegment,
  type WheelWeights,
  buildSegments,
  clampSeconds,
  entryLines,
  historyCsv,
  knockoutUnits,
  lineOf,
  numberRange,
  parsePalette,
  parseWheel,
  readWheelQuery,
  removeLine,
  resolveWeights,
  restoreLines,
  segmentAtPointer,
  setWeight,
  shuffleLines,
  sortLines,
  spinSegments,
  takeOne,
  tallyHistory,
  uniqueLines,
  wheelQuery,
  wheelTemplates,
} from "@belun/tool-engines/utility/spin-the-wheel";
import { bindCopy } from "../../lib/copy";
import { isEmbed, toolPageUrl } from "../../lib/embed-runtime";
import { embedPath } from "../../lib/embed-snippet.mjs";
import { formatInt, formatNumber, formatPercent, parseNum, readNum } from "../../lib/num";
import { runFairness } from "./fairness";
import { WheelSound, confetti, paintEmpty, paintFixed, paintSectors } from "./paint";
import { setupSaved } from "./saved";
import { type Strings, fill } from "./strings";

const TAU = Math.PI * 2;
const MAX_FILE = 1024 * 1024;
const MAX_ODDS_ROWS = 100;
/** How long the winner stays on the wheel before it is taken off the list. */
const HOLD_MS = 1200;
const LONG_LINK = 2000;
/** Height of the wheel-only widget at 640 px, measured; the embed dialog's default. */
const WHEEL_ONLY_HEIGHT = 730;

const PALETTES: Record<string, string> = {
  default: "",
  pastel: "#fecaca, #fed7aa, #fef08a, #bbf7d0, #bae6fd, #ddd6fe",
  bright: "#ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #a855f7",
  mono: "#18181b, #52525b, #a1a1aa, #3f3f46, #d4d4d8, #71717a",
};

/** Quartic ease-out: fast off the line, long slow settle, no overshoot. */
const easeOut = (t: number) => 1 - (1 - t) ** 4;

interface Out {
  removal: Removal;
  place: number | null;
}

export function mount(root: HTMLElement): void {
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const entriesInput = q<HTMLTextAreaElement>("[data-entries]");
  const canvas = q<HTMLCanvasElement>("[data-canvas]");
  const spinBtn = q<HTMLButtonElement>("[data-spin]");
  const modeSelect = q<HTMLSelectElement>("[data-mode]");
  const stringsEl = root.querySelector("[data-strings]");
  const ctx = canvas?.getContext("2d");
  if (!entriesInput || !canvas || !spinBtn || !modeSelect || !stringsEl || !ctx) return;

  const strings = JSON.parse(stringsEl.textContent ?? "{}") as Strings;
  const lang = root.dataset.lang === "ru" ? "ru" : "en";
  const embed = isEmbed();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const confettiCanvas = q<HTMLCanvasElement>("[data-confetti]");
  const stage = q<HTMLElement>("[data-stage]");
  const editor = q<HTMLElement>("[data-editor]");
  const panels = q<HTMLElement>("[data-panels]");
  const seriesSelect = q<HTMLSelectElement>("[data-series]");
  const templateSelect = q<HTMLSelectElement>("[data-template]");
  const colorsInput = q<HTMLInputElement>("[data-colors]");
  const paletteSelect = q<HTMLSelectElement>("[data-palette]");
  const secondsInput = q<HTMLInputElement>("[data-seconds]");
  const titleInput = q<HTMLInputElement>("[data-title-input]");
  const titleEl = q<HTMLElement>("[data-title]");
  const countEl = q<HTMLElement>("[data-count]");
  const noteEl = q<HTMLElement>("[data-note]");
  const errorEl = q<HTMLElement>("[data-error]");
  const winnerLabel = q<HTMLElement>("[data-winner-label]");
  const winnerEl = q<HTMLElement>("[data-winner]");
  const winnerEmpty = q<HTMLElement>("[data-winner-empty]");
  const stopBtn = q<HTMLButtonElement>("[data-stop]");
  const uniqueBtn = q<HTMLButtonElement>("[data-unique]");
  const undoBtn = q<HTMLButtonElement>("[data-undo]");
  const shareUrlEl = q<HTMLInputElement>("[data-share-url]");
  const shareNote = q<HTMLElement>("[data-share-note]");
  const obsUrlEl = q<HTMLInputElement>("[data-obs-url]");
  const onlyWheelBox = q<HTMLInputElement>("[data-only-wheel]");
  const soundBtn = q<HTMLButtonElement>("[data-sound]");
  const fullBtn = q<HTMLButtonElement>("[data-full-btn]");
  const oddsPanel = q<HTMLDetailsElement>("[data-odds-panel]");
  const oddsBody = q<HTMLElement>("[data-odds]");
  const idleLabel = spinBtn.dataset.idle ?? "";
  const resultLabel = winnerLabel?.textContent?.trim() ?? "";

  let parsed: ParsedWheel = { entries: [], truncated: 0, duplicates: 0 };
  let weights: WheelWeights = resolveWeights([]);
  let segments: WheelSegment[] = [];
  let sprite: HTMLCanvasElement | null = null;
  let rotation = 0;
  let spinning = false;
  let skip = false;
  let soundOn = false;
  let seriesLeft = 0;
  /** The list edit waiting for the winner to be read; run by `flush`. */
  let pending: (() => void) | null = null;
  let timer = 0;
  let history: SpinRecord[] = [];
  let outs: Out[] = [];
  let previous: { text: string; mode: WheelMode } | null = null;
  const sound = new WheelSound();

  const num = (n: number) => formatInt(n);
  const pct = (share: number) => {
    const p = share * 100;
    const digits = p > 0 && p < 0.1 ? 3 : p < 10 ? 2 : 1;
    return formatPercent(p, { maxDecimals: digits });
  };
  const mode = (): WheelMode => {
    const value = modeSelect.value as WheelMode;
    return WHEEL_MODES.includes(value) ? value : "keep";
  };
  const seconds = () => clampSeconds(readNum(secondsInput));
  const palette = () => parsePalette(colorsInput?.value ?? "");
  const query = () =>
    wheelQuery({
      entries: entryLines(entriesInput.value),
      mode: mode(),
      title: titleInput?.value ?? "",
      seconds: seconds(),
      colors: palette(),
    });

  // ── Start: a wheel in the URL, then the last one of this browser ───────────
  const storageKey = `belun:wheel:${lang}`;
  const params = new URLSearchParams(location.search);
  const fromLink = params.has("w");
  function apply(search: string): void {
    const s = readWheelQuery(search);
    if (s.entries.length > 0 && entriesInput) entriesInput.value = s.entries.join("\n");
    if (modeSelect) modeSelect.value = s.mode;
    if (secondsInput) secondsInput.value = String(s.seconds);
    if (colorsInput) colorsInput.value = s.colors.join(", ");
    if (titleInput) titleInput.value = s.title;
  }
  if (fromLink) apply(location.search);
  else if (!embed) {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const s = JSON.parse(saved) as { q?: string; sound?: boolean };
        if (s.q) apply(s.q);
        soundOn = s.sound === true;
      }
    } catch {
      /* no storage, or someone else's data: start with the example */
    }
  }
  if (embed && params.get("view") === "wheel") root.dataset.view = "wheel";
  if (embed && params.get("bg") === "none") document.documentElement.dataset.wheelBg = "none";

  let saveTimer = 0;
  function autosave(): void {
    if (embed || fromLink) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ q: query(), sound: soundOn }));
      } catch {
        /* private mode: the link still works */
      }
    }, 400);
  }

  // ── Drawing ────────────────────────────────────────────────────────────────
  const dpr = () => Math.min(3, window.devicePixelRatio || 1);
  const size = () => canvas.clientWidth || 320;

  function sizeCanvases(): void {
    for (const c of [canvas, confettiCanvas]) {
      if (!c) continue;
      const px = Math.round(size() * dpr());
      if (c.width === px) continue;
      c.width = px;
      c.height = px;
      c.getContext("2d")?.setTransform(dpr(), 0, 0, dpr(), 0, 0);
    }
  }

  /** The wheel as a bitmap: 500 labels cost nothing per frame. */
  function renderSprite(): void {
    sprite = document.createElement("canvas");
    const px = Math.round(size() * dpr());
    sprite.width = px;
    sprite.height = px;
    const c = sprite.getContext("2d");
    if (!c) return;
    c.setTransform(dpr(), 0, 0, dpr(), px / 2, px / 2);
    paintSectors(c, segments, size() / 2 - 10);
  }

  function draw(moving = false): void {
    if (!ctx) return;
    const s = size();
    const center = s / 2;
    const radius = center - 10;
    ctx.clearRect(0, 0, s, s);
    if (segments.length === 0) {
      paintEmpty(ctx, center, radius);
      return;
    }
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(rotation);
    if (moving && sprite) ctx.drawImage(sprite, -center, -center, s, s);
    else paintSectors(ctx, segments, radius);
    ctx.restore();
    paintFixed(ctx, center, radius);
  }

  // ── The list ───────────────────────────────────────────────────────────────
  function notes(): string {
    const out: string[] = [];
    if (parsed.truncated > 0) out.push(fill(strings.truncated, num(parsed.truncated)));
    if (parsed.duplicates > 0) out.push(fill(strings.duplicates, num(parsed.duplicates)));
    const zero = weights.units.filter((u) => u === 0).length - weights.crowdedOut;
    if (zero > 0) out.push(fill(strings.zero, num(zero)));
    if (weights.percentSum !== null) {
      const sum = formatNumber(weights.percentSum, { maxDecimals: 3 });
      if (weights.note === "scaled") out.push(fill(strings.scaled, sum));
      if (weights.note === "rest") {
        const rest = formatNumber(100 - weights.percentSum, { maxDecimals: 3 });
        out.push(fill(strings.rest, rest));
      }
      if (weights.crowdedOut > 0) out.push(fill(strings.crowded, num(weights.crowdedOut)));
    }
    return out.length > 0 ? ` ${out.join(" ")}` : "";
  }

  function rebuild(): void {
    if (!entriesInput) return;
    parsed = parseWheel(entriesInput.value);
    weights = resolveWeights(parsed.entries);
    const units = mode() === "knockout" ? knockoutUnits(weights.units) : weights.units;
    segments = buildSegments(
      parsed.entries.map((e) => e.label),
      palette(),
      units,
    );
    if (countEl) countEl.textContent = num(segments.length);
    if (noteEl) noteEl.textContent = notes();
    if (uniqueBtn) uniqueBtn.hidden = parsed.duplicates === 0;
    if (errorEl) errorEl.hidden = true;
    if (titleEl) {
      const title = titleInput?.value.trim() ?? "";
      titleEl.textContent = title;
      titleEl.hidden = title === "";
    }
    const all = seriesSelect?.querySelector<HTMLOptionElement>('option[value="all"]');
    if (all && seriesSelect) {
      all.disabled = mode() === "keep";
      if (all.disabled && seriesSelect.value === "all") seriesSelect.value = "1";
    }
    links();
    renderOdds();
    renderSprite();
    draw();
    autosave();
  }

  function links(): void {
    const qs = query();
    const hasList = parsed.entries.length > 0;
    if (shareUrlEl) shareUrlEl.value = hasList ? `${toolPageUrl()}?${qs}` : "";
    if (shareNote) {
      const length = shareUrlEl?.value.length ?? 0;
      shareNote.hidden = length < LONG_LINK;
      shareNote.textContent = fill(strings.longLink, num(length));
    }
    if (embed) return;
    const only = onlyWheelBox?.checked ?? true;
    // Read by the embed dialog (lib/embed-dialog.ts): the code carries this very wheel.
    root.dataset.embedQuery = `${only ? "view=wheel&" : ""}${qs}`;
    root.dataset.embedHeight = only ? String(WHEEL_ONLY_HEIGHT) : "";
    if (obsUrlEl) {
      const path = embedPath({ lang, category: "utility", slug: "spin-the-wheel" });
      obsUrlEl.value = `${location.origin}${path}?theme=light&view=wheel&bg=none&${qs}`;
    }
  }

  function setText(text: string): void {
    if (entriesInput) entriesInput.value = text;
    rebuild();
  }

  /** Replace the whole list, remembering the old one for one step back. */
  function load(text: string, nextMode?: WheelMode): void {
    if (spinning || !entriesInput || !modeSelect) return;
    stopSeries();
    flush();
    previous = {
      text: restoreLines(
        entriesInput.value,
        outs.map((o) => o.removal),
      ),
      mode: mode(),
    };
    if (undoBtn) undoBtn.hidden = false;
    if (nextMode) modeSelect.value = nextMode;
    outs = [];
    renderOuts();
    clearWinner();
    setText(text);
  }

  // ── Odds ───────────────────────────────────────────────────────────────────
  function oddsText(index: number): string {
    const p = weights.total > 0 ? weights.units[index] / weights.total : 0;
    if (mode() === "knockout") {
      const now = segments.find((s) => s.index === index)?.chance ?? 0;
      return `${strings.dropsNow} ${pct(now)}\n${strings.wins} ${pct(p)}`;
    }
    if (p <= 0) return "—";
    // Above 95 % "1 in …" would round to a misleading "1 in 1".
    if (p > 0.95) return pct(p);
    const oneIn = fill(strings.oneIn, formatNumber(1 / p, { maxDecimals: 1 / p < 10 ? 1 : 0 }));
    return mode() === "stock" ? pct(p) : `${pct(p)} · ${oneIn}`;
  }

  function renderOdds(): void {
    if (!oddsBody || !oddsPanel?.open) return;
    const rows = parsed.entries.slice(0, MAX_ODDS_ROWS);
    const more = q<HTMLElement>("[data-odds-more]");
    if (more) {
      more.hidden = parsed.entries.length <= rows.length;
      more.textContent = fill(strings.more, num(parsed.entries.length - rows.length));
    }
    const same =
      oddsBody.children.length === rows.length &&
      rows.every((e, i) => (oddsBody.children[i] as HTMLElement).dataset.label === e.label);
    if (!same) {
      oddsBody.textContent = "";
      for (const e of rows) {
        const tr = document.createElement("tr");
        tr.dataset.label = e.label;
        tr.className = "border-t border-zinc-100 dark:border-zinc-800";
        const name = document.createElement("td");
        name.className = "py-1 pr-2 break-words";
        const dot = document.createElement("span");
        dot.className = "mr-2 inline-block w-2.5 h-2.5 rounded-full align-middle";
        name.append(dot, document.createTextNode(e.label));
        const cell = document.createElement("td");
        cell.className = "py-1 pr-2";
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.className =
          "w-20 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-sm";
        input.setAttribute("aria-label", fill(strings.weightOf, e.label));
        cell.append(input);
        const chance = document.createElement("td");
        chance.className = "py-1 text-right font-mono text-xs whitespace-pre-line";
        tr.append(name, cell, chance);
        oddsBody.append(tr);
      }
    }
    for (const [i, e] of rows.entries()) {
      const tr = oddsBody.children[i] as HTMLElement;
      const input = tr.querySelector("input");
      if (input && input !== document.activeElement) {
        const w = formatNumber(e.weight, { maxDecimals: 3, grouping: false });
        input.value = e.percent ? `${w}%` : w;
      }
      const dot = tr.querySelector<HTMLElement>("span");
      if (dot) {
        dot.style.backgroundColor =
          segments.find((s) => s.index === i)?.color ?? "rgba(113,113,122,.3)";
      }
      const chance = tr.lastElementChild;
      if (chance) chance.textContent = oddsText(i);
    }
  }

  oddsBody?.addEventListener("input", (e) => {
    const input = e.target as HTMLInputElement;
    const row = input.closest("tr");
    if (!row || !entriesInput) return;
    const index = [...(oddsBody.children as unknown as HTMLElement[])].indexOf(row);
    const entry = parsed.entries[index];
    const percent = input.value.includes("%");
    const value = parseNum(input.value.replace("%", ""));
    if (!entry || !Number.isFinite(value) || value < 0) return;
    stopSeries();
    clearWinner();
    setText(setWeight(entriesInput.value, entry.line, value, percent));
  });
  oddsBody?.addEventListener("focusout", () => setTimeout(renderOdds, 0));
  oddsPanel?.addEventListener("toggle", renderOdds);

  // ── Result, knocked-out list, history ──────────────────────────────────────
  function clearWinner(): void {
    if (winnerLabel) winnerLabel.textContent = resultLabel;
    if (winnerEl) {
      winnerEl.textContent = "";
      winnerEl.hidden = true;
    }
    if (winnerEmpty) winnerEmpty.hidden = false;
  }

  function showWinner(title: string, label: string): void {
    if (winnerLabel) winnerLabel.textContent = title;
    if (winnerEl) {
      winnerEl.textContent = label;
      winnerEl.hidden = false;
    }
    if (winnerEmpty) winnerEmpty.hidden = true;
  }

  function celebrate(): void {
    if (confettiCanvas && !reduceMotion) {
      confetti(
        confettiCanvas,
        segments.map((s) => s.color),
      );
    }
    if (soundOn) sound.finish();
  }

  function renderOuts(): void {
    const wrap = q<HTMLElement>("[data-out-wrap]");
    const list = q<HTMLElement>("[data-out-list]");
    const count = q<HTMLElement>("[data-out-count]");
    if (!wrap || !list) return;
    wrap.hidden = outs.length === 0;
    if (count) count.textContent = num(outs.length);
    list.textContent = "";
    for (const o of [...outs].reverse()) {
      const li = document.createElement("li");
      const place = o.place === null ? "" : ` — ${fill(strings.place, num(o.place))}`;
      li.textContent = `${o.removal.label}${place}`;
      list.append(li);
    }
  }

  const kindText: Record<SpinRecord["kind"], string> = {
    win: strings.kindWin,
    out: strings.kindOut,
    last: strings.kindLast,
  };

  function renderHistory(): void {
    const wrap = q<HTMLElement>("[data-history-wrap]");
    const list = q<HTMLElement>("[data-history]");
    const tally = q<HTMLElement>("[data-tally]");
    const empty = q<HTMLElement>("[data-history-empty]");
    const count = q<HTMLElement>("[data-history-count]");
    if (!wrap || !list || !tally) return;
    wrap.hidden = history.length === 0;
    if (empty) empty.hidden = history.length > 0;
    if (count) count.textContent = history.length > 0 ? num(history.length) : "";
    list.textContent = "";
    // Newest first — that is the line people read after a spin.
    for (const [i, r] of [...history].reverse().slice(0, 300).entries()) {
      const li = document.createElement("li");
      li.className = "flex items-baseline gap-2";
      const n = document.createElement("span");
      n.className = "w-6 shrink-0 text-right font-mono text-xs text-zinc-500";
      n.textContent = String(history.length - i);
      const name = document.createElement("span");
      name.className = "min-w-0 break-words";
      name.textContent = r.kind === "win" ? r.label : `${r.label} (${kindText[r.kind]})`;
      li.append(n, name);
      list.append(li);
    }
    tally.textContent = "";
    const counted = history.filter((r) => r.kind !== "last").map((r) => r.label);
    for (const row of tallyHistory(counted, lang)) {
      const li = document.createElement("li");
      li.className = "flex items-baseline justify-between gap-3";
      const name = document.createElement("span");
      name.className = "truncate";
      name.textContent = row.label;
      const value = document.createElement("span");
      value.className = "shrink-0 font-mono text-xs text-zinc-500";
      value.textContent = `${formatInt(row.count)} · ${formatPercent(row.percent)}`;
      li.append(name, value);
      tally.append(li);
    }
  }

  function record(label: string, kind: SpinRecord["kind"]): void {
    history.push({ label, kind, at: Date.now() });
    renderHistory();
  }

  // ── Spinning ───────────────────────────────────────────────────────────────
  function flush(): void {
    clearTimeout(timer);
    const job = pending;
    pending = null;
    job?.();
  }

  function stopSeries(): void {
    seriesLeft = 0;
    if (stopBtn) stopBtn.hidden = true;
  }

  function setBusy(busy: boolean): void {
    spinning = busy;
    if (editor) editor.inert = busy;
    if (panels) panels.inert = busy;
    if (spinBtn) {
      spinBtn.textContent = busy ? strings.skip : idleLabel;
      spinBtn.setAttribute("aria-busy", String(busy));
    }
  }

  function problem(): string | null {
    if (segments.length === 0) return strings.empty;
    if (segments.length > 1) return null;
    if (weights.crowdedOut > 0) return fill(strings.crowded, num(weights.crowdedOut));
    if (mode() === "knockout") return strings.oneLeft;
    // The last pupil or the last prize may still be drawn.
    if (mode() !== "keep" && (outs.length > 0 || mode() === "stock")) return null;
    return strings.needTwo;
  }

  function takeOff(index: number): void {
    const entry = parsed.entries[index];
    if (!entry || !entriesInput) return;
    const m = mode();
    if (m === "keep") return;
    const place = m === "knockout" ? segments.length : null;
    // The list may have been edited by hand while the winner was on screen.
    const line = lineOf(entriesInput.value, entry.label, entry.line);
    if (line === -1) return;
    const edit =
      m === "stock" ? takeOne(entriesInput.value, line) : removeLine(entriesInput.value, line);
    if (edit.removal) outs.push({ removal: edit.removal, place });
    renderOuts();
    setText(edit.text);
    if (m === "knockout" && segments.length === 1) {
      const last = segments[0].label;
      record(last, "last");
      showWinner(strings.last, last);
      celebrate();
    }
  }

  function settle(index: number): void {
    const segment = segments.find((s) => s.index === index);
    const entry = parsed.entries[index];
    if (!segment || !entry) return;
    const knockout = mode() === "knockout";
    const title = knockout ? strings.out : strings.winner;
    showWinner(`${title} · ${pct(segment.chance)}`, entry.label);
    record(entry.label, knockout ? "out" : "win");
    if (knockout) {
      if (soundOn) sound.finish();
    } else celebrate();

    pending = () => takeOff(index);
    if (seriesLeft !== Number.POSITIVE_INFINITY) seriesLeft = Math.max(0, seriesLeft - 1);
    const next = () => {
      flush();
      if (seriesLeft > 0 && problem() === null) timer = window.setTimeout(spin, 300);
      else stopSeries();
    };
    if (reduceMotion && seriesLeft === 0) next();
    else timer = window.setTimeout(next, HOLD_MS);
  }

  function spin(): void {
    if (spinning) {
      skip = true;
      return;
    }
    flush();
    const why = problem();
    if (errorEl) {
      errorEl.hidden = why === null;
      errorEl.textContent = why ?? "";
    }
    if (why !== null) {
      stopSeries();
      return;
    }
    if (soundOn) sound.unlock();
    clearWinner();

    const from = ((rotation % TAU) + TAU) % TAU;
    const length = seconds();
    const result = spinSegments(segments, {
      from,
      turns: Math.max(4, Math.round(length * 1.3)),
      durationMs: length * 1000 + Math.random() * 400,
    });
    if (!result) return;
    if (reduceMotion) {
      rotation = result.rotation;
      draw();
      settle(result.winnerIndex);
      return;
    }

    setBusy(true);
    skip = false;
    const distance = result.rotation - from;
    const start = performance.now();
    let under = segmentAtPointer(from, segments);

    function frame(now: number): void {
      if (!result) return;
      const t = skip ? 1 : Math.min(1, Math.max(0, (now - start) / result.durationMs));
      rotation = from + distance * easeOut(t);
      draw(t < 1);
      const at = segmentAtPointer(rotation, segments);
      if (at !== under && soundOn) sound.tick();
      under = at;
      if (t < 1) {
        requestAnimationFrame(frame);
        return;
      }
      setBusy(false);
      // Read the winner off the final geometry rather than trusting the number we
      // started with: if the two ever disagree, the pointer is the honest answer.
      settle(at);
    }
    requestAnimationFrame(frame);
  }

  function start(): void {
    if (!spinning) {
      const series = seriesSelect?.value ?? "1";
      seriesLeft = series === "all" ? Number.POSITIVE_INFINITY : Number(series) || 1;
      if (stopBtn) stopBtn.hidden = seriesLeft < 2;
    }
    spin();
  }

  spinBtn.addEventListener("click", start);
  canvas.addEventListener("click", start);
  canvas.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) start();
  });
  stopBtn?.addEventListener("click", stopSeries);

  // ── Editor ─────────────────────────────────────────────────────────────────
  // The list changed by hand: the shown winner belongs to the list that is gone.
  entriesInput.addEventListener("input", () => {
    stopSeries();
    flush();
    clearWinner();
    rebuild();
  });
  for (const el of [colorsInput, secondsInput, titleInput]) {
    el?.addEventListener("input", () => {
      if (pending) flush();
      rebuild();
    });
  }
  modeSelect.addEventListener("change", () => {
    stopSeries();
    flush();
    rebuild();
  });
  onlyWheelBox?.addEventListener("change", links);
  secondsInput?.addEventListener("change", () => {
    secondsInput.value = String(seconds());
    rebuild();
  });
  paletteSelect?.addEventListener("change", () => {
    if (colorsInput) colorsInput.value = PALETTES[paletteSelect.value] ?? "";
    rebuild();
  });

  q("[data-shuffle]")?.addEventListener("click", () => setText(shuffleLines(entriesInput.value)));
  q("[data-sort]")?.addEventListener("click", () => setText(sortLines(entriesInput.value, lang)));
  uniqueBtn?.addEventListener("click", () => setText(uniqueLines(entriesInput.value)));
  q("[data-clear]")?.addEventListener("click", () => {
    load("");
    entriesInput.focus();
  });
  undoBtn?.addEventListener("click", () => {
    if (!previous) return;
    const back = previous;
    load(back.text, back.mode);
  });
  q("[data-restore]")?.addEventListener("click", () => {
    if (spinning) return;
    stopSeries();
    flush();
    const text = restoreLines(
      entriesInput.value,
      outs.map((o) => o.removal),
    );
    outs = [];
    renderOuts();
    clearWinner();
    setText(text);
  });

  templateSelect?.addEventListener("change", () => {
    const tpl = wheelTemplates(lang).find((x) => x.id === templateSelect.value);
    if (tpl) load(tpl.lines.join("\n"), tpl.mode);
    templateSelect.value = "";
  });

  // Example buttons in the page text.
  document.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest?.<HTMLElement>("[data-wheel-load]");
    if (!btn) return;
    const tpl = wheelTemplates(lang).find((x) => x.id === btn.dataset.wheelLoad);
    const text = btn.dataset.lines ?? tpl?.lines.join("\n") ?? "";
    const next = (btn.dataset.mode ?? tpl?.mode ?? "keep") as WheelMode;
    if (!text || spinning) return;
    load(text, next);
    root.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    canvas.focus({ preventScroll: true });
  });

  const fileInput = q<HTMLInputElement>("[data-file]");
  q("[data-file-btn]")?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    if (file.size > MAX_FILE) {
      if (errorEl) {
        errorEl.textContent = strings.fileTooBig;
        errorEl.hidden = false;
      }
      return;
    }
    const bytes = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      // Excel on a Russian Windows saves CSV in this encoding.
      text = new TextDecoder("windows-1251").decode(bytes);
    }
    load(text.trim());
  });

  q("[data-range-fill]")?.addEventListener("click", () => {
    const read = (sel: string) => {
      const raw = q<HTMLInputElement>(sel)?.value.trim() ?? "";
      return /^-?\d{1,12}$/.test(raw) ? Number(raw) : Number.NaN;
    };
    const { lines: list, error } = numberRange(
      read("[data-range-from]"),
      read("[data-range-to]"),
      read("[data-range-step]"),
    );
    const el = q<HTMLElement>("[data-range-error]");
    if (el) {
      el.hidden = error === null;
      el.textContent =
        error === "not-integer"
          ? strings.rangeNotInteger
          : error === "too-many"
            ? strings.rangeTooMany
            : error === "empty"
              ? strings.rangeEmpty
              : "";
    }
    if (error === null) load(list.join("\n"));
  });

  // ── History buttons, links, files ──────────────────────────────────────────
  q("[data-clear-history]")?.addEventListener("click", () => {
    history = [];
    renderHistory();
  });
  const time = (at: number) =>
    new Date(at).toLocaleTimeString(lang === "ru" ? "ru-RU" : "en-US", { hour12: false });
  bindCopy(q<HTMLButtonElement>("[data-copy-history]"), () =>
    history
      .map((r, i) => {
        const kind = r.kind === "win" ? "" : ` (${kindText[r.kind]})`;
        return `${i + 1}. ${r.label}${kind} — ${time(r.at)}`;
      })
      .join("\n"),
  );
  function download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  q("[data-csv]")?.addEventListener("click", () => {
    const csv = historyCsv(history, strings.csvHeader, kindText, lang === "ru" ? ";" : ",");
    download(new Blob([csv], { type: "text/csv;charset=utf-8" }), "wheel-history.csv");
  });
  q("[data-png]")?.addEventListener("click", () => {
    const px = 1600;
    const out = document.createElement("canvas");
    out.width = px;
    out.height = px;
    const c = out.getContext("2d");
    if (!c) return;
    const scale = 4;
    const s = px / scale;
    c.setTransform(scale, 0, 0, scale, px / 2, px / 2);
    c.rotate(rotation);
    paintSectors(c, segments, s / 2 - 10);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    paintFixed(c, s / 2, s / 2 - 10);
    out.toBlob((blob) => blob && download(blob, "wheel.png"), "image/png");
  });
  bindCopy(q<HTMLButtonElement>("[data-share]"), () => shareUrlEl?.value);
  bindCopy(q<HTMLButtonElement>("[data-obs]"), () => obsUrlEl?.value);
  for (const el of [shareUrlEl, obsUrlEl]) el?.addEventListener("focus", () => el.select());
  q("[data-get-code]")?.addEventListener("click", () => {
    document.querySelector<HTMLButtonElement>("[data-embed-open]")?.click();
  });

  for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-fair]")) {
    btn.addEventListener("click", () => {
      const out = q<HTMLElement>("[data-fair-out]");
      if (!out || segments.length === 0) return;
      runFairness(out, {
        spins: Number(btn.dataset.fair),
        knockout: mode() === "knockout",
        entries: parsed.entries,
        units: weights.units,
        strings,
        pct,
      });
    });
  }

  if (!embed) {
    setupSaved(root, {
      strings,
      current: query,
      title: () => titleInput?.value.trim() ?? "",
      open(search) {
        const s = readWheelQuery(search);
        if (s.entries.length === 0) return;
        load(s.entries.join("\n"));
        apply(search);
        rebuild();
      },
    });
  }

  // ── Sound and full screen ──────────────────────────────────────────────────
  function renderSound(): void {
    soundBtn?.setAttribute("aria-pressed", String(soundOn));
    const label = soundOn ? strings.soundOn : strings.soundOff;
    soundBtn?.setAttribute("aria-label", label);
    if (soundBtn) soundBtn.title = label;
    root.querySelector("[data-sound-on]")?.classList.toggle("hidden", !soundOn);
    root.querySelector("[data-sound-off]")?.classList.toggle("hidden", soundOn);
  }
  soundBtn?.addEventListener("click", () => {
    soundOn = !soundOn;
    if (soundOn) {
      sound.unlock();
      sound.tick();
    }
    renderSound();
    autosave();
  });

  const isFull = () => stage?.hasAttribute("data-full") ?? false;
  function setFull(on: boolean): void {
    if (!stage) return;
    stage.toggleAttribute("data-full", on);
    document.documentElement.style.overflow = on ? "hidden" : "";
    fullBtn?.setAttribute("aria-pressed", String(on));
    const label = on ? strings.exitFull : strings.enterFull;
    fullBtn?.setAttribute("aria-label", label);
    if (fullBtn) fullBtn.title = label;
    sizeCanvases();
    renderSprite();
    draw(spinning);
  }
  fullBtn?.addEventListener("click", () => {
    const on = !isFull();
    setFull(on);
    // Without the API (iPhone, an iframe without permission) the overlay still fills the window.
    // Focus the spin button, or Space would press this one again.
    spinBtn.focus({ preventScroll: true });
    if (on) void stage?.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && isFull()) setFull(false);
  });
  document.addEventListener("keydown", (e) => {
    if (!isFull()) return;
    if (e.key === "Escape") setFull(false);
    else if (e.key === " " && !(e.target as Element | null)?.closest?.("button, [role=button]")) {
      e.preventDefault();
      if (!e.repeat) start();
    }
  });

  new ResizeObserver(() => {
    sizeCanvases();
    renderSprite();
    draw(spinning);
  }).observe(canvas);

  sizeCanvases();
  renderSound();
  rebuild();
}
