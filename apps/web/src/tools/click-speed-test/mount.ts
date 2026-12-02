import {
  type ClickSpeedRank,
  computeClickRhythm,
  computeClickSpeed,
  isPersonalBest,
} from "@belun/tool-engines/utility/click-speed-test";
import { formatInt, formatNumber, formatPercent } from "../../lib/num";

/** Clicks per second, two decimals, in the page language ("6,40" on RU). */
function formatCps(cps: number): string {
  return formatNumber(Number.isFinite(cps) && cps > 0 ? cps : 0, { decimals: 2 });
}

const BEST_KEY = "belun:click-speed-best";

/** Personal bests are stored per duration: { "10": 7.4, "60": 6.1 }. */
type BestMap = Record<string, number>;

function readBests(): BestMap {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: BestMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeBests(bests: BestMap): void {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(bests));
  } catch {
    // Private mode or a full quota — the test still works, the best just isn't kept.
  }
}

export function mount(container: HTMLElement): void {
  const pad = container.querySelector<HTMLButtonElement>("[data-pad]");
  const padLabel = container.querySelector<HTMLElement>("[data-pad-label]");
  const durationSelect = container.querySelector<HTMLSelectElement>("[data-duration]");
  const clicksEl = container.querySelector<HTMLElement>("[data-clicks]");
  const timeLeftEl = container.querySelector<HTMLElement>("[data-time-left]");
  const liveCpsEl = container.querySelector<HTMLElement>("[data-live-cps]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const cpsEl = container.querySelector<HTMLElement>("[data-cps]");
  const cpmEl = container.querySelector<HTMLElement>("[data-cpm]");
  const totalClicksEl = container.querySelector<HTMLElement>("[data-total-clicks]");
  const rankEl = container.querySelector<HTMLElement>("[data-rank]");
  const peakEl = container.querySelector<HTMLElement>("[data-peak]");
  const intervalEl = container.querySelector<HTMLElement>("[data-interval]");
  const consistencyEl = container.querySelector<HTMLElement>("[data-consistency]");
  const bestEl = container.querySelector<HTMLElement>("[data-best]");
  const bestNoteEl = container.querySelector<HTMLElement>("[data-best-note]");
  const resetBtn = container.querySelector<HTMLButtonElement>("[data-btn-reset]");
  if (!pad) return;

  const t = {
    idle: container.dataset.idleText ?? "Click here to start",
    running: container.dataset.runningText ?? "Keep clicking!",
    done: container.dataset.doneText ?? "Time's up",
    noBest: container.dataset.noBestText ?? "—",
    ms: container.dataset.msText ?? "ms",
  };

  const rankLabels: Record<ClickSpeedRank, string> = {
    slow: container.dataset.rankSlow ?? "Warming up",
    average: container.dataset.rankAverage ?? "Average",
    fast: container.dataset.rankFast ?? "Fast",
    "very-fast": container.dataset.rankVeryFast ?? "Very fast",
    insane: container.dataset.rankInsane ?? "Insane",
  };

  let durationSec = Number.parseInt(durationSelect?.value ?? "10", 10) || 10;
  let stamps: number[] = [];
  let startedAt = 0;
  let running = false;
  let finished = false;
  let timerId: number | null = null;

  function stopTimer() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function showBest() {
    if (!bestEl) return;
    const best = readBests()[String(durationSec)];
    bestEl.textContent = typeof best === "number" ? formatCps(best) : t.noBest;
  }

  function paintLive(elapsedMs: number) {
    const left = Math.max(0, durationSec * 1000 - elapsedMs);
    if (timeLeftEl) timeLeftEl.textContent = formatNumber(left / 1000, { decimals: 1 });
    if (clicksEl) clicksEl.textContent = formatInt(stamps.length);
    if (liveCpsEl) {
      const seconds = elapsedMs > 0 ? elapsedMs / 1000 : 0;
      liveCpsEl.textContent = seconds > 0 ? formatCps(stamps.length / seconds) : formatCps(0);
    }
  }

  function finish() {
    running = false;
    finished = true;
    stopTimer();

    const result = computeClickSpeed(stamps.length, durationSec);
    const rhythm = computeClickRhythm(stamps);

    if (cpsEl) cpsEl.textContent = formatCps(result.cps);
    if (cpmEl) cpmEl.textContent = formatInt(result.clicksPerMinute);
    if (totalClicksEl) totalClicksEl.textContent = formatInt(result.clicks);
    if (rankEl) rankEl.textContent = rankLabels[result.rank];
    if (peakEl) peakEl.textContent = formatNumber(rhythm.peakCps);
    if (intervalEl)
      intervalEl.textContent = `${formatNumber(rhythm.averageIntervalMs, { maxDecimals: 0 })} ${t.ms}`;
    if (consistencyEl)
      consistencyEl.textContent = formatPercent(rhythm.consistency, { maxDecimals: 0 });

    const bests = readBests();
    const previous = bests[String(durationSec)] ?? null;
    const beaten = isPersonalBest(result.cps, previous);
    if (beaten) {
      bests[String(durationSec)] = result.cps;
      writeBests(bests);
    }
    if (bestNoteEl) bestNoteEl.classList.toggle("hidden", !beaten);
    showBest();

    if (padLabel) padLabel.textContent = t.done;
    pad?.classList.add("opacity-60");
    resultEl?.classList.remove("hidden");
    paintLive(durationSec * 1000);
  }

  function tick() {
    const elapsed = Date.now() - startedAt;
    if (elapsed >= durationSec * 1000) {
      finish();
      return;
    }
    paintLive(elapsed);
  }

  function registerClick() {
    if (finished) return;
    const now = Date.now();
    if (!running) {
      running = true;
      startedAt = now;
      stamps = [];
      if (padLabel) padLabel.textContent = t.running;
      resultEl?.classList.add("hidden");
      timerId = window.setInterval(tick, 50);
    }
    // A click landing after the window closed belongs to the next run, not this one.
    if (now - startedAt > durationSec * 1000) {
      finish();
      return;
    }
    stamps.push(now);
    paintLive(now - startedAt);
  }

  function reset() {
    running = false;
    finished = false;
    stamps = [];
    startedAt = 0;
    stopTimer();
    durationSec = Number.parseInt(durationSelect?.value ?? "10", 10) || 10;
    if (padLabel) padLabel.textContent = t.idle;
    pad?.classList.remove("opacity-60");
    resultEl?.classList.add("hidden");
    bestNoteEl?.classList.add("hidden");
    if (timeLeftEl) timeLeftEl.textContent = formatNumber(durationSec, { decimals: 1 });
    if (clicksEl) clicksEl.textContent = "0";
    if (liveCpsEl) liveCpsEl.textContent = "0.00";
    showBest();
  }

  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    pad.focus();
    registerClick();
  });

  // Keyboard users get the same test; preventDefault stops the synthetic click
  // that would otherwise double-count every press.
  pad.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    registerClick();
  });

  pad.addEventListener("contextmenu", (event) => event.preventDefault());
  resetBtn?.addEventListener("click", reset);
  durationSelect?.addEventListener("change", reset);

  reset();
}
