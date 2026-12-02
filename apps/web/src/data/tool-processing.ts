/**
 * Where a tool's data is processed — one sentence per tool page, built from the
 * metadata below instead of a site-wide privacy block.
 *
 * Local tools: "<subject> locally in your browser and never sent to a server."
 * The subject names what the tool works on and carries its own verb, so the
 * sentence is specific to the tool ("Your PDF files are rewritten…",
 * "Keystrokes are read…"). A category default covers tools that fit it.
 *
 * Tools that use the network at all (a server of belun.app, a third-party service,
 * a CDN download, the browser vendor's speech service) get a full sentence that
 * names the request: which host is called and what is sent. Their pages also link
 * to /privacy/server/, which lists all of them; apps/web/scripts/check-processing.mjs fails
 * when a tool's code uses the network and its entry here is a local one.
 */

interface Local {
  en: string;
  ru: string;
  /** Russian subject is plural ("Изображения обрабатываются") */
  ruPl?: boolean;
}

interface Network {
  net: { en: string; ru: string };
}

type Entry = Local | Network;

const categoryDefaults: Record<string, Local> = {
  text: { en: "Your text is processed", ru: "Текст обрабатывается" },
  dev: { en: "Your input is processed", ru: "Введённые данные обрабатываются", ruPl: true },
  math: { en: "The numbers you enter are calculated", ru: "Введённые числа считаются", ruPl: true },
  image: { en: "Your images are processed", ru: "Изображения обрабатываются", ruPl: true },
  utility: { en: "Everything is processed", ru: "Всё обрабатывается" },
  convert: { en: "Your input is converted", ru: "Введённые данные конвертируются", ruPl: true },
  file: { en: "Your files are processed", ru: "Файлы обрабатываются", ruPl: true },
  pdf: { en: "Your PDF files are processed", ru: "PDF-файлы обрабатываются", ruPl: true },
  seo: { en: "Your input is processed", ru: "Введённые данные обрабатываются", ruPl: true },
  system: { en: "Device signals are read", ru: "Сигналы устройства читаются", ruPl: true },
  media: { en: "Audio is processed", ru: "Звук обрабатывается" },
};

