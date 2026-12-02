import { formatNumber } from "@belun/tool-engines/_num";
import {
  CUSTOM_TEXT_LIMIT,
  NORM_PARTICIPANTS,
  type SpeedLevel,
  type SpeedRule,
} from "@belun/tool-engines/utility/typing-speed-test";
import type { CalcLabels } from "../tools/typing-speed-test/calc";
import type { TypingLabels } from "../tools/typing-speed-test/result";

/** Texts of the typing-speed-test tool, one set per page language. */

export type TypingLang = "en" | "ru";

export const SPEED_LEVEL_NAMES: Record<TypingLang, Record<SpeedLevel, string>> = {
  en: {
    slow: "slow",
    below: "below average",
    average: "average",
    above: "above average",
    fast: "fast",
    top: "very fast",
  },
  ru: {
    slow: "медленно",
    below: "ниже среднего",
    average: "средняя скорость",
    above: "выше среднего",
    fast: "быстро",
    top: "очень быстро",
  },
};

export const DURATION_NAMES: Record<TypingLang, Record<string, string>> = {
  en: {
    15: "15 seconds",
    30: "30 seconds",
    60: "1 minute",
    120: "2 minutes",
    180: "3 minutes",
    300: "5 minutes",
    600: "10 minutes",
  },
  ru: {
    15: "15 секунд",
    30: "30 секунд",
    60: "1 минута",
    120: "2 минуты",
    180: "3 минуты",
    300: "5 минут",
    600: "10 минут",
  },
};

export const RULE_NAMES: Record<TypingLang, Record<SpeedRule, string>> = {
  en: {
    net: "This test, Monkeytype: characters of correct words (net WPM)",
    errorsOff: "Speed Typing Online: minus one word per error left, per minute",
    gross: "The text as you left it, wrong words included (raw WPM)",
    everyKey: "Every character typed, the deleted ones too",
  },
  ru: {
    net: "Этот тест: знаки верных слов",
    errorsOff: "Speed Typing Online: минус слово за каждую ошибку в минуту",
    gross: "Весь текст, как набран (грязная скорость)",
    everyKey: "Клавогонки, брутто: все набранные знаки и исправленные опечатки",
  },
};

const VERDICT: Record<TypingLang, string> = {
  en: "Faster than {p} of the Aalto study’s participants: {level}.",
  ru: "Быстрее, чем {p} участников исследования Аалто: {level}.",
};

const people = (lang: TypingLang) => formatNumber(NORM_PARTICIPANTS, lang, { maxDecimals: 0 });
const limit = (lang: TypingLang) => formatNumber(CUSTOM_TEXT_LIMIT, lang, { maxDecimals: 0 });

