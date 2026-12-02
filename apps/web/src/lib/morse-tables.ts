import {
  SERVICE_SIGNALS,
  morseToTimeline,
  textToMorse,
  timelineDuration,
} from "@belun/tool-engines/convert/morse-code-translator";

/**
 * Reference tables for the Morse pages. Every code here is produced by the real engine at
 * build time rather than typed in, so the printed tables cannot drift from the tool.
 */

const CYRILLIC_LETTERS = "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ";
const LATIN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";

const code = (char: string, alphabet: "latin" | "cyrillic") => textToMorse(char, alphabet).output;

/**
 * Мнемонические напевы — the way Russian radio schools teach Morse (ru.wikipedia, «Напевы»).
 * Notation: a doubled vowel is a long syllable (dash), every other syllable is a dot.
 * Variants differ between manuals; these are validated against the engine below, so whichever
 * wording is shown, its rhythm is guaranteed to match the code it sits next to.
 */
const NAPEV: Record<string, string> = {
  А: "ай-даа",
  Б: "баа-ки-те-кут",
  В: "ви-даа-лаа",
  Г: "гаа-раа-жи",
  Д: "доо-ми-ки",
  Е: "есть",
  Ж: "же-ле-зис-тоо",
  З: "заа-каа-ти-ки",
  И: "и-ди",
  Й: "йош-каа-роо-лаа",
  К: "каак-же-таак",
  Л: "лу-наа-ти-ки",
  М: "маа-маа",
  Н: "ноо-мер",
  О: "оо-коо-лоо",
  П: "пи-лаа-поо-ет",
  Р: "ре-шаа-ет",
  С: "си-не-е",
  Т: "таак",
  У: "у-нес-лоо",
  Ф: "фи-ли-моон-чик",
  Х: "хи-ми-чи-те",
  Ц: "цаа-пли-наа-ши",
  Ч: "чаа-шаа-тоо-нет",
  Ш: "шаа-роо-ваа-раа",
  Щ: "щаа-ваам-не-шаа",
  Ъ: "твёёр-дыый-не-мяяг-киий",
  Ы: "ыы-не-наа-доо",
  Ь: "тоо-мяг-кий-знаак",
  Э: "э-ле-роо-ни-ки",
  Ю: "ю-ли-аа-наа",
  Я: "я-маал-я-маал",
  "0": "оо-коо-лоо-ноо-лаа",
  "1": "и-тооль-коо-оо-днаа",
  "2": "две-не-хоо-роо-шоо",
  "3": "три-те-бе-маа-лоо",
  "4": "че-тве-ре-те-каа",
  "5": "пя-ти-ле-ти-е",
  "6": "поо-шес-ти-бе-ри",
  "7": "даа-даа-се-ме-ри",
  "8": "моо-лоо-коо-ки-пит",
  "9": "ноо-наа-ноо-наа-ми",
};

/** A syllable with a doubled vowel is long (dash); everything else is a dot. */
const napevToCode = (napev: string): string =>
  napev
    .split("-")
    .map((syllable) => (/([аеёиоуыэюя])\1/.test(syllable) ? "-" : "."))
    .join("");

function checkNapev(what: string, napev: string, expected: string): void {
  const derived = napevToCode(napev);
  if (expected !== derived) {
    throw new Error(
      `Morse напев for "${what}" does not match its code: «${napev}» reads ${derived}, engine says ${expected}`,
    );
  }
}

for (const [char, napev] of Object.entries(NAPEV)) {
  checkNapev(char, napev, code(char, /[А-ЯЁ]/.test(char) ? "cyrillic" : "latin"));
}

export interface MorseRow {
  char: string;
  code: string;
  /** Latin letter that shares this code, where one exists. */
  latin?: string;
  napev?: string;
}

/** Latin letter carrying the same code, so the collision is visible in the Cyrillic table. */
const latinByCode = new Map<string, string>();
for (const char of LATIN_LETTERS) latinByCode.set(code(char, "latin"), char);

export const cyrillicRows: MorseRow[] = [...CYRILLIC_LETTERS].map((char) => {
  const morse = code(char, "cyrillic");
  return { char, code: morse, latin: latinByCode.get(morse), napev: NAPEV[char] };
});

