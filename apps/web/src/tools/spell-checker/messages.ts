import type { IssueKind, RuleId } from "@belun/tool-engines/text/spell-checker";

/**
 * Every sentence the spell checker shows that depends on the result. The page's tables are
 * built from the same explanations, so the tool and the page never disagree.
 */
export interface SpellMessages {
  loading: string;
  loadFailed: string;
  /** {lang}, {n}, {words} */
  notLoaded: string;
  langName: { en: string; ru: string };
  /** {words} {checked} */
  none: string;
  /** {found} {n} {issues} {words} {wordsIn} */
  found: string;
  skipped: string;
  unsupported: string;
  noWords: string;
  didYouMean: string;
  possible: string;
  fixLabel: string;
  remove: string;
  oneSpace: string;
  noFix: string;
  addWord: string;
  addWordLabel: string;
  ignore: string;
  ignoreLabel: string;
  removeWordLabel: string;
  fixedAll: string;
  /** After fixedAll when some corrections are guesses: {n} */
  leftToChoose: string;
  /** Why a word is left out of Fix all: several corrections are likely, or none is. */
  chooseOne: string;
  guess: string;
  maybeName: string;
  undone: string;
  more: string;
  fileTooBig: string;
  fileFailed: string;
  /** {chars} {noSpaces} {words} */
  counter: string;
  /** Plural forms, "one|few|many" (ru) or "one|other" (en). */
  issueForms: string;
  foundForms: string;
  wordForms: string;
  checkedForms: string;
  fixForms: string;
  kinds: Record<IssueKind, string>;
  rules: Record<RuleId, string>;
  sample: string;
}

