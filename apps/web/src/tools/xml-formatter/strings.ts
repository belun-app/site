/**
 * UI texts of the XML formatter in both page languages. Shared by the mount (live messages) and
 * the pages (the error table is generated from the same templates at build time).
 */
import { XML_ERROR_TEMPLATES, type XmlErrorCode } from "@belun/tool-engines/dev/xml-formatter";

export type Lang = "en" | "ru";

const ERRORS_RU: Record<XmlErrorCode, string> = {
  empty: "Поле ввода пустое.",
  "no-root":
    "Нет корневого элемента: в XML-документе должен быть один элемент, внутри которого всё остальное.",
  "text-before-root":
    "Текст перед первым тегом: XML-документ начинается с <?xml …?> или с корневого элемента.",
  "looks-like-json": "Похоже на JSON, а не на XML: XML-документ начинается с тега.",
  "text-after-root": "Текст после закрытия корневого элемента </{name}>.",
  "second-root":
    "Второй корневой элемент <{name}>: в XML корень один. Оберните элементы в общий родительский.",
  "bare-lt": "Знак < в тексте: замените его на &lt;.",
  "bad-name":
    "{name} — недопустимое имя: имя начинается с буквы, _ или :, но не с цифры или знака.",
  "unterminated-tag": "Тег <{name} не закрыт знаком >.",
  "bad-char-in-tag": "Лишний символ {char} внутри тега <{name}>.",
  "attr-no-space": "Перед атрибутом {attr} не хватает пробела.",
  "attr-no-value": 'У атрибута {attr} нет значения: напишите {attr}="…".',
  "attr-unquoted": 'Значение атрибута {attr} должно быть в кавычках: {attr}="{value}".',
  "attr-unterminated": "Значение атрибута {attr} не закрыто кавычкой {char}.",
  "attr-lt": "Знак < в значении атрибута {attr}: замените его на &lt;.",
  "attr-duplicate": "Атрибут {attr} указан в <{name}> дважды.",
  "close-junk": "В закрывающем теге </{name}> не может быть атрибутов и другого текста.",
  "unexpected-close": "Для закрывающего тега </{name}> нет открывающего.",
  "mismatched-tag":
    "</{name}> не закрывает <{expected}>, открытый в строке {openLine}. Сначала закройте </{expected}>.",
  unclosed: "Элемент <{name}>, открытый здесь, не закрыт: добавьте </{name}>.",
  "bare-amp": "Одиночный знак &: замените его на &amp; (или на ссылку вида &lt; или &#160;).",
  "undefined-entity":
    "Сущность &{name}; в XML не определена: встроены только &lt; &gt; &amp; &quot; &apos;. Напишите &#{code};.",
  "bad-char-ref": "{char} не обозначает символ, допустимый в XML.",
  "illegal-char": "Символ {char} в XML недопустим.",
  "cdata-end-in-text": "Последовательность ]]> в тексте недопустима: напишите ]]&gt;.",
  "cdata-outside-root": "Блок CDATA вне корневого элемента.",
  "unterminated-cdata": "Блок CDATA не закрыт последовательностью ]]>.",
  "unterminated-comment": "Комментарий не закрыт последовательностью -->.",
  "comment-dashes": "Два дефиса подряд (--) внутри комментария недопустимы.",
  "unterminated-pi": "Инструкция обработки не закрыта последовательностью ?>.",
  "bad-pi-target": "После <? должно идти имя, например <?xml-stylesheet …?>.",
  "decl-not-first":
    "<?xml …?> должна стоять в самом начале файла: удалите то, что перед ней (пустую строку, пробел).",
  "bad-declaration": 'Неверная декларация: напишите <?xml version="1.0" encoding="UTF-8"?>.',
  "doctype-misplaced": "<!DOCTYPE> может стоять только один раз и до корневого элемента.",
  "unterminated-doctype": "<!DOCTYPE не закрыт знаком >.",
  "bad-doctype": "После <!DOCTYPE нужны пробел и имя корневого элемента, например <!DOCTYPE note>.",
  "unknown-markup":
    "Неизвестная конструкция <!…: в XML есть только <!-- -->, <![CDATA[ ]]> и <!DOCTYPE>.",
  "ns-undeclared":
    "Префикс {prefix}: в {name} не объявлен (нет xmlns:{prefix}); парсеры с поддержкой пространств имён такой документ не примут.",
  "output-too-large":
    "Документ корректен, но с отступами он получится слишком большим для показа: вложенность слишком глубокая. Минификация работает.",
};