const tools: Record<string, Entry> = {
  // text
  "ai-text-cleaner": { en: "Your text is cleaned", ru: "Текст очищается" },
  "whitespace-remover": { en: "Your text is cleaned", ru: "Текст очищается" },
  "word-counter": {
    net: {
      en: "Your text is counted in your browser and never sent; merging word forms downloads a dictionary file from belun.app once, and none of your text goes with it.",
      ru: "Текст считается в браузере и никуда не отправляется; для объединения форм слова один раз скачивается файл словаря с belun.app, ваш текст при этом не передаётся.",
    },
  },
  "words-to-minutes-calculator": {
    net: {
      en: "Your script is timed in your browser and never sent; the voice test reads a fixed sample passage, and a voice marked online sends that passage to the browser vendor.",
      ru: "Текст выступления хронометрируется в браузере и никуда не отправляется; проверка голоса читает готовый образец, и голос с пометкой online передаёт этот образец производителю браузера.",
    },
  },
  "character-counter": { en: "Your text is counted", ru: "Текст подсчитывается" },
  "grammar-checker": {
    net: {
      en: "The text you check is sent over HTTPS, through Cloudflare, to belun.app's own API server, where the Harper engine checks it in memory; the text is not stored, not logged and not passed to anyone else.",
      ru: "Проверяемый текст уходит по HTTPS через Cloudflare на собственный API-сервер belun.app, где движок Harper проверяет его в памяти; текст не сохраняется, не записывается в логи и никому не передаётся.",
    },
  },
  "text-case-converter": { en: "Your text is converted", ru: "Текст конвертируется" },
  "plagiarism-checker": {
    en: "Both texts are compared",
    ru: "Оба текста сравниваются",
    ruPl: true,
  },
  "spell-checker": {
    net: {
      en: "Your text is checked in your browser and never sent; the dictionary of each language is downloaded from belun.app once, and none of your text goes with it.",
      ru: "Текст проверяется в браузере и никуда не отправляется; словарь каждого языка один раз скачивается с belun.app, ваш текст при этом не передаётся.",
    },
  },
  "lorem-ipsum-generator": {
    en: "Placeholder text is generated",
    ru: "Текст-заполнитель создаётся",
  },
  "text-diff": { en: "Both texts are compared", ru: "Оба текста сравниваются", ruPl: true },
  "markdown-to-html": { en: "Your Markdown is rendered", ru: "Markdown преобразуется" },
  "readability-checker": { en: "Your text is scored", ru: "Текст оценивается" },
  "text-reverser": { en: "Your text is reversed", ru: "Текст переворачивается" },
  "word-frequency-counter": {
    en: "Your text is tallied",
    ru: "Частоты слов считаются",
    ruPl: true,
  },
  "text-line-sorter": { en: "Your lines are sorted", ru: "Строки сортируются", ruPl: true },
  "remove-line-breaks": { en: "Your text is reflowed", ru: "Текст переформатируется" },
  "find-and-replace-text": { en: "Replacements are applied", ru: "Замены выполняются", ruPl: true },
  "text-repeater": { en: "Repeated text is built", ru: "Повторы собираются", ruPl: true },
  "text-to-ascii-art-generator": {
    en: "ASCII banners are drawn",
    ru: "ASCII-баннеры рисуются",
    ruPl: true,
  },
  "fancy-text-generator": {
    en: "Styled letters are generated",
    ru: "Стилизованные буквы создаются",
    ruPl: true,
  },

  // dev
  "webhook-tester": {
    net: {
      en: "Requests sent to your capture URL are held in memory on the belun.app API server, the last 30 per bin, until two hours after the last activity and 24 hours at most; anyone with the URL can read them, so use test data only.",
      ru: "Последние 30 запросов на ваш адрес приёмника хранятся в памяти API-сервера belun.app до двух часов после последней активности и не дольше суток; прочитать их может любой, у кого есть адрес, поэтому отправляйте только тестовые данные.",
    },
  },
  "json-formatter": { en: "Your JSON is parsed", ru: "JSON разбирается" },
  "url-encoder": { en: "Your string is encoded", ru: "Строка кодируется" },
  base64: { en: "Your text is encoded", ru: "Текст кодируется" },
  "dns-lookup": {
    net: {
      en: "The domain you enter is sent to the belun.app API server, which asks its DNS resolver and returns the records; the domain is not stored or logged.",
      ru: "Введённый домен отправляется на API-сервер belun.app, который спрашивает свой DNS-резолвер и возвращает записи; домен не сохраняется и не записывается в логи.",
    },
  },
  "color-converter": {
    en: "Colour values are converted",
    ru: "Значения цвета пересчитываются",
    ruPl: true,
  },
  "hash-generator": { en: "Hashes are computed", ru: "Хеши вычисляются", ruPl: true },
  "uuid-generator": { en: "UUIDs are generated", ru: "UUID создаются", ruPl: true },
  "timestamp-converter": {
    en: "Timestamps are converted",
    ru: "Метки времени пересчитываются",
    ruPl: true,
  },
  "css-minifier": { en: "Your CSS is minified", ru: "CSS сжимается" },
  "regex-tester": {
    en: "Patterns and sample text are matched",
    ru: "Выражение и пример текста сопоставляются",
    ruPl: true,
  },
  "number-base-converter": { en: "Numbers are converted", ru: "Числа переводятся", ruPl: true },
  "text-to-binary": { en: "Your text is encoded", ru: "Текст кодируется" },
  "chmod-calculator": {
    en: "Permissions are calculated",
    ru: "Права доступа вычисляются",
    ruPl: true,
  },
  "text-to-hex-converter": { en: "Your text is encoded", ru: "Текст кодируется" },
  "jwt-decoder": { en: "Your token is decoded", ru: "Токен декодируется" },
  "cron-expression-generator": {
    en: "Schedules are parsed",
    ru: "Расписания разбираются",
    ruPl: true,
  },
  "css-gradient-generator": { en: "Gradient code is generated", ru: "Код градиента создаётся" },
  "html-entity-encoder": { en: "Your HTML is encoded", ru: "HTML кодируется" },
  "image-to-base64": { en: "Your image is encoded", ru: "Изображение кодируется" },
  "xml-formatter": { en: "Your XML is parsed", ru: "XML разбирается" },
  "html-formatter": { en: "Your HTML is formatted", ru: "HTML форматируется" },
  "sql-formatter": { en: "Your SQL is formatted", ru: "SQL форматируется" },
  "favicon-generator": {
    en: "Icons are drawn and packed",
    ru: "Иконки рисуются и упаковываются",
    ruPl: true,
  },
  "css-box-shadow-generator": { en: "Shadow code is generated", ru: "Код тени создаётся" },
  "color-contrast-checker": {
    en: "Contrast ratios are calculated",
    ru: "Коэффициенты контраста считаются",
    ruPl: true,
  },
  "css-border-radius-generator": { en: "Radius code is generated", ru: "Код скругления создаётся" },
  "ip-subnet-calculator": { en: "Subnets are calculated", ru: "Подсети вычисляются", ruPl: true },
  "px-to-rem-converter": { en: "Units are converted", ru: "Единицы пересчитываются", ruPl: true },
  "color-palette-generator": { en: "Palettes are generated", ru: "Палитры создаются", ruPl: true },
  "text-encryption": {
    en: "Text and password are processed by Web Crypto",
    ru: "Текст и пароль обрабатываются через Web Crypto",
    ruPl: true,
  },
  "css-flexbox-generator": {
    en: "Your last layout is remembered",
    ru: "Последняя раскладка запоминается",
  },
  "css-grid-generator": { en: "Grid code is generated", ru: "Код сетки создаётся" },
  "cubic-bezier-easing-generator": {
    en: "Curves are calculated",
    ru: "Кривые рассчитываются",
    ruPl: true,
  },
  "markdown-table-generator": { en: "Tables are built", ru: "Таблицы собираются", ruPl: true },
  "credit-card-validator": { en: "Card numbers are checked", ru: "Номер карты проверяется" },

  // math
  "salary-to-hourly-calculator": {
    en: "Pay figures are calculated",
    ru: "Суммы оплаты считаются",
    ruPl: true,
  },
  "loan-calculator": {
    en: "Loan figures are calculated",
    ru: "Параметры кредита считаются",
    ruPl: true,
  },
  "mortgage-calculator": {
    en: "Mortgage figures are calculated",
    ru: "Параметры ипотеки считаются",
    ruPl: true,
  },
  "burn-rate-calculator": {
    en: "Cash figures are calculated",
    ru: "Денежные показатели считаются",
    ruPl: true,
  },
  "age-calculator": { en: "Dates are calculated", ru: "Даты считаются", ruPl: true },
  "days-between-dates-calculator": { en: "Dates are calculated", ru: "Даты считаются", ruPl: true },
  "pregnancy-due-date-calculator": { en: "Dates are calculated", ru: "Даты считаются", ruPl: true },
  "ovulation-calculator": {
    en: "Cycle dates are calculated",
    ru: "Даты цикла считаются",
    ruPl: true,
  },
  "gpa-calculator": { en: "Grades are calculated", ru: "Оценки считаются", ruPl: true },
  "grade-calculator": { en: "Scores are calculated", ru: "Баллы считаются", ruPl: true },
  "time-card-calculator": {
    en: "Timesheet hours are calculated",
    ru: "Часы табеля считаются",
    ruPl: true,
  },
  "time-duration-calculator": { en: "Times are calculated", ru: "Интервалы считаются", ruPl: true },
  "bmi-calculator": {
    en: "Body measurements are calculated",
    ru: "Параметры тела считаются",
    ruPl: true,
  },
  "body-fat-calculator": {
    en: "Body measurements are calculated",
    ru: "Параметры тела считаются",
    ruPl: true,
  },
  "calorie-calculator": {
    en: "Body measurements are calculated",
    ru: "Параметры тела считаются",
    ruPl: true,
  },

  // image
  "image-to-text-ocr": {
    net: {
      en: "Images are recognised in this tab and never uploaded; the only downloads are the OCR engine and language data from the jsDelivr CDN on first use.",
      ru: "Изображения распознаются в этой вкладке и никуда не загружаются; из сети при первом запуске скачиваются только движок распознавания и языковые данные с CDN jsDelivr.",
    },
  },
  "image-color-picker": { en: "Pixels are read", ru: "Пиксели считываются", ruPl: true },
  "online-signature": { en: "Your signature is drawn", ru: "Подпись рисуется" },
  "exif-metadata-remover": {
    en: "Photo metadata is stripped",
    ru: "Метаданные фото удаляются",
    ruPl: true,
  },

  // utility
  "random-password-generator": {
    en: "Passwords are generated",
    ru: "Пароли создаются",
    ruPl: true,
  },
  "password-strength-checker": { en: "Your password is scored", ru: "Пароль оценивается" },
  "qr-code-generator": { en: "QR codes are drawn", ru: "QR-коды рисуются", ruPl: true },
  "random-number-generator": { en: "Numbers are drawn", ru: "Числа выбираются", ruPl: true },
  "stopwatch-timer": {
    en: "Times and laps are tracked",
    ru: "Время и круги отсчитываются",
    ruPl: true,
  },
  "ip-address-lookup": {
    net: {
      en: "The IP address is sent to the public geolocation API ipwho.is (ipapi.co as a fallback) to look up its location; belun.app keeps no copy.",
      ru: "IP-адрес отправляется в публичный сервис геолокации ipwho.is (запасной — ipapi.co), чтобы определить местоположение; belun.app ничего не сохраняет.",
    },
  },
  "what-is-my-ip": {
    net: {
      en: "The page asks the public geolocation API ipwho.is (ipapi.co as a fallback) for your address and its location; belun.app keeps no copy.",
      ru: "Страница запрашивает адрес и его местоположение у публичного сервиса ipwho.is (запасной — ipapi.co); belun.app ничего не сохраняет.",
    },
  },
  "my-location": {
    en: "Coordinates from the Geolocation API are shown",
    ru: "Координаты из Geolocation API показываются",
    ruPl: true,
  },
  "what-is-my-user-agent": {
    net: {
      en: "Strings, lists and logs are decoded in your browser and never uploaded; only the check panel, when you open it, asks belun.app to repeat the User-Agent header it received.",
      ru: "Строки, списки и логи разбираются в браузере и никуда не загружаются; только блок проверки, когда вы его открываете, просит belun.app повторить полученный заголовок User-Agent.",
    },
  },
  "what-is-my-screen-resolution": {
    en: "Screen values are read",
    ru: "Параметры экрана считываются",
    ruPl: true,
  },
  "online-notepad": { en: "Notes are saved", ru: "Заметки сохраняются", ruPl: true },
  "random-name-picker": { en: "Winners are drawn", ru: "Победители выбираются", ruPl: true },
  "spin-the-wheel": { en: "Wheel spins are drawn", ru: "Вращения колеса выполняются", ruPl: true },
  "coin-flip": { en: "Coin flips are drawn", ru: "Броски монеты выполняются", ruPl: true },
  "dice-roller": { en: "Dice rolls are drawn", ru: "Броски кубиков выполняются", ruPl: true },
  "timezone-converter": { en: "Times are converted", ru: "Время пересчитывается" },
  "text-to-speech": {
    net: {
      en: "Speech comes from your browser's own voices; local voices work offline, while network voices (marked online or Google) send the text to the browser vendor.",
      ru: "Речь даёт синтезатор браузера; локальные голоса работают без сети, а сетевые (с пометкой online или Google) передают текст производителю браузера.",
    },
  },
  "speech-to-text": {
    net: {
      en: "The transcript stays in your browser, but recognition runs in the browser vendor's speech service: Chrome and Edge send short audio snippets to Google and Microsoft.",
      ru: "Расшифровка остаётся в браузере, но распознаёт речь сервис производителя браузера: Chrome и Edge отправляют короткие фрагменты звука в Google и Microsoft.",
    },
  },
  "pomodoro-timer": {
    en: "Sessions are timed and your tasks and log are kept",
    ru: "Сессии отсчитываются, задачи и журнал хранятся",
    ruPl: true,
  },
  "chess-clock": {
    en: "The clock, your settings and an unfinished game are kept",
    ru: "Часы, настройки и незаконченная партия хранятся",
    ruPl: true,
  },
  "barcode-generator": { en: "Barcodes are drawn", ru: "Штрихкоды рисуются", ruPl: true },
  "word-cloud-generator": {
    net: {
      en: "Your text is tallied and drawn in your browser and never sent; merging Russian word forms downloads a dictionary file from belun.app once, and none of your text goes with it.",
      ru: "Текст подсчитывается и рисуется в браузере и никуда не отправляется; для объединения форм русских слов один раз скачивается файл словаря с belun.app, ваш текст при этом не передаётся.",
    },
  },
  "typing-speed-test": {
    en: "Keystrokes are scored",
    ru: "Нажатия клавиш оцениваются",
    ruPl: true,
  },
  "click-speed-test": { en: "Clicks are counted", ru: "Клики считаются", ruPl: true },
  "emoji-picker": {
    en: "Emoji search and copying are handled",
    ru: "Поиск и копирование эмодзи выполняются",
    ruPl: true,
  },

  // convert
  "base64-to-image": { en: "Your Base64 string is decoded", ru: "Строка Base64 декодируется" },
  "unit-converter": { en: "Values are converted", ru: "Значения пересчитываются", ruPl: true },
  "svg-to-png-converter": { en: "Your SVG is rendered", ru: "SVG отрисовывается" },
  "morse-code-translator": {
    en: "Text and Morse are translated",
    ru: "Текст и морзянка переводятся",
    ruPl: true,
  },
  "url-slug-generator": { en: "Slugs are generated", ru: "Слаги создаются", ruPl: true },
  "roman-numeral-converter": { en: "Numerals are converted", ru: "Числа переводятся", ruPl: true },
  "image-to-pdf": {
    en: "Your images are packed into a PDF",
    ru: "Изображения собираются в PDF",
    ruPl: true,
  },
  "number-to-words-converter": {
    en: "Numbers are spelled out",
    ru: "Числа записываются прописью",
    ruPl: true,
  },
  "currency-converter": {
    net: {
      en: "The page downloads one public rate table from open.er-api.com (frankfurter.dev as a fallback); the amounts you type are converted in your browser and never sent.",
      ru: "Страница скачивает одну публичную таблицу курсов с open.er-api.com (запасной — frankfurter.dev); введённые суммы пересчитываются в браузере и никуда не отправляются.",
    },
  },

  // file
  "pdf-merger": { en: "Your PDF files are merged", ru: "PDF-файлы объединяются", ruPl: true },
  "invoice-generator": {
    en: "Invoice details are laid out",
    ru: "Данные счёта собираются в PDF",
    ruPl: true,
  },
  "file-hash-checker": { en: "Your files are hashed", ru: "Хеши файлов вычисляются", ruPl: true },

  // pdf
  "pdf-to-word-converter": {
    net: {
      en: "Your PDF is converted in your browser and never uploaded; only for scanned pages, the OCR engine and language data are downloaded from the jsDelivr CDN, without your file.",
      ru: "PDF конвертируется в браузере и никуда не загружается; только для сканированных страниц с CDN jsDelivr скачиваются движок распознавания и языковые данные, без вашего файла.",
    },
  },
  "word-to-pdf-converter": {
    net: {
      en: "Your Word document is converted in your browser and never uploaded; the fonts for the PDF are downloaded from belun.app when they are needed, without your document.",
      ru: "Документ Word конвертируется в браузере и никуда не загружается; шрифты для PDF скачиваются с belun.app, когда они нужны, без вашего документа.",
    },
  },
  "pdf-to-jpg-converter": {
    en: "PDF pages are rendered",
    ru: "Страницы PDF отрисовываются",
    ruPl: true,
  },
  "sign-pdf": {
    en: "Your signature and PDF are combined",
    ru: "Подпись и PDF соединяются",
    ruPl: true,
  },
  "compress-pdf": {
    en: "Images inside your PDF are recompressed",
    ru: "Изображения внутри PDF пересжимаются",
    ruPl: true,
  },

  // seo
  "meta-tag-generator": { en: "Tags are generated", ru: "Теги создаются", ruPl: true },
  "utm-campaign-url-builder": {
    en: "Campaign URLs are built",
    ru: "Ссылки с метками собираются",
    ruPl: true,
  },
  "robots-txt-generator": { en: "Your robots.txt is built", ru: "robots.txt собирается" },
  "keyword-density-checker": { en: "Your text is analysed", ru: "Текст анализируется" },
  "serp-snippet-preview": { en: "Your snippet is measured", ru: "Сниппет измеряется" },
  "xml-sitemap-generator": { en: "Your sitemap is built", ru: "Sitemap собирается" },

  // system
  "microphone-test": { en: "Microphone audio is analysed", ru: "Звук микрофона анализируется" },
  "webcam-test": {
    en: "Camera video and microphone sound are processed",
    ru: "Видео с камеры и звук микрофона обрабатываются",
    ruPl: true,
  },
  "keyboard-tester": { en: "Key presses are read", ru: "Нажатия клавиш считываются", ruPl: true },
  "gamepad-tester": {
    en: "Controller input is read",
    ru: "Сигналы контроллера считываются",
    ruPl: true,
  },
  "dead-pixel-test": { en: "Test screens are drawn", ru: "Тестовые экраны рисуются", ruPl: true },

  // media
  "online-metronome": { en: "Clicks are synthesised", ru: "Щелчки синтезируются", ruPl: true },
  "online-tone-generator": { en: "Tones are synthesised", ru: "Тоны синтезируются", ruPl: true },
  "voice-recorder": { en: "Recordings are made", ru: "Записи создаются", ruPl: true },
  "screen-recorder": {
    en: "Screen recordings are made",
    ru: "Записи экрана создаются",
    ruPl: true,
  },
  "audio-trimmer": { en: "Your audio is cut", ru: "Аудио обрезается" },
  "youtube-thumbnail-downloader": {
    net: {
      en: "The video ID is read from your link in the browser, and the thumbnails load straight from YouTube's image server i.ytimg.com; belun.app sees neither.",
      ru: "ID видео извлекается из ссылки прямо в браузере, а обложки загружаются напрямую с сервера изображений YouTube i.ytimg.com; belun.app их не видит.",
    },
  },
};