export const latinRows: MorseRow[] = [...LATIN_LETTERS].map((char) => ({
  char,
  code: code(char, "latin"),
}));

export const digitRows: MorseRow[] = [...DIGITS].map((char) => ({
  char,
  code: code(char, "latin"),
  napev: NAPEV[char],
}));

export interface PunctuationRow {
  char: string;
  code: string;
  ru: string;
  en: string;
}

export const punctuationRows: PunctuationRow[] = (
  [
    [".", "точка", "full stop"],
    [",", "запятая", "comma"],
    ["?", "вопросительный знак", "question mark"],
    ["!", "восклицательный знак", "exclamation mark"],
    [":", "двоеточие", "colon"],
    [";", "точка с запятой", "semicolon"],
    ["'", "апостроф", "apostrophe"],
    ['"', "кавычка", "quotation mark"],
    ["(", "открывающая скобка", "opening bracket"],
    [")", "закрывающая скобка", "closing bracket"],
    ["-", "дефис", "hyphen"],
    ["/", "косая черта", "slash"],
    ["_", "подчёркивание", "underscore"],
    ["=", "знак равенства", "equals sign"],
    ["+", "плюс", "plus"],
    ["&", "амперсанд", "ampersand"],
    ["@", "собака", "at sign"],
    ["$", "знак доллара", "dollar sign"],
  ] as const
).map(([char, ru, en]) => ({ char, code: code(char, "latin"), ru, en }));

/** Russian напевы for the signs, checked against the Russian punctuation table. */
const SIGN_NAPEV: Record<string, string> = {
  ".": "то-чеч-ка-то-чеч-ка",
  ",": "крю-чоок-крю-чоок-крю-чоок",
  "?": "вы-ку-даа-смоо-три-те",
  "!": "оо-наа-вос-кли-цаа-лаа",
  ":": "двоо-ее-тоо-чи-е-ставь",
  ";": "тоо-чка-заа-пя-таа-я",
  "'": "крю-чоок-тыы-веерх-ниий-ставь",
  '"': "ка-выы-чки-ка-выы-чки",
  "(": "скоо-бку-стаавь-скоо-бку-стаавь",
  ")": "скоо-бку-стаавь-скоо-бку-стаавь",
  "-": "чёёр-точ-ку-мне-да-ваай",
  "/": "дрообь-здесь-пред-стаавь-те",
  _: "под-черк-нии-ээ-то-тыы",
  "=": "рааз-де-ли-те-каа",
  "+": "плю-сууй-плю-сууй-ка",
  "@": "со-баа-каа-ре-шаа-ет",
};

export interface RussianSignRow {
  char: string;
  name: string;
  russian: string;
  international: string;
  differs: boolean;
  napev?: string;
}

/** Both punctuation systems side by side; signs where they disagree come first. */
export const russianSignRows: RussianSignRow[] = punctuationRows
  .map(({ char, ru }) => {
    const russian = textToMorse(char, "cyrillic", "russian").output;
    const international = textToMorse(char, "cyrillic", "international").output;
    const napev = SIGN_NAPEV[char];
    if (napev) checkNapev(char, napev, russian);
    return { char, name: ru, russian, international, differs: russian !== international, napev };
  })
  .sort((a, b) => Number(b.differs) - Number(a.differs));

export interface SignalRow {
  code: string;
  name: string;
  meaning: string;
  meaningEn: string;
  napev?: string;
}

const SIGNAL_TEXT: Record<string, { meaning: string; meaningEn: string; napev?: string }> = {
  "...---...": { meaning: "сигнал бедствия", meaningEn: "distress signal" },
  "-.-.-": { meaning: "начало передачи", meaningEn: "starting signal" },
  "...-.": { meaning: "понял", meaningEn: "understood" },
  "...-.-": {
    meaning: "конец связи",
    meaningEn: "end of work",
    napev: "си-ни-е-каак-же-таак",
  },
  "........": {
    meaning: "ошибка, повторяю",
    meaningEn: "error, sending again",
    napev: "хи-ми-чи-те-хи-ми-чи-те",
  },
};

