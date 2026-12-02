import {
  PRESETS,
  type PresetName,
  UNICODE_CODE_POINTS,
  type WhitespaceFindings,
  findWhitespace,
  placeNbsp,
  removeWhitespace,
} from "@belun/tool-engines/text/whitespace-remover";
import {
  actionOf,
  assertListed,
  ch,
  codeOf,
  codeRange,
  exampleOf,
  range,
  same,
} from "./whitespace-core";

export { codeOf };

/**
 * Reference data of the Russian whitespace page. Every "after", every action and every count
 * is produced by the engine at build time, so a table cannot promise what the tool does not do.
 */

const NBSP = ch(0xa0);

export interface ModeRow {
  preset: PresetName;
  label: string;
  /** When to choose it. */
  task: string;
  before: string;
  after: string;
}

const mode = (preset: PresetName, label: string, task: string, before: string): ModeRow => ({
  preset,
  label,
  task,
  before,
  after: exampleOf(preset, before, PRESETS[preset]),
});

/** The ten modes, in the order of the buttons. */
export const MODES: ModeRow[] = [
  mode(
    "extra",
    "Лишние",
    "Двойные пробелы, края строк, пробел перед запятой",
    "Привет ,   мир !  Как дела ?",
  ),
  mode(
    "all",
    "Все пробелы",
    "Номера карт, телефоны, артикулы столбиком; строки остаются",
    "4276 1234 5678 9012\n8 800 555 35 35",
  ),
  mode(
    "numbers",
    "В числах",
    "Суммы из банка или 1С, которые Excel считает текстом",
    `1 250 000,50 ₽ и 48${NBSP}300 ₽, тел. 8 800 555 35 35`,
  ),
  mode(
    "spaced",
    "Между буквами",
    "Разрядка из PDF, со скана или из старого документа",
    "П Р И К А З   о б   о т п у с к е",
  ),
  mode(
    "pdf",
    "Из PDF",
    "Текст, порванный на строки и переносы слов",
    "Договор всту-\nпает  в силу\nс момента подписания.\n\nСрок действия — год.",
  ),
  mode(
    "line",
    "В одну строку",
    "Адрес или список, который должен войти в одно поле",
    "ул. Мира, 5\n  Тверь\n\n170000",
  ),
  mode(
    "blank",
    "Пустые строки",
    "Пустые промежутки между строками; внутри строк ничего не меняет",
    "Молоко\n\n  Яйца\n\n\nХлеб",
  ),
  mode(
    "sheet",
    "Таблица",
    "Ячейки из Excel и Google Таблиц; столбцы и пустые строки на местах",
    " Анна  Ли \t42 \nИван Чен \t 17",
  ),
  mode(
    "typography",
    "Типограф",
    "Пробелы после запятых и неразрывные пробелы для сайта или вёрстки",
    "А. С. Пушкин жил в Москве,до Твери 180 км.",
  ),
  mode(
    "code",
    "Код",
    "Хвосты строк и невидимые символы; отступы не трогает",
    `if x:  \n    y =${NBSP}1\t`,
  ),
];

/** The rows that answer the query before any scrolling. */
export const LEAD_MODES: ModeRow[] = [
  mode("extra", "Лишние", "", "Привет ,   мир !"),
  mode("all", "Все пробелы", "", "8 800 555 35 35"),
  mode("numbers", "В числах", "", "1 250 000,50 ₽"),
  mode("spaced", "Между буквами", "", "П Р И К А З"),
];

interface CharSource {
  cps: number[];
  name: string;
  source: string;
  note?: string;
}

const CHAR_SOURCES: CharSource[] = [
  {
    cps: [0x00a0],
    name: "Неразрывный пробел",
    source: "Word (Ctrl+Shift+Пробел), &nbsp; на сайтах, числа из 1С и банков",
  },
  {
    cps: [0x202f],
    name: "Узкий неразрывный пробел",
    source: "Разряды в числах, суммы, даты",
  },
  {
    cps: range(0x2000, 0x200a),
    name: "Шпации: круглая, полукруглая, тонкая и ещё восемь",
    source: "Вёрстка, InDesign, LaTeX, PDF",
  },
  { cps: [0x205f], name: "Математический пробел", source: "Редакторы формул, MathML" },
  { cps: [0x3000], name: "Идеографический пробел", source: "Японский и китайский текст" },
  { cps: [0x1680], name: "Огамический пробел", source: "Древнеирландское письмо" },
  {
    cps: [0x180e],
    name: "Монгольский разделитель гласных",
    source: "Старые тексты; с Unicode 6.3 уже не пробел",
  },
  {
    cps: [0x200b],
    name: "Пробел нулевой ширины",
    source: "Выгрузки из CMS, места переноса в HTML",
  },
  {
    cps: [0x200c],
    name: "Несоединитель нулевой ширины",
    source: "Персидский, хинди",
    note: "внутри персидского слова остаётся",
  },
  {
    cps: [0x200d],
    name: "Соединитель нулевой ширины",
    source: "Составные эмодзи",
    note: "между двумя эмодзи остаётся",
  },
  { cps: [0x2060], name: "Соединитель слов", source: "Вёрстка HTML" },
  {
    cps: [0xfeff],
    name: "Метка порядка байтов (BOM)",
    source: "Начало файла UTF-8, склейка файлов",
  },
];

export interface CharRow {
  code: string;
  /** What to type into the Find box of Word. */
  word: string;
  name: string;
  source: string;
  /** Whether a JavaScript \s matches it. */
  regex: boolean;
  action: string;
}

