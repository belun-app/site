/** Texts the calculator writes itself, and the texts it reads, in the language of the page. */
import type { SkipKind } from "@belun/tool-engines/text/words-to-minutes-calculator";
import { formatInt, pageLang } from "../../lib/num";

type Skipped = Record<SkipKind, number>;

export interface SpeechStrings {
  sample: string;
  /** Read when there is no script yet, to find out the pace. About 100 words, no figures. */
  passage: string;
  page: string;
  sheetName: string;
  words(n: number): string;
  leftOut(skipped: Skipped): string;
  onPaper(written: number, said: number): string;
  subtitles(clock: string, wpm: number): string;
  figure(said: string, words: number): string;
  more(n: number): string;
  moreSections(n: number): string;
  slot(slides: string, sparePercent: number): string;
  parts(speech: string, pauses: string, slides: string, spare: string): string;
  range(faster: string, slower: string): string;
  limitFormat: string;
  noRoom(over: string, limit: string): string;
  over(over: string, limit: string, cut: number, wpm: number | null): string;
  exact(limit: string): string;
  fits(limit: string, left: string, free: number): string;
  speaker(name: string, clock: string, words: number): string;
  sheetHead(clock: string, words: number, wpm: number): string;
  sheetColumns: [string, string, string, string];
  sheetMarks(every: string): string;
  resultTime(words: number, clock: string, wpm: number, extra: string): string;
  resultWords(clock: string, words: number, wpm: number): string;
  replaceSample: string;
  tooShort: string;
  measured(words: number, clock: string, wpm: number, pauses: string): string;
  usePace(wpm: number): string;
}

const en = (n: number, one: string, many = `${one}s`) => `${formatInt(n)} ${n === 1 ? one : many}`;

const EN: SpeechStrings = {
  sample: `# Opening
ANNA: Good evening, and thank you for coming. [pause 3s] My name is Anna Reyes, and I have ten minutes to tell you what we did with $48.6 million.

# The year in numbers
[slide] In 2026 we opened 14 clinics in 9 towns. They saw 127,450 patients, 12.4% more than in 2025. The waiting time fell from 41 days to 16. [pause]

(You can find the full table on page 7 of the report.) The busiest day was March 3, when the clinic in Ridley treated 318 people.

# What comes next
[slide] Next year we plan 6 more clinics, and we need nurses more than we need money. [beat] So if you know a nurse, send them my way. [applause 4s] Thank you.
`,
  passage:
    "Good evening. For those who do not know me, I am the one who lent Sam a tent in the first year of college and never got it back. I bring it up because that tent is where this story starts. It rained for two days. The poles broke. Anna came by with a roll of tape and a pan of hot soup, and Sam, who had not stopped talking since we got there, had nothing to say at all. I knew right then. He called me that night and said he had met a girl who could fix things. She has been doing it ever since, and so has he.",
  page: "belun.app/text/words-to-minutes-calculator/",
  sheetName: "speech-cue-sheet.txt",
  words: (n) => en(n, "word"),
  leftOut(s) {
    const parts = [
      s.direction ? `${en(s.direction, "word")} of directions` : "",
      s.parentheses ? `${en(s.parentheses, "word")} in parentheses` : "",
      s.speaker ? `${en(s.speaker, "word")} of speaker names` : "",
      s.heading ? `${en(s.heading, "word")} of headings` : "",
      s.timecode ? "subtitle time codes" : "",
    ].filter(Boolean);
    return parts.length ? `Left out: ${parts.join(", ")}.` : "";
  },
  onPaper: (written, said) =>
    `${en(written, "word")} on paper, ${formatInt(said)} when the figures and abbreviations are said.`,
  subtitles: (clock, wpm) =>
    `The subtitles run ${clock}, which is ${formatInt(wpm)} words per minute.`,
  figure: (said, words) => ` → ${said} (${en(words, "word")})`,
  more: (n) => `and ${formatInt(n)} more`,
  moreSections: (n) => `and ${formatInt(n)} more sections (all are in the cue sheet)`,
  slot(slides, spare) {
    const bits = [
      slides ? `${slides} of slide changes` : "",
      spare ? `${spare}% spare time` : "",
    ].filter(Boolean);
    return bits.length ? `after ${bits.join(" and ")}` : "";
  },
  parts(speech, pauses, slides, spare) {
    const bits = [
      pauses ? `${pauses} of pauses` : "",
      slides ? `${slides} of slide changes` : "",
      spare ? `${spare} spare` : "",
    ].filter(Boolean);
    return bits.length ? `${speech} of speech + ${bits.join(" + ")}` : "";
  },
  range: (faster, slower) => `${faster} if you speak 10% faster, ${slower} if 10% slower`,
  limitFormat: "Type the limit as 5, 5:30 or 90 s.",
  noRoom: (over, limit) =>
    `${over} over ${limit}. The pauses and slides alone take the whole slot.`,
  over: (over, limit, cut, wpm) =>
    `${over} over ${limit}. Cut ${en(cut, "word")}${
      wpm === null ? "" : `, or speak at ${formatInt(wpm)} words per minute`
    }.`,
  exact: (limit) => `Fits ${limit} to the second.`,
  fits: (limit, left, free) =>
    `Fits ${limit} with ${left} left, room for ${en(free, "more word")}.`,
  speaker: (name, clock, words) => `${name} ${clock} (${en(words, "word")})`,
  sheetHead: (clock, words, wpm) =>
    `Speech time ${clock} (${words} words at ${wpm} words per minute)`,
  sheetColumns: ["Start", "Length", "Words", "Section"],
  sheetMarks: (every) => `Script with a mark every ${every}:`,
  resultTime: (words, clock, wpm, extra) =>
    `${en(words, "word")} = ${clock} at ${wpm} words per minute${extra}`,
  resultWords: (clock, words, wpm) => `${clock} = ${en(words, "word")} at ${wpm} words per minute`,
  replaceSample: "Replace the text in the box with the sample?",
  tooShort: "That was too short to measure. Read the whole text and press Finish.",
  measured: (words, clock, wpm, pauses) =>
    `${en(words, "word")} in ${clock}: ${formatInt(wpm)} words per minute${
      pauses ? `, not counting ${pauses} of written pauses` : ""
    }.`,
  usePace: (wpm) => `Use ${wpm} wpm`,
};

