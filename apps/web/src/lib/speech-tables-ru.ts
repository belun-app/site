/**
 * Reference tables of the Russian words-to-minutes page: the engine at Russian paces, and the
 * measurements the paces rest on, each with its source.
 */
import {
  CHARS_PER_PAGE_RU,
  CHARS_PER_WORD_RU,
  READING_ALOUD_WPM_RU,
  SILENT_READING_WPM_RU,
  SPEECH_PACE_WPM_RU,
  WORDS_PER_PAGE_RU,
  clockOf,
  cueTime,
  parseScript,
  readCue,
  speakRussian,
  wordsFromCharacters,
  wordsToMinutes,
} from "@belun/tool-engines/text/words-to-minutes-calculator";
import { limitRows as limits } from "./speech-tables";

export const PACES = SPEECH_PACE_WPM_RU;
export const int = (n: number) => n.toLocaleString("ru-RU");
export const dec1 = (n: number) =>
  n.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const rules = new Intl.PluralRules("ru");
export const wordForm = (n: number) => {
  const key = rules.select(n);
  return key === "one" ? "слово" : key === "few" ? "слова" : "слов";
};
export const words = (n: number) => `${int(n)} ${wordForm(n)}`;

const norms = {
  paces: SPEECH_PACE_WPM_RU,
  readingWpm: SILENT_READING_WPM_RU,
  wordsPerPage: WORDS_PER_PAGE_RU,
};
export const timeOf = (count: number, wpm?: number) =>
  wordsToMinutes({ direction: "wordsToTime", words: count, wpm, ...norms });
export const wordsIn = (seconds: number, wpm?: number) =>
  wordsToMinutes({ direction: "timeToWords", targetSeconds: seconds, wpm, ...norms });

const WORD_LADDER = [
  100, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 5000, 10000,
];
export const timeRows = WORD_LADDER.map((count) => {
  const t = timeOf(count);
  return {
    count,
    chars: Math.round(count * CHARS_PER_WORD_RU),
    slow: t.slow.clock,
    average: t.average.clock,
    fast: t.fast.clock,
    silent: t.silentReading.clock,
  };
});

/** 1800 is a page of typescript, 40 000 an author's sheet. */
export const charRows = [1000, 1800, 3000, 5000, 10000, 20000, 40000].map((chars) => {
  const count = wordsFromCharacters(chars);
  const t = timeOf(count);
  return {
    chars,
    count,
    slow: t.slow.clock,
    average: t.average.clock,
    fast: t.fast.clock,
    note: chars === CHARS_PER_PAGE_RU ? "страница" : chars === 40000 ? "авторский лист" : "",
  };
});

export const minuteRows = [0.5, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60].map((minutes) => {
  const r = wordsIn(minutes * 60);
  return {
    link: clockOf(minutes * 60),
    label: minutes < 1 ? `${minutes * 60} с` : `${minutes.toLocaleString("ru-RU")} мин`,
    slow: r.wordsAtSlow,
    average: r.wordsAtAverage,
    fast: r.wordsAtFast,
    pages: dec1(r.wordsAtAverage / WORDS_PER_PAGE_RU),
  };
});

/** How figures and shorthand are said: the engine's own reading. */
export const figureRows = [
  "2026 год",
  "127 450",
  "12,4 %",
  "48,6 млн ₽",
  "19,99 ₽",
  "$5 млн",
  "10:30",
  "30.09.2026",
  "10–12 %",
  "60 км/ч",
  "XXI век",
  "3/4",
  "8-800-555-35-35",
  "т.д.",
  "№ 5",
].map((raw) => {
  const script = parseScript(raw, { lang: "ru" });
  const said = script.tokens.map((t) => t.said ?? (t.words ? t.raw : "")).filter(Boolean);
  if (!script.tokens.some((t) => t.said)) throw new Error(`speech-tables-ru: ${raw} not expanded`);
  return { raw, said: said.join(" "), written: script.writtenWords, words: script.words };
});
export const figuresSample = parseScript("В 2026 году мы собрали 48,6 млн ₽.", { lang: "ru" });

