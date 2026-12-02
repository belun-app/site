/**
 * Reference tables of the words-to-minutes page. Times and word counts come out of the engine
 * at build time; the measured seconds are recordings of the six English voices of Windows
 * (Windows.Media.SpeechSynthesis, rate 1, rendered to a file on 2026-11-24).
 */
import {
  SILENT_READING_WPM,
  SPEECH_PACE_WPM,
  VOICE_RATES,
  WINDOWS_VOICES,
  WORDS_PER_SCRIPT_PAGE,
  clockOf,
  cueTime,
  parseScript,
  readCue,
  speakToken,
  speedShare,
  voicePace,
  voiceSeconds,
  wordsToMinutes,
} from "@belun/tool-engines/text/words-to-minutes-calculator";
import { SPEECH_SAMPLES } from "./speech-samples";

export const int = (n: number) => n.toLocaleString("en-US");

export const timeOf = (words: number, wpm?: number) =>
  wordsToMinutes({ direction: "wordsToTime", words, wpm });
export const wordsIn = (seconds: number, wpm?: number) =>
  wordsToMinutes({ direction: "timeToWords", targetSeconds: seconds, wpm });

/** Every hundred up to 2,000, and every fifty at the short end. */
const WORD_LADDER = [
  50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950,
  1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 2000, 2500, 3000, 4000, 5000, 7500, 10000,
];

export const timeRows = WORD_LADDER.map((words) => {
  const t = timeOf(words);
  return {
    words,
    slow: t.slow.clock,
    average: t.average.clock,
    fast: t.fast.clock,
    silent: t.silentReading.clock,
    pages: t.scriptPages.toFixed(1),
  };
});

const MINUTE_LADDER = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 18, 20, 25, 30, 45, 60];

export const minuteRows = MINUTE_LADDER.map((minutes) => {
  const r = wordsIn(minutes * 60);
  return {
    link: clockOf(minutes * 60),
    label: minutes < 1 ? `${minutes * 60} sec` : `${minutes} min`,
    slow: r.wordsAtSlow,
    average: r.wordsAtAverage,
    fast: r.wordsAtFast,
    pages: (r.wordsAtAverage / WORDS_PER_SCRIPT_PAGE).toFixed(1),
  };
});

/** How figures and shorthand are said: the engine's own reading. */
const FIGURES: [string, string][] = [
  ["2026", ""],
  ["1905", ""],
  ["3.14", ""],
  ["12.4%", ""],
  ["1,250", ""],
  ["$19.99", ""],
  ["$48.6", "million"],
  ["$17,350,000", ""],
  ["10:30", ""],
  ["9/30/2026", ""],
  ["22nd", ""],
  ["2019–2021", ""],
  ["5km", ""],
  ["R&D", ""],
  ["FBI", ""],
  ["e.g.", ""],
  ["555-123-4567", ""],
  ["belun.app/text/", ""],
];

export const figureRows = FIGURES.map(([raw, next]) => {
  const said = speakToken(raw, next);
  if (!said.changed) throw new Error(`speech-tables: ${raw} is not expanded`);
  return {
    raw: next ? `${raw} ${next}` : raw,
    said: said.words.join(" "),
    words: said.words.length,
    written: next ? 2 : 1,
  };
});

/** Seconds per voice, in the order of WINDOWS_VOICES. */
const MEASURED: Record<string, number[]> = {
  plain: [43.01, 46.69, 50.27, 46.4, 55.83, 55.85],
  alice: [71.24, 76.19, 81.7, 71.28, 86.99, 86.93],
  gettysburg: [78.19, 84.63, 89.92, 80.96, 98.14, 98.22],
  statute: [57.17, 60.81, 63.77, 57.4, 70.56, 70.57],
  results: [62.85, 67.4, 70.6, 66.61, 82.39, 82.33],
};

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** The same voices over five texts: what was measured, and what two estimates say. */
export const sampleRows = SPEECH_SAMPLES.map((sample) => {
  const seconds = MEASURED[sample.id];
  if (!seconds || seconds.length !== WINDOWS_VOICES.length) {
    throw new Error(`speech-tables: no measurement for ${sample.id}`);
  }
  const script = parseScript(sample.text);
  const measured = mean(seconds);
  const byWords = mean(WINDOWS_VOICES.map((v) => voicePace(script.writtenWords, v)));
  const byModel = mean(WINDOWS_VOICES.map((v) => voiceSeconds(script, v)));
  return {
    title: sample.title,
    kind: sample.kind,
    id: sample.id,
    written: script.writtenWords,
    said: script.words,
    measured,
    byWords,
    byModel,
    wpm: Math.round((script.writtenWords / measured) * 60),
  };
});