export const ERROR_TEMPLATES: Record<Lang, Record<XmlErrorCode, string>> = {
  en: XML_ERROR_TEMPLATES,
  ru: ERRORS_RU,
};

export const UI = {
  en: {
    position: (line: number, col: number) => `Line ${line}, column ${col}`,
    ok: (root: string, count: string) => `✓ Well-formed XML · root <${root}> · ${count}`,
    elementForms: "element|elements",
    minified: "minified",
    warning: "⚠",
    large: "Large input: press Format or Minify to process it.",
    opened: (name: string, enc: string) => `Opened ${name} (${enc}).`,
    badBytes:
      'Some bytes are not valid in this encoding and show as �. If the file is in windows-1251, add encoding="windows-1251" to its first line.',
    fileError: "The file could not be read.",
    saved: (enc: string) => `Saved in ${enc}.`,
    savedRefs: (enc: string, n: number) =>
      `Saved in ${enc}; ${n} character(s) it lacks were written as &#…; references.`,
    savedUtf8: (enc: string) =>
      `This page cannot write ${enc}, so the file was saved in UTF-8 and its declaration now says UTF-8.`,
    savedUnencodable: (enc: string) =>
      `${enc} lacks a character used in a tag name, comment or CDATA section, where it cannot be written as &#…;, so the file was saved in UTF-8 and its declaration now says UTF-8.`,
    failed: "The document could not be processed in this browser tab.",
  },
  ru: {
    position: (line: number, col: number) => `Строка ${line}, столбец ${col}`,
    ok: (root: string, count: string) => `✓ XML корректен · корень <${root}> · ${count}`,
    elementForms: "элемент|элемента|элементов",
    minified: "минифицирован",
    warning: "⚠",
    large: "Большой файл: нажмите «Форматировать» или «Минифицировать».",
    opened: (name: string, enc: string) => `Открыт ${name} (${enc}).`,
    badBytes:
      'Часть байтов в этой кодировке не читается и показана как �. Если файл в windows-1251, добавьте в первую строку encoding="windows-1251".',
    fileError: "Не удалось прочитать файл.",
    saved: (enc: string) => `Сохранено в кодировке ${enc}.`,
    savedRefs: (enc: string, n: number) =>
      `Сохранено в ${enc}; символов, которых в ней нет: ${n}, они записаны ссылками &#…;.`,
    savedUtf8: (enc: string) =>
      `Кодировку ${enc} эта страница записать не может: файл сохранён в UTF-8, и в декларации теперь UTF-8.`,
    savedUnencodable: (enc: string) =>
      `В ${enc} нет символа из имени тега, комментария или CDATA, а там его нельзя записать ссылкой &#…;. Файл сохранён в UTF-8, и в декларации теперь UTF-8.`,
    failed: "Не удалось обработать документ в этой вкладке браузера.",
  },
} as const;

export const SAMPLE: Record<Lang, string> = {
  en: '<?xml version="1.0" encoding="UTF-8"?><catalog xmlns:dc="http://purl.org/dc/elements/1.1/"><!-- two books --><book id="bk101" lang="en"><dc:title>XML Developer\'s Guide</dc:title><price currency="USD">44.95</price><note>Ships in <b>2 days</b>.</note></book><book id="bk102"><dc:title>Midnight Rain</dc:title><price currency="USD">5.95</price><tags/></book></catalog>',
  ru: '<?xml version="1.0" encoding="UTF-8"?><КоммерческаяИнформация ВерсияСхемы="2.10"><!-- выгрузка товаров --><Каталог><Товар><Ид>a1</Ид><Наименование>Чайник электрический</Наименование><Цена валюта="RUB">2490.00</Цена><Описание>Объём <b>1,7 л</b>, 2200 Вт.</Описание></Товар><Товар><Ид>a2</Ид><Наименование>Кружка</Наименование><Цена валюта="RUB">350.00</Цена><Метки/></Товар></Каталог></КоммерческаяИнформация>',
};
