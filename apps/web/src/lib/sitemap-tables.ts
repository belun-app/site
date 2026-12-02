/**
 * Reference data for the XML sitemap generator pages.
 *
 * Tag names, limits and numbers are language-neutral and must stay byte-exact — they are
 * quoted from the protocol and from the two search engines' own documentation. Prose for the
 * element and limit tables is keyed by language.
 *
 * `URL_LIST_SOURCES` is deliberately Russian-only: the CMS mix (Tilda, 1C-Bitrix, InSales) is
 * specific to the RU market. The EN page needs a different list, not a translation of this one.
 * Error labels and the examples live in `sitemap-ru.ts` (Yandex Webmaster) and
 * `sitemap-en.ts` (Search Console).
 *
 * Sources:
 *  - Sitemap protocol: https://www.sitemaps.org/protocol.html
 *  - Google sitemap formats: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
 *  - Google on changefreq/priority: https://developers.google.com/search/blog/2023/06/sitemaps-lastmod-ping
 *  - Yandex supported elements and limits: https://yandex.ru/support/webmaster/ru/controlling-robot/sitemap
 *  - Yandex sitemap error dictionary: https://yandex.ru/support/webmaster/ru/error-dictionary/sitemap
 *  - Screaming Frog free licence: https://www.screamingfrog.co.uk/seo-spider/pricing/
 *  - Bing on changefreq/priority (July 2025): https://blogs.bing.com/webmaster/July-2025/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search
 */

type Bi = { en: string; ru: string };

/** How an engine treats an element: reads it, ignores it, or does not know it at all. */
export type Support = "required" | "read" | "ignored" | "unsupported";

/** Bing documents its core elements but says nothing either way about the Google extensions. */
export type BingSupport = Support | "undocumented";

export interface SitemapElement {
  tag: string;
  google: Support;
  bing: BingSupport;
  yandex: Support;
  note: Bi;
}

/**
 * Children of `<url>`, plus the three Google extensions. Yandex documents exactly four
 * supported elements — everything below those four is an "unknown tag" to it and dropped.
 */
export const SITEMAP_ELEMENTS: SitemapElement[] = [
  {
    tag: "<loc>",
    google: "required",
    bing: "required",
    yandex: "required",
    note: {
      en: "Absolute URL including the protocol. Inside it, &, <, >, \" and ' must be escaped. Under 2,048 characters — Yandex splits that budget into 1,024 for the host and 1,024 for the path.",
      ru: "Абсолютный адрес вместе с протоколом. Внутри обязательно экранировать &, <, >, \" и '. До 2048 символов, причём Яндекс делит лимит так: не больше 1024 на домен и не больше 1024 на путь.",
    },
  },
  {
    tag: "<lastmod>",
    google: "read",
    bing: "read",
    yandex: "read",
    note: {
      en: "W3C Datetime: 2026-11-10 or 2026-11-10T14:30:00+03:00. Google uses it only while the dates stay believable; Yandex caps the value at 100 bytes.",
      ru: "Формат W3C Datetime: 2026-11-10 или 2026-11-10T14:30:00+03:00. Google пользуется датой, только пока она выглядит правдоподобно; у Яндекса значение не длиннее 100 байт.",
    },
  },
  {
    tag: "<changefreq>",
    google: "ignored",
    bing: "ignored",
    yandex: "read",
    note: {
      en: "Google stopped using it — too many sites declared hourly on pages nobody had touched in years. Bing said in July 2025 that it ignores it too. Only Yandex still lists it as supported.",
      ru: "Google перестал его учитывать: слишком многие объявляли hourly на страницах, которые не трогали годами. В документации Яндекса элемент остаётся в списке поддерживаемых.",
    },
  },
  {
    tag: "<priority>",
    google: "ignored",
    bing: "ignored",
    yandex: "read",
    note: {
      en: "A number from 0.0 to 1.0, ignored by Google and Bing. It was never a ranking lever — at best a hint about crawl order inside your own site, never against anyone else's.",
      ru: "Число от 0.0 до 1.0. Рычагом ранжирования не был никогда — максимум подсказка о порядке обхода внутри вашего же сайта, а не против чужих.",
    },
  },
  {
    tag: '<xhtml:link rel="alternate" hreflang="…">',
    google: "read",
    bing: "undocumented",
    yandex: "unsupported",
    note: {
      en: "The official way to declare language versions inside the sitemap instead of in every page's head. Needs the xhtml namespace on <urlset>.",
      ru: "Официальный способ объявить языковые версии прямо в карте, а не в head каждой страницы. Требует объявления пространства имён xhtml в <urlset>.",
    },
  },
  {
    tag: "<image:image>",
    google: "read",
    bing: "undocumented",
    yandex: "unsupported",
    note: {
      en: "Google Images extension: up to 1,000 image URLs nested inside the <url> they belong to. Only image:loc is left — Google dropped caption, title, geo_location and license from its documentation.",
      ru: "Расширение для Google Картинок: до 1000 адресов изображений внутри того <url>, к которому они относятся. Остался только image:loc — подпись, заголовок, место и лицензию Google из документации убрал.",
    },
  },
  {
    tag: "<video:video>",
    google: "read",
    bing: "undocumented",
    yandex: "unsupported",
    note: {
      en: "Thumbnail, title, description and duration for video results.",
      ru: "Превью, заголовок, описание и длительность — для видеорезультатов.",
    },
  },
  {
    tag: "<news:news>",
    google: "read",
    bing: "undocumented",
    yandex: "unsupported",
    note: {
      en: "Google News only, and only for material published in the last two days.",
      ru: "Только для сайтов, принятых в Google Новости, и только для материалов за последние два дня.",
    },
  },
];