export const cueRows = [
  "[пауза]",
  "[пауза 3 с]",
  "[10 сек]",
  "[слайд]",
  "[слайд 8 с]",
  "[аплодисменты 4 с]",
  "(пауза)",
  "[подойти к окну]",
  "(см. страницу 4)",
  "АННА:",
  "# Вступление",
].map((raw) => {
  const bracketed = /^[[(]/.test(raw);
  const cue = bracketed ? readCue(raw.slice(1, -1)) : null;
  const script = parseScript(
    raw.startsWith("#") ? `${raw}\nДобрый вечер.` : `${raw} Добрый вечер.`,
    {
      lang: "ru",
    },
  );
  const said = script.words - 2;
  return {
    raw,
    words: said,
    seconds: cue ? cueTime({ ...cue, at: 0, raw }, {}) : 0,
    what: cue
      ? { slide: "смена слайда", reaction: "время залу", pause: "пауза" }[cue.kind]
      : said > 0
        ? "читается, если не снять галочку"
        : raw.startsWith("#")
          ? "заголовок раздела, не читается"
          : bracketed
            ? "ремарка, не читается"
            : "имя говорящего, не читается",
  };
});

export const cutRows = [10, 30, 60, 120, 300].map((seconds) => {
  const r = wordsIn(seconds);
  return {
    over: seconds < 60 ? `${seconds} с` : `${seconds / 60} мин`,
    slow: words(r.wordsAtSlow),
    average: words(r.wordsAtAverage),
    fast: words(r.wordsAtFast),
  };
});

/**
 * Amateur audiobooks: running time from archive.org, words of the same text counted in Russian
 * Wikisource with the rule of this calculator (2026-11-25). Chapter announcements are in.
 */
export const audiobooks = [
  {
    id: "on_the_edge_of_the_world_1902_librivox",
    title: "Лесков, «На краю света»",
    words: 20823,
    seconds: 12558,
  },
  { id: "childhood_2312_librivox", title: "Толстой, «Детство»", words: 30100, seconds: 16585 },
  {
    id: "Poezdka_Polesye_librivox",
    title: "Тургенев, «Поездка в Полесье»",
    words: 5256,
    seconds: 2527,
  },
  { id: "belkintales_1406_librivox", title: "Пушкин, «Выстрел»", words: 3645, seconds: 1700 },
  { id: "white_nights_librivox", title: "Достоевский, «Белые ночи»", words: 16869, seconds: 7091 },
].map((book) => ({
  ...book,
  wpm: Math.round(book.words / (book.seconds / 60)),
  href: `https://archive.org/details/${book.id}`,
}));
const sum = (key: "words" | "seconds") => audiobooks.reduce((n, b) => n + b[key], 0);
export const audiobookWpm = Math.round(sum("words") / (sum("seconds") / 60));
const bookWpm = audiobooks.map((b) => b.wpm);

/** 5.31 syllables a second in words: at 2.1 syllables to a word (fiction) and 2.4 (IReST). */
const ARTICULATION = 5.31 * 60;
const IREST = "https://doi.org/10.1167/iovs.11-8284";

export const paceRows = [
  {
    where: "Рекламный ролик",
    wpm: [90, 120],
    note: "полтора слова в секунду, максимум два: 45 слов в 30 секундах, предел 60",
    source: "Sostav",
    href: "https://www.sostav.ru/blogs/35513/4109",
  },
  {
    where: "Средний темп русской речи",
    wpm: [80, 120],
    note: "",
    source: "Большая российская энциклопедия",
    href: "https://web.archive.org/web/20230123191929/https://old.bigenc.ru/linguistics/text/4186876",
  },
  {
    where: "Аудиокнига",
    wpm: [Math.min(...bookWpm), Math.max(...bookWpm)],
    note: `в среднем ${audiobookWpm}; наш замер, записи ниже`,
    source: "LibriVox",
    href: "https://archive.org/details/librivoxaudio",
  },
  {
    where: "Радиорепортаж без подготовки",
    wpm: [121],
    note: "ленинградская лаборатория экспериментальной фонетики",
    source: "Фонетика спонтанной речи, 1988",
    href: "https://cyberleninka.ru/article/n/temp-rechi-v-svobodnoy-kommunikatsii-sotsiolingvisticheskiy-aspekt",
  },
  {
    where: "Разговор между паузами",
    wpm: [Math.round(ARTICULATION / 2.4), Math.round(ARTICULATION / 2.1)],
    note: "5,31 слога в секунду, паузы вырезаны; с ними темп ниже",
    source: "Степанова, 2011",
    href: "https://www.internationalphoneticassociation.org/icphs-proceedings/ICPhS2011/OnlineProceedings/RegularSession/Stepanova/Stepanova.pdf",
  },
  {
    where: "Чтение вслух на скорость",
    wpm: [READING_ALOUD_WPM_RU],
    note: "абзацы по 130 слов под секундомер, 25 человек",
    source: "IReST, 2012",
    href: IREST,
  },
  {
    where: "Чтение глазами",
    wpm: [SILENT_READING_WPM_RU],
    note: "46 студентов в Петербурге, энциклопедические тексты",
    source: "MECO, 2022",
    href: "https://doi.org/10.3758/s13428-021-01772-6",
  },
].map((row) => ({
  ...row,
  rate: row.wpm.join("–"),
  thousand: [...row.wpm]
    .reverse()
    .map((w) => timeOf(1000, w).headline.clock)
    .join("–"),
}));

const FIPI = {
  source: "ФИПИ, итоговое собеседование",
  href: "https://doc.fipi.ru/itogovoye-sobesedovaniye/metodicheskie_materialy_itogovoe_sobesedovanie_2025.pdf",
};
/** The English page's limits that a Russian speaker meets too, under their Russian names. */
const shared = (format: string, name: string, note: string) => {
  const row = limits.find((r) => r.format === format);
  if (!row) throw new Error(`speech-tables-ru: no limit ${format}`);
  const { from, to, source, href } = row;
  return { format: name, from, to, note, source, href };
};

/** Limits set by a rule, not by custom. */
export const limitRows = [
  {
    format: "Итоговое собеседование, 9 класс: чтение вслух",
    from: 0,
    to: 120,
    note: "дольше — минус балл за темп",
    ...FIPI,
  },
  {
    format: "Итоговое собеседование, 9 класс: монолог",
    from: 0,
    to: 180,
    note: "не более трёх минут, на подготовку минута",
    ...FIPI,
  },
  shared("YouTube Short", "YouTube Shorts", "предельная длина"),
  shared("Ignite talk", "Ignite", "20 слайдов по 15 с"),
  shared("PechaKucha 20×20", "PechaKucha 20×20", "20 слайдов по 20 с"),
  shared(
    "Toastmasters International Speech",
    "Toastmasters, международный конкурс",
    "короче 4:30 или дольше 7:30 — дисквалификация",
  ),
  shared("TEDx talk", "Выступление TEDx", "длиннее — на согласование"),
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

export const leadWords = [250, 500, 750, 1000, 1500, 2000].map((count) => ({
  count,
  clock: timeOf(count).average.clock,
}));
export const leadMinutes = [1, 2, 3, 5, 7, 10].map((minutes) => ({
  minutes,
  words: wordsIn(minutes * 60).wordsAtAverage,
}));

/** «8 мин 20 с» */
export const say = (t: { hours: number; minutes: number; seconds: number }) =>
  [
    t.hours ? `${t.hours} ч` : "",
    t.minutes ? `${t.minutes} мин` : "",
    t.seconds ? `${t.seconds} с` : "",
  ]
    .filter(Boolean)
    .join(" ");

// The page quotes this reading in its text: if the engine changes, the build says so.
if (speakRussian("48,6", ["млн", "₽"]).words.length !== 7) {
  throw new Error("speech-tables-ru: 48,6 млн ₽ is no longer seven words");
}