const ruRules = /* @__PURE__ */ new Intl.PluralRules("ru");
/** One of «слово / слова / слов». */
const form = (n: number, one: string, few: string, many: string) => {
  const key = ruRules.select(n);
  return key === "one" ? one : key === "many" ? many : few;
};
const ruWords = (n: number) => `${formatInt(n)} ${form(n, "слово", "слова", "слов")}`;
/** «при 121 слове», «при 120 словах в минуту». */
const atPace = (wpm: number) =>
  `${formatInt(wpm)} ${form(wpm, "слове", "словах", "словах")} в минуту`;
const perMinute = (wpm: number) => `${ruWords(wpm)} в минуту`;

const RU: SpeechStrings = {
  sample: `# Вступление
АННА: Добрый вечер, спасибо, что пришли. [пауза 3 с] Меня зовут Анна Орлова, и за десять минут я расскажу, на что ушли 48,6 млн рублей.

# Год в цифрах
[слайд] В 2026 году мы открыли 14 кабинетов в 9 посёлках. В них побывали 127 450 человек, на 12,4 % больше, чем в 2025 году. Очередь к врачу сократилась с 41 дня до 16. [пауза]

(Полная таблица — на странице 7 отчёта.) Самым трудным днём было 3 марта: тогда в Кедровом приняли 318 человек.

# Что дальше
[слайд] В следующем году откроем ещё 6 кабинетов, и медсёстры нам нужны больше, чем деньги. Если среди ваших знакомых есть медсестра, пришлите её к нам. [аплодисменты 4 с] Спасибо!
`,
  passage:
    "Добрый вечер! Для тех, кто меня не знает: это я на первом курсе одолжил Сергею палатку и до сих пор её не получил. Вспоминаю об этом не из жадности, а потому что с той палатки всё и началось. Два дня шёл дождь, дуги сломались, есть было нечего. И тут из соседней палатки пришла Аня с мотком изоленты и котелком горячего супа. Сергей, который до этого говорил без умолку, вдруг замолчал. Вечером он позвонил мне и сказал, что встретил девушку, которая умеет чинить всё на свете. С тех пор они чинят друг другу плохое настроение, а заодно кормят ужином половину улицы. За Аню и Сергея!",
  page: "belun.app/ru/text/words-to-minutes-calculator/",
  sheetName: "hronometrazh-rechi.txt",
  words: ruWords,
  leftOut(s) {
    const parts = [
      s.direction ? `ремарки (${ruWords(s.direction)})` : "",
      s.parentheses ? `текст в скобках (${ruWords(s.parentheses)})` : "",
      s.speaker ? `имена говорящих (${ruWords(s.speaker)})` : "",
      s.heading ? `заголовки (${ruWords(s.heading)})` : "",
      s.timecode ? "тайм-коды субтитров" : "",
    ].filter(Boolean);
    return parts.length ? `Не считаются: ${parts.join(", ")}.` : "";
  },
  onPaper: (written, said) =>
    `На бумаге ${ruWords(written)}, вслух ${formatInt(said)}: числа и сокращения читаются словами.`,
  subtitles: (clock, wpm) => `Субтитры идут ${clock}, это ${perMinute(wpm)}.`,
  figure: (said, words) => ` → ${said} (${ruWords(words)})`,
  more: (n) => `и ещё ${formatInt(n)}`,
  moreSections: (n) => `и ещё ${formatInt(n)} (полный список — в хронометраже)`,
  slot(slides, spare) {
    const bits = [slides ? `слайды ${slides}` : "", spare ? `запас ${spare} %` : ""].filter(
      Boolean,
    );
    return bits.length ? `за вычетом: ${bits.join(", ")}` : "";
  },
  parts(speech, pauses, slides, spare) {
    const bits = [
      pauses ? `паузы ${pauses}` : "",
      slides ? `слайды ${slides}` : "",
      spare ? `запас ${spare}` : "",
    ].filter(Boolean);
    return bits.length ? `речь ${speech} + ${bits.join(" + ")}` : "";
  },
  range: (faster, slower) => `${faster}, если говорить на 10 % быстрее, ${slower} — если медленнее`,
  limitFormat: "Введите лимит как 5, 5:30 или 90 с.",
  noRoom: (over, limit) => `Больше ${limit} на ${over}. Одни паузы и слайды занимают всё время.`,
  over: (over, limit, cut, wpm) =>
    `Больше ${limit} на ${over}. Уберите ${ruWords(cut)}${
      wpm === null ? "" : ` или говорите со скоростью ${perMinute(wpm)}`
    }.`,
  exact: (limit) => `Ровно ${limit}, секунда в секунду.`,
  fits: (limit, left, free) =>
    `Укладывается в ${limit}, остаётся ${left}: хватит ещё на ${ruWords(free)}.`,
  speaker: (name, clock, words) => `${name} ${clock} (${ruWords(words)})`,
  sheetHead: (clock, words, wpm) => `Время речи ${clock} (${ruWords(words)}, ${perMinute(wpm)})`,
  sheetColumns: ["Начало", "Длина", "Слов", "Раздел"],
  sheetMarks: (every) => `Текст с метками времени (${every}):`,
  resultTime: (words, clock, wpm, extra) =>
    `${ruWords(words)} = ${clock} при ${atPace(wpm)}${extra}`,
  resultWords: (clock, words, wpm) => `${clock} = ${ruWords(words)} при ${atPace(wpm)}`,
  replaceSample: "Заменить текст в поле примером?",
  tooShort: "Слишком коротко для замера. Прочитайте текст целиком и нажмите «Готово».",
  measured: (words, clock, wpm, pauses) =>
    `${ruWords(words)} за ${clock}: ${perMinute(wpm)}${
      pauses ? `, не считая ${pauses} отмеченных пауз` : ""
    }.`,
  usePace: (wpm) => `Взять темп ${wpm}`,
};

export const speechStrings = (): SpeechStrings => (pageLang() === "ru" ? RU : EN);