export interface SitemapLimit {
  what: Bi;
  value: Bi;
  note: Bi;
}

/** Hard numbers. Every one of them is a line in Yandex's error dictionary if you break it. */
export const SITEMAP_LIMITS: SitemapLimit[] = [
  {
    what: { en: "URLs per file", ru: "Адресов в одном файле" },
    value: { en: "50,000", ru: "50 000" },
    note: {
      en: 'Beyond that, split the list and tie the files together with an index. Search Console reports it as "Too many URLs".',
      ru: "Дальше список нужно разбить на файлы и связать индексом. Яндекс сообщает об этом как «Число URL превышает заданный предел».",
    },
  },
  {
    what: { en: "File size, uncompressed", ru: "Размер файла без сжатия" },
    value: { en: "50 MB (52,428,800 bytes)", ru: "50 МБ (52 428 800 байт)" },
    note: {
      en: "The limit applies to the unpacked file, so gzipping a 60 MB sitemap does not fix it.",
      ru: "Предел считается по распакованному файлу, поэтому упаковать 60 МБ в gzip и отчитаться — не решение.",
    },
  },
  {
    what: { en: "Length of one URL", ru: "Длина одного адреса" },
    value: { en: "2,048 characters", ru: "2048 символов" },
    note: {
      en: "Yandex splits the budget: up to 1,024 for the host and up to 1,024 for the path, and rejects anything longer.",
      ru: "Яндекс делит лимит на две части: до 1024 символов на домен и до 1024 на путь. Более длинные адреса попадают в отчёт как «Слишком длинный URL».",
    },
  },
  {
    what: { en: "Sitemaps per index file", ru: "Карт в индексном файле" },
    value: { en: "50,000", ru: "50 000" },
    note: {
      en: 'An index may not point at another index — Search Console rejects it as "Nested sitemap indexes", not as a warning.',
      ru: "Индекс не может ссылаться на другой индекс — это отдельная ошибка в Вебмастере, а не предупреждение.",
    },
  },
  {
    what: { en: "Encoding", ru: "Кодировка" },
    value: { en: "UTF-8", ru: "UTF-8" },
    note: {
      en: "Yandex recognises Cyrillic URLs both percent-encoded and as-is; Google expects them encoded, so encoding them is the safe default.",
      ru: "Кириллические адреса Яндекс распознаёт и в закодированном, и в исходном виде; Google ждёт закодированные, поэтому percent-encoding безопаснее.",
    },
  },
  {
    what: { en: "Where the file lives", ru: "Расположение файла" },
    value: { en: "Site root", ru: "Корень сайта" },
    note: {
      en: "Unless you submit it in Search Console, Google applies a sitemap only to its own folder and below: /blog/sitemap.xml says nothing about /pricing. In the root the question never comes up.",
      ru: "Карта может перечислять только адреса своего уровня и ниже: файл в /blog/sitemap.xml не имеет права указывать на /pricing.",
    },
  },
  {
    what: { en: "Formats Google accepts", ru: "Форматы, которые примет Google" },
    value: {
      en: "XML, RSS 2.0 / Atom 1.0, plain text",
      ru: "XML, RSS 2.0 / Atom 1.0, простой текст",
    },
    note: {
      en: "A plain .txt list — one URL per line, UTF-8, up to 50,000 lines — is a valid sitemap for Google.",
      ru: "Обычный .txt со списком адресов по одному в строке в UTF-8 и до 50 000 строк — для Google полноценная карта сайта.",
    },
  },
  {
    what: { en: "Formats Yandex accepts", ru: "Форматы, которые примет Яндекс" },
    value: { en: "XML, plain text", ru: "XML, простой текст" },
    note: {
      en: "Yandex recommends XML and also reads a TXT list of addresses; RSS and Atom feeds are not accepted as sitemaps.",
      ru: "Яндекс рекомендует XML и принимает TXT, но только со списком адресов. RSS- и Atom-фиды через Sitemap не передаются.",
    },
  },
  {
    what: { en: "HTTP status of the file", ru: "Код ответа при обращении к файлу" },
    value: { en: "200", ru: "200" },
    note: {
      en: "A redirect, a 404 page served instead of the file, or a Disallow on its path and the sitemap is never read.",
      ru: "Редирект, отданная вместо файла 404-я страница или Disallow на его путь — и карта не будет прочитана вообще.",
    },
  },
  {
    what: { en: "Compression", ru: "Сжатие" },
    value: { en: "gzip (.xml.gz)", ru: "gzip (.xml.gz)" },
    note: {
      en: "Both engines unpack it. Useful on large files, pointless on small ones.",
      ru: "Оба поисковика распаковывают. На больших файлах полезно, на маленьких смысла нет.",
    },
  },
];