export const MESSAGES: Record<"en" | "ru", SpellMessages> = {
  ru: {
    loading: "Загружаем словарь…",
    loadFailed: "Словарь не загрузился — проверьте соединение и попробуйте ещё раз.",
    notLoaded:
      "Не загрузился {lang} словарь, поэтому не проверено слов: {n}. Нажмите «Проверить орфографию», чтобы попробовать ещё раз.",
    langName: { en: "английский", ru: "русский" },
    none: "Ошибок не найдено: проверено {words} {checked}.",
    found: "{found} {n} {issues} в {words} {wordsIn}.",
    skipped: "Не проверено слов в других алфавитах: {n}.",
    unsupported: "Здесь проверяются только русские и английские слова — других в тексте нет.",
    noWords: "В тексте нет слов для проверки.",
    didYouMean: "Возможно: {list}",
    possible: "Возможная ошибка",
    fixLabel: "Заменить «{word}» на «{fix}»",
    remove: "удалить",
    oneSpace: "один пробел",
    noFix: "исправьте вручную",
    addWord: "В словарь",
    addWordLabel: "Добавить «{word}» в личный словарь",
    ignore: "Пропустить",
    ignoreLabel: "Не отмечать «{word}» в этом тексте",
    removeWordLabel: "Убрать «{word}» из личного словаря",
    fixedAll: "Исправлено: {n} {fixes}. Просмотрите замены.",
    leftToChoose: "Осталось выбрать самому: {n}.",
    chooseOne: "Подходит не одно слово, выберите сами: «Исправить всё» его не тронет",
    guess: "Вариант неточный, проверьте сами: «Исправить всё» его не тронет",
    maybeName: "Если это имя, оставьте как есть: «Исправить всё» его не тронет",
    undone: "Замена отменена.",
    more: "Показаны первые {n}. Остальные появятся, когда вы исправите эти.",
    fileTooBig: "Файл больше 2 МБ — вставьте текст частями.",
    fileFailed: "Файл не прочитался. Подойдёт обычный текст: .txt или .md.",
    counter: "Знаков: {chars} · без пробелов: {noSpaces} · слов: {words}",
    issueForms: "ошибка|ошибки|ошибок",
    foundForms: "Найдена|Найдено|Найдено",
    wordForms: "слове|словах|словах",
    checkedForms: "слово|слова|слов",
    fixForms: "место|места|мест",
    kinds: {
      spelling: "Орфография",
      usage: "Грамматика и слитно/раздельно",
      punctuation: "Запятые",
      typography: "Пробелы и знаки",
    },
    rules: {
      spelling: "Слова нет в словаре",
      homoglyph: "Буквы из двух алфавитов: латинская вместо русской или наоборот",
      "mixed-case": "Лишняя заглавная буква в слове",
      "tsya-infinitive": "Что делать? — с мягким знаком",
      "tsya-person": "Что делает? — без мягкого знака",
      hyphen: "Пишется через дефис",
      together: "Пишется слитно",
      apart: "Пишется раздельно",
      "ne-ni": "Здесь нужно «ни»",
      case: "Устойчивая форма: другой предлог, падеж или окончание",
      word: "Литературная норма другая",
      "comma-conjunction": "Запятая перед союзом «а», «но», «зато»",
      "comma-clause": "Придаточное отделяется запятой; в середине фразы — с двух сторон",
      "comma-intro": "Вводное слово выделяется запятой",
      "double-space": "Лишний пробел",
      "space-before": "Перед этим знаком пробел не ставится",
      "space-after": "После этого знака нужен пробел",
      repeat: "Слово повторено дважды",
      capital: "Предложение начинается с заглавной буквы",
      "double-mark": "Лишний знак препинания или не то число точек",
      bracket: "Скобка или кавычка без пары",
    },
    sample:
      "Здраствуйте! Во первых мне очень нравиться ваш сервис , но я незнаю как быть. В течении недели нужно определится с договором ,потому что согласно приказа он должен быть подписан в срок. Вообщем, мы пришли к решению которое всех устроит.К сожалению ответа от cклада пока нет  и и мы ждём.",
  },
  en: {
    loading: "Loading the dictionary…",
    loadFailed: "The dictionary did not load — check your connection and try again.",
    notLoaded:
      "The {lang} dictionary did not load, so {n} {words} went unchecked. Press Check Spelling to try again.",
    langName: { en: "English", ru: "Russian" },
    none: "No issues found in {words} {checked}.",
    found: "{n} {issues} found in {words} {wordsIn}.",
    skipped: "{n} words in other alphabets were not checked.",
    unsupported: "Only English and Russian words can be checked, and this text has neither.",
    noWords: "There are no words to check.",
    didYouMean: "Did you mean: {list}?",
    possible: "Possible misspelling",
    fixLabel: "Replace {word} with {fix}",
    remove: "delete",
    oneSpace: "one space",
    noFix: "fix by hand",
    addWord: "Add to dictionary",
    addWordLabel: "Add {word} to your dictionary",
    ignore: "Ignore",
    ignoreLabel: "Do not flag {word} in this text",
    removeWordLabel: "Remove {word} from your dictionary",
    fixedAll: "{n} {fixes} changed. Read them over.",
    leftToChoose: "Left for you to choose: {n}.",
    chooseOne: "More than one word fits, so choose it yourself: Fix all leaves it alone",
    guess: "Only a guess: Fix all leaves it alone",
    maybeName: "Leave it if it is a name: Fix all does not touch it",
    undone: "Change undone.",
    more: "The first {n} are shown. The rest appear as you fix these.",
    fileTooBig: "The file is over 2 MB. Paste the text in parts.",
    fileFailed: "The file could not be read. Plain text works: .txt or .md.",
    counter: "Characters: {chars} · without spaces: {noSpaces} · words: {words}",
    issueForms: "issue|issues",
    foundForms: "found|found",
    wordForms: "word|words",
    checkedForms: "word|words",
    fixForms: "place|places",
    kinds: {
      spelling: "Spelling",
      usage: "Grammar (Russian)",
      punctuation: "Commas (Russian)",
      typography: "Spacing and marks",
    },
    rules: {
      spelling: "Not in the dictionary",
      homoglyph: "Letters from two alphabets that look the same",
      "mixed-case": "Stray capital letter in the word",
      "tsya-infinitive": "Russian infinitive: -ться with a soft sign",
      "tsya-person": "Russian third person: -тся without a soft sign",
      hyphen: "Written with a hyphen",
      together: "Written as one word",
      apart: "Written as separate words",
      "ne-ni": "«ни» is needed here",
      case: "Set form: another case, preposition or ending",
      word: "Not the standard Russian word",
      "comma-conjunction": "Comma before this Russian conjunction",
      "comma-clause": "A subordinate clause takes a comma in Russian",
      "comma-intro": "A parenthesis takes a comma in Russian",
      "double-space": "Extra space",
      "space-before": "No space before this mark",
      "space-after": "A space is missing after this mark",
      repeat: "The word is repeated",
      capital: "A sentence starts with a capital letter",
      "double-mark": "A mark too many, or the wrong number of dots",
      bracket: "Bracket or quote without a pair",
    },
    sample:
      "I recieve about fifty emails  a day, and and most of them are definately not urgent . My colleague says its a matter of priorities,but I disagree. the last project (a seperate one took two weeks to finish.",
  },
};
