import { formatNumber, formatPercent } from "@belun/tool-engines/_num";
import {
  atLeastOnce,
  knockoutChances,
  knockoutUnits,
  parseWheel,
  resolveWeights,
  spinsFor,
  spinsUntilAll,
  ticketUnits,
} from "@belun/tool-engines/utility/spin-the-wheel";

/**
 * Tables of the prize-wheel pages. Every chance comes from the engine that draws the wheel,
 * so the text cannot promise odds the tool does not have.
 */

type Lang = "en" | "ru";

export function share(p: number, lang: Lang, maxDecimals = 1): string {
  return formatPercent(p * 100, lang, { maxDecimals });
}

export function int(n: number, lang: Lang): string {
  return formatNumber(n, lang, { maxDecimals: 0 });
}

export interface OddsRow {
  line: string;
  label: string;
  chance: number;
}

/** A list as typed → the chance of every line. */
export function oddsOf(lines: readonly string[]): OddsRow[] {
  const { entries } = parseWheel(lines.join("\n"));
  const { units, total } = resolveWeights(entries);
  return entries.map((e, i) => ({ line: lines[i], label: e.label, chance: units[i] / total }));
}

export interface SpinsRow {
  chance: number;
  in10: number;
  in100: number;
  half: number;
  sure: number;
}

/** How long a prize with a given chance makes you wait. */
export const SPINS_ROWS: SpinsRow[] = [1 / 2, 1 / 4, 1 / 6, 0.1, 0.05, 0.01, 0.001].map((p) => ({
  chance: p,
  in10: atLeastOnce(p, 10),
  in100: atLeastOnce(p, 100),
  half: spinsFor(p, 0.5),
  sure: spinsFor(p, 0.95),
}));

export interface SectorRow {
  n: number;
  angle: number;
  chance: number;
  /** Average spins until every sector has come up. */
  all: number;
  /** Chance that a given sector stays silent for n spins. */
  silent: number;
}

export const SECTOR_ROWS: SectorRow[] = [2, 3, 4, 6, 8, 10, 12, 20, 30, 100].map((n) => ({
  n,
  angle: 360 / n,
  chance: 1 / n,
  all: spinsUntilAll(n),
  silent: 1 - atLeastOnce(1 / n, n),
}));

export interface KnockoutRow {
  label: string;
  tickets: number;
  /** Chance to be knocked out by the first spin, this tool. */
  first: number;
  /** Chance to be the last one standing, this tool. */
  wins: number;
  /** The same on a plain wheel whose sectors are the tickets. */
  naive: number;
}

/** Exact odds of a knockout with tickets, against the plain wheel used the same way. */
export function knockoutRows(players: readonly (readonly [string, number])[]): KnockoutRow[] {
  const tickets = players.map(([, n]) => n);
  const sizes = knockoutUnits(tickets);
  const circle = sizes.reduce((a, b) => a + b, 0);
  const wins = knockoutChances(tickets);
  const naive = knockoutChances(tickets, ticketUnits);
  return players.map(([label, n], i) => ({
    label,
    tickets: n,
    first: sizes[i] / circle,
    wins: wins[i],
    naive: naive[i],
  }));
}