const ACTIONS = { space: "становится обычным пробелом", delete: "удаляется" };

/** Every code point of the Unicode rule, exactly once. */
export const CHARACTERS: CharRow[] = CHAR_SOURCES.map(({ cps, name, source, note }) => {
  const first = cps[0];
  const last = cps[cps.length - 1];
  const action =
    ACTIONS[
      same(
        cps.map((cp) => actionOf(cp, "normalizeUnicode")),
        name,
      )
    ];
  return {
    code: codeRange(cps),
    word: cps.length > 1 ? `^u${first}–^u${last}` : `^u${first}`,
    name,
    source,
    regex: same(
      cps.map((cp) => /\s/.test(ch(cp))),
      name,
    ),
    action: note ? `${action}; ${note}` : action,
  };
});

assertListed(
  CHAR_SOURCES.flatMap((c) => c.cps),
  "normalizeUnicode",
);

export const CHARACTER_COUNT = UNICODE_CODE_POINTS.length;
/** Code points of the table that a JavaScript \s does not match. */
export const MISSED_BY_REGEX = UNICODE_CODE_POINTS.filter((cp) => !/\s/.test(ch(cp))).length;

export interface CopyRow {
  cp: number;
  name: string;
  html: string;
  use: string;
}

/** Characters people look for in order to insert them. */
export const COPY_CHARACTERS: CopyRow[] = [
  {
    cp: 0x00a0,
    name: "Неразрывный пробел",
    html: "&nbsp;",
    use: "Между числом и единицей, после инициалов, перед тире",
  },
  {
    cp: 0x202f,
    name: "Узкий неразрывный пробел",
    html: "&#8239;",
    use: "Разряды в числах, где обычный пробел широковат",
  },
  {
    cp: 0x2003,
    name: "Длинный (большой) пробел, круглая шпация",
    html: "&emsp;",
    use: "Отступ шириной в кегль",
  },
  {
    cp: 0x2002,
    name: "Полукруглая шпация",
    html: "&ensp;",
    use: "Отступ в половину кегля",
  },
  {
    cp: 0x2009,
    name: "Короткий (тонкий) пробел, тонкая шпация",
    html: "&thinsp;",
    use: "Внутри сокращений и вокруг знаков в вёрстке",
  },
  {
    cp: 0x3000,
    name: "Идеографический, полноширинный пробел",
    html: "&#12288;",
    use: "Японский и китайский набор; ширина под иероглиф",
  },
  {
    cp: 0x200b,
    name: "Пробел нулевой ширины",
    html: "&ZeroWidthSpace;",
    use: "Место переноса в длинном слове или адресе",
  },
  {
    cp: 0x2800,
    name: "Пустой символ (брайлевский)",
    html: "&#10240;",
    use: "Пустой ник или поле, которое не принимает пробел",
  },
];

export interface NbspRow {
  rule: string;
  before: string;
  after: string;
  why: string;
}

const nbsp = (rule: string, before: string, why: string): NbspRow => {
  const after = placeNbsp(before);
  if (after === before) throw new Error(`whitespace-tables: no NBSP placed in «${before}»`);
  return { rule, before, after, why };
};

/** What the typography mode glues, one row per rule. */
export const NBSP_ROWS: NbspRow[] = [
  nbsp("Инициалы и фамилия", "А. С. Пушкин", "Инициалы не отрываются от фамилии"),
  nbsp("Число и единица", "10 км, 25 °C, 500 ₽", "Число и единица читаются вместе"),
  nbsp("Разряды", "1 500 000", "Число не рвётся между строками"),
  nbsp("Знаки № и §", "№ 5, § 12", "Знак остаётся при своём номере"),
  nbsp("Сокращения", "стр. 14, в 2026 г., т. е.", "Сокращение не повисает на краю строки"),
  nbsp(
    "Предлоги и союзы из 1–2 букв",
    "в лесу и на поле",
    "Короткое слово не остаётся в конце строки",
  ),
  nbsp("Частицы бы, ли, же", "знал бы", "Частица не начинает строку"),
  nbsp("Тире", "Москва — столица", "Тире не начинает строку"),
];

const SAMPLE = [
  `Счёт  №${NBSP} 2026`,
  `   Клиент: Акме${ch(0x200b)} ООО`,
  "",
  "",
  "",
  `Итого:\t${ch(0x2009)}1${NBSP}240,00${ch(0x202f)}₽ , с НДС`,
].join("\n");

const FOUND_LABELS: Record<keyof WhitespaceFindings, string> = {
  doubleSpaces: "двойные и длинные пробелы",
  edgeLines: "строки с пробелами по краям",
  tabs: "табуляции",
  nonBreaking: "неразрывные пробелы",
  otherSpaces: "другие пробелы Unicode",
  zeroWidth: "символы нулевой ширины",
  aroundPunctuation: "пробелы у знаков препинания",
  extraBlankLines: "лишние пустые строки",
};

/** Labels of the report, shared by the widget and the worked example. */
export const FINDING_LABELS = Object.entries(FOUND_LABELS).map(([key, label]) => ({ key, label }));

const sampleResult = removeWhitespace(SAMPLE, PRESETS.extra);
const sampleFound = findWhitespace(SAMPLE);

/** Lines copied from a PDF invoice, run through the default mode. */
export const EXAMPLE = {
  before: SAMPLE,
  after: sampleResult.text,
  stats: sampleResult,
  found: FINDING_LABELS.map(({ key, label }) => ({
    label,
    count: sampleFound[key as keyof WhitespaceFindings],
  })).filter((f) => f.count > 0),
};
