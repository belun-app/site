/**
 * Russian wording and engine-computed reference tables of the RU XML sitemap generator page.
 *
 * Labels are quoted from Yandex Webmaster's error dictionary
 * (https://yandex.ru/support/webmaster/ru/error-dictionary/sitemap, read on 2026-11-24).
 * What the checker finds and what the generator repairs is not typed by hand: every row but
 * the 50 MB one (see `after`) has a broken sample that goes through the engine the page runs.
 */

import {
  MAX_URLS_PER_FILE,
  type SitemapCheckCode,
  type SitemapInput,
  escapeXml,
  generateSitemap,
  priorityForDepth,
} from "@belun/tool-engines/seo/xml-sitemap-generator";
import { type ErrorAfter, type ErrorSample, errorOutcome } from "./sitemap-errors";

export type { ErrorAfter };

const build = (o: Partial<SitemapInput>) =>
  generateSitemap({
    urls: "",
    baseUrl: "",
    lastmodMode: "none",
    lastmodValue: "",
    changefreq: "",
    priorityMode: "none",
    priorityValue: "",
    today: "2026-11-24",
    ...o,
  });

/** Wording of the checker's report; `{value}` is the first offending value. */
export const AUDIT_RU: Record<SitemapCheckCode, { label: string; text: string }> = {
  "empty-file": { label: "Ответ не содержит данных", text: "файл пустой" },
  ampersand: {
    label: "Невалидный XML",
    text: "неэкранированный амперсанд: «{value}». Внутри файла нужно писать &amp;",
  },
  "before-declaration": {
    label: "Невалидный XML",
    text: "перед объявлением <?xml есть лишние символы или пустая строка",
  },
  "broken-xml": {
    label: "Невалидный XML",
    text: "незакрытый или лишний тег либо оборванная разметка: «{value}»",
  },
  "undeclared-prefix": {
    label: "Невалидный XML",
    text: "у тега {value} не объявлено пространство имён в корневом теге",
  },
  encoding: { label: "Неверная кодировка", text: "файл не в UTF-8: {value}" },
  root: {
    label: "Ошибка в корневом теге",
    text: "ожидается urlset или sitemapindex, а в файле: {value}",
  },
  namespace: {
    label: "Ошибка в корневом теге",
    text: "в xmlns должно быть http://www.sitemaps.org/schemas/sitemap/0.9, а указано: {value}",
  },
  "unknown-tag": { label: "Неизвестный тег", text: "{value} в этом месте не предусмотрен" },
  "duplicate-tag": { label: "Тег встречается более одного раза", text: "повторяется {value}" },
  "missing-loc": { label: "Тег не найден", text: "в записи {value} нет тега loc" },
  "empty-tag": { label: "Тег не должен быть пустым", text: "пустой {value}" },
  "nested-tag": {
    label: "Тег не должен содержать другие теги",
    text: "внутри {value} лежит ещё один тег",
  },
  "bad-url": {
    label: "Не правильный адрес страницы",
    text: "«{value}» — нужен полный адрес с протоколом и без пробелов",
  },
  location: {
    label: "Некорректный URL (не соответствует местоположению файла Sitemap)",
    text: "{value} лежит вне каталога карты",
  },
  "long-url": { label: "Слишком длинный URL", text: "{value}" },
  "too-many-urls": {
    label: "Число URL превышает заданный предел",
    text: "адресов в файле больше 50 000: {value}",
  },
  "too-big": { label: "Размер файла превышает заданный предел", text: "файл больше 50 МБ" },
  "too-many-sitemaps": {
    label: "Число файлов Sitemap превышает заданный предел",
    text: "в индексе больше 50 000 файлов: {value}",
  },
  "nested-index": {
    label: "Файл Sitemap index не может содержать ссылки на файлы Sitemap index",
    text: "{value} — похоже, это тоже индекс",
  },
  "no-urls": { label: "Нет адресов", text: "в карте нет ни одной записи с адресом" },
  // The last four come from checks that run only on pages written for Google and Bing.
  "missing-attribute": { label: "Не хватает атрибута", text: "{value}" },
  "bad-attribute": { label: "Неверное значение атрибута", text: "{value}" },
  "too-many-images": { label: "Больше 1000 картинок у страницы", text: "{value}" },
  "hreflang-return": { label: "hreflang без обратной ссылки", text: "{value}" },
  "ignored-tag": {
    label: "Непредвиденный тег (игнорируется)",
    text: "{value} — расширение протокола: Яндекс такие теги пропускает, а в новый файл они не попадут",
  },
  "ignored-text": {
    label: "Непредвиденный текст (игнорируется)",
    text: "текст вне тегов: «{value}»",
  },
  "ignored-attribute": {
    label: "Непредвиденный атрибут (игнорируется)",
    text: "{value}",
  },
  "bad-lastmod": {
    label: "Неверное значение тега lastmod",
    text: "«{value}» — не дата в формате W3C",
  },
  "bad-priority": {
    label: "Неверный формат приоритета URL",
    text: "«{value}» — нужно число от 0.0 до 1.0 с точкой",
  },
  "bad-changefreq": {
    label: "Неверное значение changefreq",
    text: "«{value}» — такого значения в протоколе нет, регистр букв тоже важен",
  },
  "duplicate-url": { label: "Повтор адреса", text: "{value}" },
  fragment: { label: "Якорь в адресе", text: "{value}: часть после # роботы отбрасывают" },
  insecure: { label: "Адреса на http://", text: "{value}" },
  "mixed-host": { label: "Разные домены в одной карте", text: "{value}" },
  "future-lastmod": { label: "Дата в будущем", text: "{value}" },
  "same-lastmod": {
    label: "Одна дата на весь сайт",
    text: "у всех страниц {value}. Google перестаёт доверять таким датам",
  },
};