/** The page that lists every tool that sends anything off the device. */
export function serverPageUrl(lang: string): string {
  return lang === "ru" ? "/ru/privacy/server/" : "/privacy/server/";
}

/** True when the tool uses the network (its note is a `net` sentence). */
export function usesNetwork(category: string, slug: string): boolean {
  const entry = tools[slug] ?? categoryDefaults[category];
  return Boolean(entry && "net" in entry);
}

/** Slugs of every tool with a `net` sentence, for the /privacy/server/ page check. */
export const networkTools: string[] = Object.entries(tools)
  .filter(([, entry]) => "net" in entry)
  .map(([slug]) => slug);

/** The one-sentence processing note for a tool page. */
export function processingNote(lang: string, category: string, slug: string): string {
  const isRu = lang === "ru";
  const entry = tools[slug] ?? categoryDefaults[category];
  if (!entry) return "";
  if ("net" in entry) return isRu ? entry.net.ru : entry.net.en;
  if (isRu) {
    return `${entry.ru} локально в браузере и ${entry.ruPl ? "никуда не отправляются" : "никуда не отправляется"}.`;
  }
  return `${entry.en} locally in your browser and never sent to a server.`;
}

/** How many of the released tools (their slugs) use the network at all. */
export function networkToolCount(released: string[]): number {
  return released.filter((slug) => networkTools.includes(slug)).length;
}
