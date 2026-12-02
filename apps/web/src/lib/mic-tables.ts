import { formatNumber, formatPercent } from "@belun/tool-engines/_num";
import {
  ACTIVE_DB,
  LEVEL_BANDS,
  MIC_LIMITS,
  NOISE_BANDS,
  SNR_BANDS,
  analyzeAudioLevel,
  classifyAudioLevel,
  classifyBandwidth,
  classifyNoise,
  classifySnr,
  dbToShare,
  distanceGainDb,
  percentToDb,
} from "@belun/tool-engines/system/microphone-test";

/**
 * Reference tables of the microphone-test pages, computed by the engine that draws the meter
 * and gives the verdict, so a row carries the limit the tool really uses.
 */

type Lang = "en" | "ru";

/** "−33 dBFS" with a real minus sign. */
export function dbText(n: number, lang: Lang = "en"): string {
  return formatNumber(n, lang, { maxDecimals: 1 }).replace("-", "−");
}

/** "+6" / "−3.5" / "0". */
export function signedDb(n: number, lang: Lang = "en"): string {
  return n > 0 ? `+${dbText(n, lang)}` : dbText(n, lang);
}

export interface LevelRow {
  id: (typeof LEVEL_BANDS)[number]["id"];
  /** Lower border, dBFS; null for the open bottom */
  from: number | null;
  /** Upper border, dBFS; null for the top (clipping) */
  to: number | null;
  /** Upper border as a share of full scale */
  share: string;
}

export function levelRows(lang: Lang): LevelRow[] {
  return LEVEL_BANDS.map((band, i) => {
    const next = LEVEL_BANDS[i + 1];
    const to = next ? percentToDb(next.min) : null;
    return {
      id: band.id,
      from: i === 0 ? null : percentToDb(band.min),
      to,
      share: formatPercent(dbToShare(to ?? 0) * 100, lang, { maxDecimals: 1 }),
    };
  });
}

interface BandRow<Id extends string> {
  id: Id;
  from: number | null;
  to: number | null;
}

function rows<Id extends string>(bands: readonly { id: Id; min: number }[]): BandRow<Id>[] {
  return bands.map((band, i) => ({
    id: band.id,
    from: Number.isFinite(band.min) ? band.min : null,
    to: bands[i + 1]?.min ?? null,
  }));
}

export const NOISE_ROWS = rows(NOISE_BANDS);
export const SNR_ROWS = rows(SNR_BANDS);

/** Microphone distances, cm, against the usual arm's length. */
export const BASE_CM = 50;
export const DISTANCE_ROWS = [5, 10, 15, 25, 50, 100].map((cm) => ({
  cm,
  gain: distanceGainDb(BASE_CM, cm),
}));

/** Device sample rates and what the check says about each. */
export const RATE_ROWS = [8000, 16_000, 32_000, 44_100, 48_000].map((rate) => ({
  rate,
  top: rate / 2,
  band: classifyBandwidth(rate / 2),
}));

// A printed border and the classifier behind the tool must not drift apart.
const at = (db: number) =>
  classifyAudioLevel(analyzeAudioLevel(new Float32Array(64).fill(10 ** (db / 20))));
for (const row of levelRows("en"))
  if (row.from !== null && at(row.from + 0.5) !== row.id)
    throw new Error(`mic-tables: level ${row.id}`);
for (const row of NOISE_ROWS)
  if (row.from !== null && classifyNoise(row.from) !== row.id)
    throw new Error(`mic-tables: noise ${row.id}`);
for (const row of SNR_ROWS)
  if (row.from !== null && classifySnr(row.from) !== row.id)
    throw new Error(`mic-tables: snr ${row.id}`);

export { ACTIVE_DB, MIC_LIMITS };