/** Every service signal the decoder knows. Throws if one has no description here. */
export const signalRows: SignalRow[] = Object.entries(SERVICE_SIGNALS).map(([signal, label]) => {
  const text = SIGNAL_TEXT[signal];
  if (!text) throw new Error(`Morse signal ${signal} has no description in morse-tables.ts`);
  if (text.napev) checkNapev(signal, text.napev, signal);
  return { code: signal, name: label.replace(/[<>]/g, ""), ...text };
});

/** Напевы for the trainer's feedback line. */
export const trainerNapev: Record<string, string> = NAPEV;

/** Ukrainian letters whose code differs from, or is missing in, the Russian table. */
export const ukrainianRows: MorseRow[] = [..."ИІЇЄҐ"].map((char) => ({
  char,
  code: textToMorse(char, "ukrainian").output,
}));

/** Cyrillic letters that share their code outright with a Latin letter. */
export const collisions = cyrillicRows.filter((row) => row.latin);

/**
 * Russian Morse borrowed Latin codes by sound, so most pairs transliterate cleanly (Х/H, Ц/C).
 * These four do not — the Latin letter that ended up carrying the code sounds like something else
 * entirely, which is the part that actually trips people up.
 */
const TRANSLITERATION: Record<string, string> = {
  А: "A",
  Б: "B",
  В: "V",
  Г: "G",
  Д: "D",
  Е: "E",
  Ж: "ZH",
  З: "Z",
  И: "I",
  Й: "J",
  К: "K",
  Л: "L",
  М: "M",
  Н: "N",
  О: "O",
  П: "P",
  Р: "R",
  С: "S",
  Т: "T",
  У: "U",
  Ф: "F",
  Х: "H",
  Ц: "C",
  Ч: "CH",
  Ш: "SH",
  Щ: "SHCH",
  Ъ: "",
  Ы: "Y",
  Ь: "",
  Э: "E",
  Ю: "YU",
  Я: "YA",
};

export const collisionTraps = collisions.filter((row) => TRANSLITERATION[row.char] !== row.latin);

export interface SampleRow {
  text: string;
  code: string;
}

const sample = (text: string, alphabet: "latin" | "cyrillic"): SampleRow => ({
  text,
  code: textToMorse(text, alphabet).output,
});

/** Ready-made words people actually ask for, encoded by the engine. */
export const ruSamples: SampleRow[] = [
  "ПРИВЕТ",
  "ДА",
  "НЕТ",
  "ПОМОГИТЕ",
  "СПАСИБО",
  "МАМА",
  "Я ТЕБЯ ЛЮБЛЮ",
  "УДАЧИ",
  "СОС",
  "С ДНЁМ РОЖДЕНИЯ",
  "2026",
].map((text) => sample(text, "cyrillic"));

/** Seconds a word takes at a speed, for the samples table. */
export const sampleSeconds = (morse: string, wpm: number): string =>
  (timelineDuration(morseToTimeline(morse, wpm)) / 1000).toFixed(1).replace(".", ",");

export const enSamples: SampleRow[] = [
  sample("SOS", "latin"),
  sample("HELLO", "latin"),
  sample("I LOVE YOU", "latin"),
  sample("HELP", "latin"),
  sample("YES", "latin"),
  sample("NO", "latin"),
  sample("OK", "latin"),
  sample("2026", "latin"),
];

export interface SpeedRow {
  wpm: number;
  /** Length of one dot in milliseconds — PARIS timing. */
  unitMs: number;
  dashMs: number;
  /** Seconds it takes to send the word PARIS at this speed. */
  parisS: number;
}

/** PARIS is exactly 50 units including the trailing word gap, so wpm × 50 units = one minute. */
export const speedRows: SpeedRow[] = [5, 10, 15, 20, 25, 30, 40].map((wpm) => {
  const unitMs = 1200 / wpm;
  return {
    wpm,
    unitMs: Math.round(unitMs),
    dashMs: Math.round(unitMs * 3),
    parisS: Math.round((unitMs * 50) / 100) / 10,
  };
});