const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
const HOME = "<url><loc>https://example.ru/</loc></url>";
const map = (body: string, attrs = "") => `${DECL}<urlset ${NS}${attrs}>${body}</urlset>`;
const item = (extra: string) => map(`<url><loc>https://example.ru/</loc>${extra}</url>`);
const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i));

interface ErrorSource extends ErrorSample {
  cause: string;
  /** Fragment shown next to the label; empty when it would be too long to show. */
  shown: string;
}

const ERROR_SOURCES: ErrorSource[] = [
  {
    code: "ampersand",
    cause: "Файл не разбирается как XML. Чаще всего виноват голый & в адресе с параметрами.",
    shown: "<loc>https://example.ru/?id=1&p=2</loc>",
    sample: map("<url><loc>https://example.ru/?id=1&p=2</loc></url>"),
  },
  {
    code: "before-declaration",
    cause: "Тот же «Невалидный XML»: пустая строка или вывод скрипта до объявления.",
    shown: "\\n<?xml version=…",
    sample: `\n${map(HOME)}`,
  },
  {
    code: "undeclared-prefix",
    cause: "И ещё одна его причина: тег расширения без xmlns в корневом теге.",
    shown: "<image:image>…",
    sample: item("<image:image></image:image>"),
  },
  {
    code: "root",
    cause: "По адресу карты отдаётся не карта, например страница 404 или форма входа.",
    shown: "<!doctype html>…",
    sample: "<!doctype html><html><body>404</body></html>",
  },
  {
    code: "namespace",
    cause: "Корневой тег есть, но пространство имён пропущено или написано с ошибкой.",
    shown: "<urlset>",
    sample: `${DECL}<urlset>${HOME}</urlset>`,
  },
  {
    code: "encoding",
    cause: "Файл сохранён в windows-1251 или другой кодировке вместо UTF-8.",
    shown: 'encoding="windows-1251"',
    sample: map(HOME).replace("UTF-8", "windows-1251"),
  },
  {
    code: "unknown-tag",
    cause: "Внутри url стоит тег, которого нет в протоколе.",
    shown: "<title>Главная</title>",
    sample: item("<title>Главная</title>"),
  },
  {
    code: "missing-loc",
    cause: "В записи нет обязательного loc.",
    shown: "<url><lastmod>…</lastmod></url>",
    sample: map(`${HOME}<url><lastmod>2026-10-01</lastmod></url>`),
  },
  {
    code: "duplicate-tag",
    cause: "Один и тот же тег записан дважды, обычно после склейки двух списков.",
    shown: "<lastmod>…</lastmod><lastmod>…</lastmod>",
    sample: item("<lastmod>2026-10-01</lastmod><lastmod>2026-10-02</lastmod>"),
  },
  {
    code: "empty-tag",
    cause: "Тег есть, значения нет: пустая ячейка в исходной таблице.",
    shown: "<lastmod></lastmod>",
    sample: item("<lastmod></lastmod>"),
  },
  {
    code: "nested-tag",
    cause: "Внутрь loc попала разметка.",
    shown: "<loc><b>https://…</b></loc>",
    sample: map("<url><loc><b>https://example.ru/</b></loc></url>"),
  },
  {
    code: "bad-url",
    cause: "Относительный путь, пробел внутри адреса или адрес без протокола.",
    shown: "<loc>/price</loc>",
    sample: map(`${HOME}<url><loc>/price</loc></url>`),
  },
  {
    code: "location",
    cause:
      "Карта лежит в /blog/, а адрес — вне этого каталога. Решает место файла, а не его текст.",
    shown: "example.ru/blog/sitemap.xml → /price",
    sample: map("<url><loc>https://example.ru/price</loc></url>"),
    sitemapUrl: "https://example.ru/blog/sitemap.xml",
  },
  {
    code: "long-url",
    cause: "Путь длиннее 1024 символов. Google такие адреса принимает, Яндекс — нет.",
    shown: "",
    sample: map(`<url><loc>https://example.ru/${"a".repeat(1100)}</loc></url>`),
  },
  {
    code: "too-many-urls",
    cause: "Больше 50 000 адресов в одном файле.",
    shown: "",
    sample: map(
      many(MAX_URLS_PER_FILE + 1, (i) => `<url><loc>https://example.ru/${i}</loc></url>`).join(""),
    ),
  },
  {
    code: "too-big",
    cause: "Больше 50 МБ в распакованном виде.",
    shown: "",
    sample: "",
    // The split by size is covered by the engine's own test; a 50 MB sample is not worth a build.
    after: "fixed",
  },
  {
    code: "nested-index",
    cause: "Индекс ссылается на другой индекс, а вложенность не допускается.",
    shown: "<loc>…/sitemap_index.xml</loc>",
    sample: `${DECL}<sitemapindex ${NS}><sitemap><loc>https://example.ru/sitemap_index.xml</loc></sitemap></sitemapindex>`,
  },
  {
    code: "empty-file",
    cause: "Сервер вернул пустой файл: генерация карты на сайте оборвалась.",
    shown: "",
    sample: " ",
  },
  {
    code: "bad-lastmod",
    cause: "Предупреждение: дата не в формате W3C или такого дня нет в календаре.",
    shown: "<lastmod>20.09.2026</lastmod>",
    sample: item("<lastmod>20.09.2026</lastmod>"),
  },
  {
    code: "bad-priority",
    cause: "Предупреждение: приоритет с запятой, больше 1 или словом.",
    shown: "<priority>0,8</priority>",
    sample: item("<priority>0,8</priority>"),
  },
  {
    code: "ignored-tag",
    cause: "Предупреждение: расширения Google для картинок, видео и языков Яндекс пропускает.",
    shown: "<image:loc>…</image:loc>",
    sample: map(
      "<url><loc>https://example.ru/</loc><image:image><image:loc>https://example.ru/1.jpg</image:loc></image:image></url>",
      ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"',
    ),
  },
  {
    code: "ignored-text",
    cause: "Предупреждение: текст между тегами.",
    shown: "<urlset>список<url>…",
    sample: map(`список${HOME}`),
  },
  {
    code: "ignored-attribute",
    cause: "Предупреждение: лишний атрибут у тега.",
    shown: '<url id="7">',
    sample: map('<url id="7"><loc>https://example.ru/</loc></url>'),
  },
];