const sample = (id: string) => {
  const row = sampleRows.find((r) => r.id === id);
  if (!row) throw new Error(`speech-tables: no sample ${id}`);
  return row;
};
export const numbersSample = sample("results");
export const storySample = sample("alice");

/** "−8%" / "+41%" against the measured time. */
export function offBy(estimate: number, measured: number): string {
  const percent = Math.round((estimate / measured - 1) * 100);
  return percent === 0 ? "0%" : `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

export const voiceRows = WINDOWS_VOICES.map((voice, i) => ({
  name: voice.name.replace("Microsoft ", ""),
  accent: voice.accent,
  wpm: voice.wpm,
  story: Math.round((storySample.written / MEASURED.alice[i]) * 60),
  figures: Math.round((numbersSample.written / MEASURED.results[i]) * 60),
  thousand: clockOf(voicePace(1000, voice)),
}));

/** What a speed setting does to the time, in the engine and in a browser. */
const zira = WINDOWS_VOICES.find((v) => v.name.endsWith("Zira")) ?? WINDOWS_VOICES[0];
const percent = (share: number) => `${Math.round(share * 100)}%`;
export const speedRows = VOICE_RATES.map((rate) => ({
  rate: `${rate}×`,
  exact: percent(speedShare(rate)),
  browser: percent(speedShare(rate, "chromium")),
  exactClock: clockOf(voicePace(1000, zira, rate)),
  browserClock: clockOf(voicePace(1000, zira, rate, "chromium")),
}));
export const browserShare = (rate: number) => percent(speedShare(rate, "chromium"));

export const voiceRange = {
  low: Math.min(...WINDOWS_VOICES.map((v) => v.wpm)),
  high: Math.max(...WINDOWS_VOICES.map((v) => v.wpm)),
};

/** Directions and what the calculator does with each, with the default settings. */
export const cueRows = [
  "[pause]",
  "[pause 3s]",
  "[10 sec]",
  "[beat]",
  "[slide]",
  "[slide 8s]",
  "[applause 4s]",
  "(pause)",
  "[walk to the window]",
  "(see page 4)",
  "ANNA:",
  "# Opening",
].map((raw) => {
  const inner = raw.slice(1, -1);
  const bracketed = /^[[(]/.test(raw);
  const cue = bracketed ? readCue(inner) : null;
  const script = parseScript(`${raw} Good evening.`.replace("# Opening ", "# Opening\n"));
  const seconds = cue ? cueTime({ ...cue, at: 0, raw }, {}) : 0;
  return {
    raw,
    words: script.words - 2,
    seconds,
    what: cue
      ? cue.kind === "slide"
        ? "slide change"
        : cue.kind === "reaction"
          ? "time for the audience"
          : "pause"
      : script.words > 2
        ? "read aloud, unless you tick parentheses"
        : raw.startsWith("#")
          ? "title of a section, not said"
          : bracketed
            ? "direction, not said"
            : "speaker label, not said",
  };
});

/** What a minute over costs in words. */
export const cutRows = [10, 30, 60, 120, 300].map((seconds) => {
  const r = wordsIn(seconds);
  return {
    over: seconds < 60 ? `${seconds} sec` : `${seconds / 60} min`,
    slow: r.wordsAtSlow,
    average: r.wordsAtAverage,
    fast: r.wordsAtFast,
  };
});

/** Read 300 words, note the time, read your own rate off this. */
export const SELF_TEST_WORDS = 300;
export const selfTestRows = [90, 105, 120, 135, 150, 165, 180, 210].map((seconds) => {
  const wpm = Math.round(SELF_TEST_WORDS / (seconds / 60));
  return { clock: clockOf(seconds), wpm, thousand: timeOf(1000, wpm).headline.clock };
});

/** Words per minute with a source. 9,300 words are ACX's figure for a finished hour. */
export const paceRows = [
  {
    where: "Prepared speech, the most effective range",
    wpm: [120, 160],
    source: "Toastmasters, Your Speaking Voice",
    href: "https://toastmasterscdn.azureedge.net/medias/files/department-documents/education-documents/199-your-speaking-voice.pdf",
  },
  {
    where: "University lectures",
    wpm: [145],
    source: "Wingrove 2017",
    href: "https://doi.org/10.1016/j.jeap.2017.10.010",
  },
  {
    where: "Audiobook narration",
    wpm: [9300 / 60],
    source: "ACX, 9,300 words an hour",
    href: "https://help.acx.com/s/article/how-long-will-my-narrated-audiobook-be",
  },
  {
    where: "Phone conversation, one person's turns",
    wpm: [164],
    source: "Yuan, Liberman & Cieri 2006",
    href: "https://www.ldc.upenn.edu/sites/default/files/interspeech2006-towards-integrated-understanding.pdf",
  },
  {
    where: "TED talks",
    wpm: [169],
    source: "Wingrove 2017",
    href: "https://doi.org/10.1016/j.jeap.2017.10.010",
  },
  {
    where: "Reading a text aloud",
    wpm: [183],
    source: "Brysbaert 2019",
    href: "https://doi.org/10.1016/j.jml.2019.104047",
  },
  {
    where: "Silent reading, non-fiction",
    wpm: [SILENT_READING_WPM],
    source: "Brysbaert 2019",
    href: "https://doi.org/10.1016/j.jml.2019.104047",
  },
].map((row) => ({
  ...row,
  rate: row.wpm.map((w) => Math.round(w)).join("–"),
  thousand: [...row.wpm]
    .reverse()
    .map((w) => timeOf(1000, Math.round(w)).headline.clock)
    .join("–"),
}));

const TM_RULES = {
  source: "Toastmasters rulebook 2026–27",
  href: "https://content.toastmasters.org/image/upload/v1783463286/1171-speech-contest-rulebook.pdf",
};
const NSDA = {
  source: "NSDA events guide",
  href: "https://www.speechanddebate.org/wp-content/uploads/High-School-Competition-Events-Guide.pdf",
};

/** Limits set by a rule, not by custom. `cap` is the moment a contestant is disqualified. */
export const limitRows = [
  {
    format: "Toastmasters Table Topics",
    from: 60,
    to: 120,
    note: "disqualified under 1:00 or after 2:30",
    ...TM_RULES,
  },
  {
    format: "Three Minute Thesis",
    from: 0,
    to: 180,
    note: "over 3:00 is disqualified",
    source: "Stanford 3MT rules",
    href: "https://vpge.stanford.edu/student-programs/3-minute-thesis/3mt-stanford-rules-criteria-guide",
  },
  {
    format: "YouTube Short",
    from: 0,
    to: 180,
    note: "longest length",
    source: "YouTube Help",
    href: "https://support.google.com/youtube/answer/10059070",
  },
  {
    format: "Toastmasters evaluation",
    from: 120,
    to: 180,
    note: "disqualified under 1:30 or after 3:30",
    ...TM_RULES,
  },
  {
    format: "Ignite talk",
    from: 0,
    to: 300,
    note: "20 slides × 15 s",
    source: "Ignite",
    href: "https://www.ignitetalks.io/",
  },
  {
    format: "PechaKucha 20×20",
    from: 0,
    to: 400,
    note: "20 slides × 20 s",
    source: "PechaKucha",
    href: "https://pechakucha.zendesk.com/hc/en-us/articles/360003419212-The-PechaKucha-20x20-Format",
  },
  {
    format: "Toastmasters International Speech",
    from: 300,
    to: 420,
    note: "disqualified under 4:30 or after 7:30",
    ...TM_RULES,
  },
  { format: "NSDA extemporaneous speech", from: 0, to: 420, note: "seven minutes", ...NSDA },
  { format: "NSDA original oratory", from: 0, to: 600, note: "ten minutes", ...NSDA },
  {
    format: "UN General Assembly, general debate",
    from: 0,
    to: 900,
    note: "voluntary limit",
    source: "United Nations",
    href: "https://gadebate.un.org/en/node/1290",
  },
  {
    format: "TEDx talk",
    from: 0,
    to: 1080,
    note: "longer talks go to review",
    source: "TEDx rules",
    href: "https://www.ted.com/tedx/before-you-apply/tedx-rules",
  },
].map((row) => {
  const top = wordsIn(row.to);
  const floor = row.from ? wordsIn(row.from).wordsAtAverage : 0;
  return {
    ...row,
    length: row.from ? `${clockOf(row.from)}–${clockOf(row.to)}` : clockOf(row.to),
    link: clockOf(row.to),
    words: floor ? `${int(floor)}–${int(top.wordsAtAverage)}` : int(top.wordsAtAverage),
    range: `${int(top.wordsAtSlow)}–${int(top.wordsAtFast)}`,
  };
});

export const leadWords = [250, 500, 750, 1000, 1500, 2000].map((words) => ({
  words,
  clock: timeOf(words).average.clock,
}));
export const leadMinutes = [1, 2, 3, 5, 7, 10].map((minutes) => ({
  minutes,
  words: wordsIn(minutes * 60).wordsAtAverage,
}));

export const PACES = SPEECH_PACE_WPM;