export const TOOL_LABELS: Record<TypingLang, TypingLabels> = {
  en: {
    unit: "wpm",
    verdict: VERDICT.en,
    levels: SPEED_LEVEL_NAMES.en,
    newRecord: "New record! The last one: {wpm} WPM, {cpm} CPM.",
    firstRecord: "Your first record for this kind of run.",
    record: "Your record: {wpm} WPM, {cpm} CPM ({what}).",
    cpmUnit: "CPM",
    wpmUnit: "WPM",
    errors: "mistake|mistakes",
    presses: "press|presses",
    secondsShort: "s",
    seconds: "{s} s",
    minutes: "{m} min {s} s",
    driftDown: "Speed fell by {n} towards the end.",
    driftUp: "Speed rose by {n} towards the end.",
    driftFlat: "Same speed at the start and at the end.",
    letter: "{misses} in {total}",
    noLetters: "No letter mistakes.",
    finger: "Most mistakes: {finger}, {misses}.",
    fingers: {
      lp: "left little finger",
      lr: "left ring finger",
      lm: "left middle finger",
      li: "left index finger",
      ri: "right index finger",
      rm: "right middle finger",
      rr: "right ring finger",
      rp: "right little finger",
    },
    rules: RULE_NAMES.en,
    accuracy: "accuracy",
    share: "Typing speed: {wpm} WPM ({cpm} CPM), accuracy {accuracy}. {what}. {url}",
    sources: {
      "words-ru": "Russian words",
      "words-en": "English words",
      "text-ru": "Russian prose",
      "text-en": "English prose",
      custom: "own text",
      weak: "weak-letter words",
    },
    durations: DURATION_NAMES.en,
    card: {
      title: "Typing speed test",
      study: `Compared with ${people("en")} participants of the Aalto study (Dhakal et al., 2018), English text`,
      file: "typing-speed.png",
    },
    historyCount: "Past runs: {n}",
    chart: "Speed by part of the run, words per minute",
    chars: "character|characters",
    customReady: "{chars}. The run ends at the last word or when time is up.",
    customCut: `First {chars} taken: the limit is ${limit("en")}.`,
    customEmpty: "Paste a text and it appears in the typing box.",
  },
  ru: {
    unit: "cpm",
    verdict: VERDICT.ru,
    levels: SPEED_LEVEL_NAMES.ru,
    newRecord: "Новый рекорд! Прошлый: {cpm} зн/мин.",
    firstRecord: "Это ваш первый рекорд для такого заезда.",
    record: "Ваш рекорд: {cpm} зн/мин ({what}).",
    cpmUnit: "зн/мин",
    wpmUnit: "WPM",
    errors: "ошибка|ошибки|ошибок",
    presses: "нажатие|нажатия|нажатий",
    secondsShort: "с",
    seconds: "{s} с",
    minutes: "{m} мин {s} с",
    driftDown: "К концу скорость упала на {n}.",
    driftUp: "К концу скорость выросла на {n}.",
    driftFlat: "Скорость в начале и в конце одинаковая.",
    letter: "{misses} на {total}",
    noLetters: "Ошибок в буквах нет.",
    finger: "Чаще всего ошибается {finger}: {misses}.",
    fingers: {
      lp: "левый мизинец",
      lr: "левый безымянный",
      lm: "левый средний",
      li: "левый указательный",
      ri: "правый указательный",
      rm: "правый средний",
      rr: "правый безымянный",
      rp: "правый мизинец",
    },
    rules: RULE_NAMES.ru,
    accuracy: "точность",
    share:
      "Скорость печати: {cpm} зн/мин ({wpm} WPM), {strokes} ударов в минуту, точность {accuracy}. {what}. {url}",
    sources: {
      "words-ru": "русские слова",
      "words-en": "английские слова",
      "text-ru": "русский текст",
      "text-en": "английский текст",
      custom: "свой текст",
      weak: "слова на слабые буквы",
    },
    durations: DURATION_NAMES.ru,
    card: {
      title: "Тест скорости печати",
      study: `Сравнение: ${people("ru")} участников исследования Аалто (Dhakal et al., 2018), английский текст`,
      file: "skorost-pechati.png",
    },
    historyCount: "Прошлые заезды: {n}",
    chart: "Скорость по отрезкам, знаков в минуту",
    chars: "знак|знака|знаков",
    customReady: "В тексте {chars}. Заезд закончится на последнем слове или по таймеру.",
    customCut: `Взято {chars}: длиннее ${limit("ru")} текст обрезается.`,
    customEmpty: "Вставьте текст, и он появится в поле для набора.",
  },
};

export const CALC_LABELS: Record<TypingLang, CalcLabels> = {
  en: {
    verdict: VERDICT.en,
    levels: SPEED_LEVEL_NAMES.en,
    clean: "{wpm} WPM, {cpm} CPM.",
    withErrors:
      "Gross {wpm} WPM ({cpm} CPM), net {netWpm} WPM ({netCpm} CPM), accuracy {accuracy}%.",
    empty: "Enter the number of characters and the time.",
    invalid: "Check the numbers: there cannot be more errors than characters.",
  },
  ru: {
    verdict: VERDICT.ru,
    levels: SPEED_LEVEL_NAMES.ru,
    clean: "{cpm} зн/мин, это {wpm} WPM.",
    withErrors:
      "Грязная скорость {cpm} зн/мин ({wpm} WPM), чистая {netCpm} зн/мин ({netWpm} WPM), точность {accuracy} %.",
    empty: "Впишите число знаков и время.",
    invalid: "Проверьте числа: ошибок не может быть больше, чем знаков.",
  },
};
