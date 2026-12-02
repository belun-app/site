import {
  type RuleId,
  type TextIssue,
  applyFixes,
  checkText,
  createSpeller,
} from "@belun/tool-engines/text/spell-checker";
import enAff from "../../public/dict/en.aff.txt?raw";
import enDic from "../../public/dict/en.dic.txt?raw";
import enFreq from "../../public/dict/en.freq.txt?raw";
import ruAff from "../../public/dict/ru.aff.txt?raw";
import ruDic from "../../public/dict/ru.dic.txt?raw";
import ruFreq from "../../public/dict/ru.freq.txt?raw";
import { MESSAGES } from "../tools/spell-checker/messages";

/**
 * Tables for the spell checker pages. Every «right» cell is what the tool itself offers for
 * the «wrong» one, worked out at build time; the build fails when the tool stops finding a
 * row or starts correcting it differently from what the row expects.
 */
export const ru = createSpeller("ru", ruAff, ruDic, ruFreq);
export const en = createSpeller("en", enAff, enDic, enFreq);
const spellers = { ru, en };

export const check = (text: string): TextIssue[] => checkText(text, spellers).issues;

export interface Correction {
  wrong: string;
  right: string;
}

/** Checks «wrong → expected» pairs and counts how often the first suggestion is the one. */
function corrections(pairs: readonly string[]): Correction[] {
  return pairs.map((pair) => {
    const [wrong, expected] = pair.split(" → ");
    if (ru.correct(wrong)) throw new Error(`spell table: «${wrong}» is in the dictionary`);
    const right = ru.suggest(wrong, 1)[0];
    if (right !== expected) {
      throw new Error(`spell table: «${wrong}» gives «${right}», expected «${expected}»`);
    }
    return { wrong, right };
  });
}

/** Common Russian misspellings, by the kind of slip. */
export const ruMistakes = [
  {
    kind: "Безударная гласная",
    rows: corrections([
      "симпотичный → симпатичный",
      "раскошный → роскошный",
      "скурпулёзный → скрупулёзный",
      "интилигент → интеллигент",
      "эксперемент → эксперимент",
      "привелегия → привилегия",
      "скочать → скачать",
      "компроментировать → компрометировать",
    ]),
  },
  {
    kind: "Двойные согласные",
    rows: corrections([
      "оффициальный → официальный",
      "акуратный → аккуратный",
      "колличество → количество",
      "комисия → комиссия",
      "проффесионал → профессионал",
      "искуство → искусство",
      "галлерея → галерея",
      "граммотный → грамотный",
      "бюлетень → бюллетень",
      "расчитать → рассчитать",
    ]),
  },
  {
    kind: "Лишняя или пропущенная согласная",
    rows: corrections([
      "агенство → агентство",
      "следущий → следующий",
      "будующий → будущий",
      "учавствовать → участвовать",
      "инциндент → инцидент",
      "подчерк → почерк",
      "дермантин → дерматин",
      "юристконсульт → юрисконсульт",
      "грейфрукт → грейпфрут",
      "здраствуйте → здравствуйте",
    ]),
  },
  {
    kind: "Пишется как слышится",
    rows: corrections([
      "сдесь → здесь",
      "зделать → сделать",
      "конешно → конечно",
      "кординально → кардинально",
      "беспринцыпный → беспринципный",
      "девчёнка → девчонка",
      "сиводня → сегодня",
      "мущина → мужчина",
    ]),
  },
  {
    kind: "Слитно вместо раздельно или дефиса",
    rows: corrections([
      "вообщем → в общем",
      "незнаю → не знаю",
      "врядли → вряд ли",
      "тоесть → то есть",
      "потомучто → потому что",
      "впринципе → в принципе",
      "чтото → что-то",
      "всетаки → всё-таки",
    ]),
  },
] as const;

/** Words younger than the 2008 dictionary; the build fails if one is not known. */
export const modernWords = (
  "нейросеть маркетплейс подкаст стартап дедлайн скриншот вебинар фриланс каршеринг " +
  "криптовалюта мессенджер кешбэк хештег соцсеть коворкинг блокчейн офлайн самозанятый"
)
  .split(" ")
  .map((word) => {
    if (!ru.correct(word)) throw new Error(`spell table: «${word}» is unknown`);
    return word;
  });

export interface RuleExample extends Correction {
  rule: RuleId;
  why: string;
}