export interface YandexErrorRow {
  label: string;
  cause: string;
  shown: string;
  found: boolean;
  after: ErrorAfter;
}

export const YANDEX_ERROR_ROWS: YandexErrorRow[] = ERROR_SOURCES.map((source) => ({
  label: AUDIT_RU[source.code].label,
  cause: source.cause,
  shown: source.shown,
  ...errorOutcome(source, "yandex"),
}));

/** Errors of the same dictionary that are about the server's answer, not about the file. */
export const YANDEX_SERVER_ERRORS = [
  "Не проиндексирован",
  "Ошибка HTTP",
  "Невалидный URL",
  "Соединение было прервано",
  "Ошибка DNS",
  "Ошибка при соединении",
  "URL запрещен в файле robots.txt",
  "Неправильный HTTP-ответ",
  "Ошибка при разархивировании",
];

/** How an address from the list is written into the file; the right column is the engine's. */
export const URL_EXAMPLES = (
  [
    ["Кириллический домен и путь", "https://пример.рф/каталог", {}],
    ["Два параметра", "https://example.ru/search?q=обувь&sort=price", {}],
    ["Пробел в адресе", "https://example.ru/прайс лист.pdf", {}],
    ["Порт, заглавные буквы домена и якорь", "https://Example.RU:443/Page#top", {}],
    ["Без протокола", "example.ru/contacts", {}],
    ["Путь и базовый адрес https://example.ru", "/contacts", { baseUrl: "https://example.ru" }],
    [
      "Рекламные метки, галочка «Убрать метки»",
      "https://example.ru/item?utm_source=yandex&id=7&yclid=1",
      { stripTracking: true },
    ],
    ["Галочка «Заменить http на https»", "http://example.ru/page", { forceHttps: true }],
  ] as [string, string, Partial<SitemapInput>][]
).map(([what, from, options]) => ({
  what,
  from,
  to: escapeXml(build({ urls: from, ...options }).entries[0]?.loc ?? ""),
}));