export interface UrlListSource {
  /** Platform or situation, Russian only — see the file header. */
  platform: string;
  where: string;
  note: string;
}

/**
 * The gap every sitemap generator leaves open: this tool builds the file from a list of URLs
 * and does not crawl, so the first real question is where that list comes from.
 */
export const URL_LIST_SOURCES: UrlListSource[] = [
  {
    platform: "WordPress",
    where: "/wp-sitemap.xml",
    note: "Встроено с версии 5.5, плагин не нужен; с 6.5 добавлен lastmod. Yoast и Rank Math отключают встроенную карту и отдают свою по адресу /sitemap_index.xml.",
  },
  {
    platform: "Tilda",
    where: "/sitemap.xml",
    note: "Собирается платформой автоматически. Править содержимое нельзя — можно только убрать страницу из публикации.",
  },
  {
    platform: "1С-Битрикс",
    where: "Маркетинг → Поисковая оптимизация → Настройка sitemap.xml",
    note: "Файл генерируется агентом по расписанию. Если агенты на хостинге не выполняются, карта устаревает молча — проверяйте дату файла.",
  },
  {
    platform: "OpenCart",
    where: "Модули → Google Sitemap (feed)",
    note: "Включите модуль и скопируйте выданный адрес фида. Отдаётся как XML, по структуре — обычная карта.",
  },
  {
    platform: "Joomla",
    where: "расширение OSMap или JSitemap",
    note: "В ядре карты сайта нет, нужен компонент.",
  },
  {
    platform: "Shopify, Wix, InSales, uKit",
    where: "/sitemap.xml",
    note: "Отдаётся платформой и не настраивается. Если туда попадают ненужные адреса, убирать их приходится на уровне самих страниц.",
  },
  {
    platform: "Любой сайт до 500 страниц",
    where: "Screaming Frog SEO Spider → Sitemaps → XML Sitemap",
    note: "Бесплатная лицензия ограничена 500 адресами за обход, но экспорт карты в неё входит. Для статики и самописных сайтов — самый быстрый путь.",
  },
  {
    platform: "Уже проиндексированные страницы",
    where:
      "Яндекс Вебмастер → Индексирование → Страницы в поиске → выгрузка; Search Console → Индексирование страниц → экспорт",
    note: "Подходит, когда доступа к исходникам нет: берёте то, что поисковик уже знает о сайте, и вычищаете мусор.",
  },
  {
    platform: "Свой бэкенд или таблица",
    where: "SQL-выборка или колонка в Excel / Google Таблицах",
    note: "Самый надёжный источник: канонические адреса определяете вы, а не краулер. Колонку можно вставить в инструмент как есть.",
  },
  {
    platform: "Поиск по site:",
    where: "site:example.com в Google или Яндексе",
    note: "Полноты не даёт и выгрузки тоже. Годится только чтобы заметить лишние адреса, которые в карту попадать не должны.",
  },
];