/** A sentence per rule; the tool must find exactly that, and nothing once it is fixed. */
function example(rule: RuleId, wrong: string, expected: string): RuleExample {
  const issues = check(wrong);
  if (issues.length !== 1 || issues[0].rule !== rule) {
    const found = issues.map((i) => `${i.rule} «${i.text}»`).join(", ");
    throw new Error(`spell rules: «${wrong}» gives ${found || "nothing"}, expected ${rule}`);
  }
  const right = applyFixes(wrong, issues);
  if (right !== expected || check(right).length > 0) {
    throw new Error(`spell rules: «${wrong}» becomes «${right}», expected «${expected}»`);
  }
  return { rule, wrong, right, why: MESSAGES.ru.rules[rule] };
}

export const usageExamples = [
  example("tsya-infinitive", "Нужно учится каждый день.", "Нужно учиться каждый день."),
  example("tsya-person", "Мне нравиться эта песня.", "Мне нравится эта песня."),
  example("hyphen", "Матч отменили из за дождя.", "Матч отменили из-за дождя."),
  example("hyphen", "Позвоните кому нибудь из родных.", "Позвоните кому-нибудь из родных."),
  example("together", "Не смотря на холод, мы гуляли.", "Несмотря на холод, мы гуляли."),
  example("together", "Ждали пол часа.", "Ждали полчаса."),
  example("apart", "Имейте ввиду этот срок.", "Имейте в виду этот срок."),
  example("apart", "Он сказал тоже самое.", "Он сказал то же самое."),
  example("case", "Ответим в течении трёх дней.", "Ответим в течение трёх дней."),
  example("case", "Согласно приказа директора.", "Согласно приказу директора."),
  example("case", "Подпишем по приезду.", "Подпишем по приезде."),
  example("ne-ni", "Он не разу не опоздал.", "Он ни разу не опоздал."),
  example("word", "Он одел куртку.", "Он надел куртку."),
  example("word", "Так будет более лучше.", "Так будет лучше."),
];

export const commaExamples = [
  example(
    "comma-conjunction",
    "Она звонила но никто не ответил.",
    "Она звонила, но никто не ответил.",
  ),
  example("comma-clause", "Гости ушли потому что устали.", "Гости ушли, потому что устали."),
  example("comma-clause", "Он сказал что приедет.", "Он сказал, что приедет."),
  example("comma-clause", "Вот дом в котором он вырос.", "Вот дом, в котором он вырос."),
  example("comma-intro", "К сожалению поезд опоздал.", "К сожалению, поезд опоздал."),
];

export const typographyExamples = [
  example("double-space", "Два  пробела.", "Два пробела."),
  example("space-before", "Да , конечно.", "Да, конечно."),
  example("space-after", "Сыро,холодно.", "Сыро, холодно."),
  example("repeat", "Мы пошли в в парк.", "Мы пошли в парк."),
  example("capital", "Уже поздно. пора спать.", "Уже поздно. Пора спать."),
  example("double-mark", "Дождь,, ветер.", "Дождь, ветер."),
  example("homoglyph", "Найдите cлово.", "Найдите слово."),
];

/** Sentences with a mistake the tool does not see; the build fails if it starts to. */
export const unseen = (
  [
    ["Наша кампания продаёт мебель.", "компания — фирма, кампания — мероприятие", "компания"],
    ["Красивый машина стоит у дома.", "согласование слов по роду", "красивая"],
    ["Он положил сода в стакан.", "опечатка дала другое настоящее слово", "соду"],
    ["Придя домой начался дождь.", "деепричастный оборот без запятой и с чужим подлежащим", "—"],
    ["Мама папа и сын ушли.", "запятые между однородными членами", "мама, папа"],
  ] as const
).map(([text, why, right]) => {
  if (check(text).length > 0) throw new Error(`spell rules: «${text}» is no longer unseen`);
  return { text, why, right };
});

/** First suggestions for English misspellings. */
export const enRows = [
  "recieve",
  "beleive",
  "foriegn",
  "wierd",
  "definately",
  "seperately",
  "occured",
  "occassion",
  "arguement",
  "concious",
  "neccessary",
  "accomodation",
].map((wrong): Correction => {
  if (en.correct(wrong)) throw new Error(`spell table: "${wrong}" is a word`);
  return { wrong, right: en.suggest(wrong, 1)[0] ?? "—" };
});