export const DEPTH_ROWS = [
  "https://example.ru/",
  "https://example.ru/catalog/",
  "https://example.ru/catalog/shoes/",
  "https://example.ru/catalog/shoes/boots/",
  "https://example.ru/catalog/shoes/boots/winter/",
  "https://example.ru/catalog/shoes/boots/winter/red/",
].map((url) => {
  const depth = new URL(url).pathname.split("/").filter(Boolean).length;
  return { url, depth, priority: priorityForDepth(depth) };
});

/** Real builds of lists with a date on every row, to show what the limits mean in practice. */
export const SIZE_ROWS = [100, 1000, 10000, MAX_URLS_PER_FILE, MAX_URLS_PER_FILE + 1].map((n) => {
  const urls = many(n, (i) => `https://example.ru/catalog/category-${i % 40}/item-${i}/`);
  const result = build({
    urls: urls.join("\n"),
    lastmodMode: "fixed",
    lastmodValue: "2026-11-10",
  });
  return { n, files: result.files.length, bytes: result.bytes };
});

/** The smallest useful file, as the engine writes it. */
export const MINIMAL_RU = build({
  urls: "https://example.ru/, 2026-11-10\nhttps://example.ru/catalog/, 2026-10-02",
}).content.trimEnd();

/** Language versions inside the sitemap, as the engine writes them. */
export const HREFLANG_INPUT = "ru=/, en=/en/, x-default=/en/";
export const HREFLANG_RU = build({
  urls: "https://example.ru/price/\nhttps://example.ru/en/price/",
  locales: HREFLANG_INPUT,
}).content.trimEnd();

/** A list split by section: which files come out. */
export const SECTION_LIST = [
  "https://example.ru/",
  "https://example.ru/contacts/",
  "https://example.ru/catalog/shoes/",
  "https://example.ru/catalog/hats/",
  "https://example.ru/blog/",
  "https://example.ru/blog/sizes/",
];
const sections = build({
  urls: SECTION_LIST.join("\n"),
  split: "section",
  lastmodMode: "fixed",
  lastmodValue: "2026-11-10",
});
export const SECTION_INDEX = sections.content.trimEnd();
export const SECTION_FILES = sections.files
  .slice(1)
  .map((f) => ({ name: f.name, urls: f.content.match(/<url>/g)?.length ?? 0 }));