/**
 * The English-market counterpart of `URL_LIST_SOURCES`: a different platform mix, not a
 * translation. Every "where" value was checked against a live site on 2026-11-14 (Blogger:
 * blogger.googleblog.com; Shopify: a live store; Ghost: ghost.org; Astro: docs.astro.build;
 * Hugo: gohugo.io) or against the platform's own docs.
 */
export const URL_LIST_SOURCES_EN: UrlListSource[] = [
  {
    platform: "WordPress",
    where: "/wp-sitemap.xml",
    note: "Built into core since 5.5, no plugin needed; 6.5 added lastmod. Yoast and Rank Math switch the core one off and serve their own at /sitemap_index.xml.",
  },
  {
    platform: "Blogger (Blogspot)",
    where: "/sitemap.xml and /sitemap-pages.xml",
    note: "The first lists posts; on a big blog it is an index over ?page=1, ?page=2 and so on, 800 posts in each. The second lists static pages such as About. There is nowhere to upload a generated file, so submit these two. The old atom.xml?max-results=500 lines in robots.txt are not needed.",
  },
  {
    platform: "Shopify",
    where: "/sitemap.xml",
    note: "A sitemap index over products, collections, pages and blogs, kept up to date by Shopify and not editable. Hide a page from it by unpublishing it.",
  },
  {
    platform: "Wix, Squarespace",
    where: "/sitemap.xml",
    note: "Generated and updated by the platform. You control what is in it only by hiding pages from search in the page settings.",
  },
  {
    platform: "Webflow",
    where: "Site settings → SEO → Auto-generate sitemap",
    note: "On by default, served at /sitemap.xml. Switching it off lets you paste a hand-built sitemap into the same settings panel.",
  },
  {
    platform: "Ghost",
    where: "/sitemap.xml",
    note: "An index over sitemap-posts.xml, sitemap-pages.xml, sitemap-tags.xml and sitemap-authors.xml.",
  },
  {
    platform: "Next.js (App Router)",
    where: "app/sitemap.ts",
    note: "Export a function that returns the URL list and Next.js serves it as /sitemap.xml. For a static export, open the out folder here instead.",
  },
  {
    platform: "Astro, Hugo, Jekyll",
    where: "@astrojs/sitemap · built in · jekyll-sitemap",
    note: "Astro's integration writes /sitemap-index.xml at build time once `site` is set; Hugo writes /sitemap.xml with no config; the Jekyll plugin is one of the few GitHub Pages allows.",
  },
  {
    platform: "Any site up to 500 pages",
    where: "Screaming Frog SEO Spider → Sitemaps → XML Sitemap",
    note: "The free licence stops at 500 URLs per crawl but includes sitemap export. Or export the crawl as CSV and open it here: redirects, errors, noindex and non-canonical rows are dropped.",
  },
  {
    platform: "Pages Google already knows",
    where: "Search Console → Indexing → Pages → View data about indexed pages → Export",
    note: "Useful with no access to the source code. The export stops at 1,000 example URLs, so on a bigger site it is a sample, not the full list.",
  },
  {
    platform: "Your own database or spreadsheet",
    where: "SQL query, or a column in Excel / Google Sheets",
    note: "The most reliable source, because you decide what is canonical, not a crawler. Copy a URL column and a date column together: the date is read as lastmod.",
  },
];
