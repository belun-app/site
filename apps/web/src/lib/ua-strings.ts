import type {
  BotPurpose,
  DeviceKind,
  HintField,
  SelfCheckCode,
  UaPartCode,
} from "@belun/tool-engines/utility/what-is-my-user-agent";

/**
 * Sentences of the user-agent tool, EN and RU. Only the page's own language is shipped:
 * components/UserAgentTool.astro puts `script` into a data attribute for the mount.
 * "{v}", "{said}", "{actual}" are values, "one|few|many" are plural forms (lib/plural.ts).
 */
export interface UaScriptStrings {
  device: Record<DeviceKind, string>;
  purpose: Record<BotPurpose, string>;
  part: Record<UaPartCode, string>;
  partFrozen: string;
  field: Record<HintField, string>;
  hintNone: string;
  hintSame: string;
  hintOwnOnly: string;
  hintUnsupported: string;
  check: Record<SelfCheckCode, string>;
  level: { ok: string; note: string; warn: string };
  frozen: string;
  atLeast: string;
  captionOwn: string;
  captionPasted: string;
  summaryOwn: string;
  summaryPasted: string;
  summarySpoofed: string;
  inApp: string;
  length: string;
  bot: string;
  botUnknown: string;
  botVerifyHosts: string;
  botVerifyIps: string;
  botVerifyNone: string;
  botDocs: string;
  tooLong: string;
  report: {
    ua: string;
    browser: string;
    engine: string;
    os: string;
    device: string;
    platform: string;
    languages: string;
    timeZone: string;
    screen: string;
    screenValue: string;
    cookies: string;
    on: string;
    off: string;
    hints: string;
    date: string;
  };
  listSummary: string;
  listLines: string;
  listDistinct: string;
  listSkipped: string;
  listEmptyLines: string;
  listNothing: string;
  listMore: string;
  listShares: string;
  csvHeaders: string;
  csvName: string;
  copied: string;
  copyFailed: string;
}

interface UaStrings {
  ui: Record<
    | "copy"
    | "reset"
    | "label"
    | "placeholder"
    | "browser"
    | "engine"
    | "os"
    | "device"
    | "platform"
    | "copyReport"
    | "copyLink"
    | "examples"
    | "parts"
    | "part"
    | "meaning"
    | "hints"
    | "hintsIntro"
    | "hintField"
    | "hintSaid"
    | "hintReal"
    | "checks"
    | "checksIntro"
    | "list"
    | "listIntro"
    | "listLabel"
    | "listPlaceholder"
    | "listRun"
    | "listCsv"
    | "listCount"
    | "listTable",
    string
  >;
  script: UaScriptStrings;
}

const en: UaStrings = {
  ui: {
    copy: "Copy",
    reset: "My User Agent",
    label: "User-agent string",
    placeholder: "Paste any user-agent string to decode it…",
    browser: "Browser",
    engine: "Rendering engine",
    os: "Operating system",
    device: "Device type",
    platform: "Architecture / model",
    copyReport: "Copy report",
    copyLink: "Copy link",
    examples: "Try:",
    parts: "What each part means",
    part: "Part",
    meaning: "Meaning",
    hints: "What the string leaves out",
    hintsIntro:
      "Chromium browsers answer these questions separately, through User-Agent Client Hints.",
    hintField: "Field",
    hintSaid: "In the string",
    hintReal: "Client Hints",
    checks: "Is your user agent the real one?",
    checksIntro:
      "Compares the string with the header our server received and with the rest of what the browser reports. Opening this panel sends one request to belun.app.",
    list: "Decode a list or an access log",
    listIntro:
      "One user agent per line, or lines of an Apache or nginx log. Up to 5,000 lines, decoded on this device.",
    listLabel: "User agents, one per line",
    listPlaceholder: "Paste user agents or log lines…",
    listRun: "Decode list",
    listCsv: "Download CSV",
    listCount: "Count",
    listTable: "Decoded user agents",
  },
  script: {
    device: {
      "": "",
      desktop: "Desktop",
      mobile: "Mobile",
      tablet: "Tablet",
      tv: "Smart TV",
      console: "Game console",
      bot: "Bot / Crawler",
      script: "Script / HTTP client",
    },
    purpose: {
      search: "search",
      ads: "advertising",
      "ai-training": "AI model training",
      "ai-search": "AI search index",
      "ai-user": "AI assistant, on a user's request",
      preview: "link preview",
      seo: "SEO tool",
      archive: "web archive",
      monitor: "monitoring",
      other: "other",
    },
    part: {
      mozilla:
        "Every browser starts with it. A leftover from the Netscape days, not a Firefox sign.",
      compatible: "“Compatible with Mozilla”. Old Internet Explorer and most crawlers write it.",
      windows: "Windows NT {v}",
      windowsFrozen: "Windows 10 or 11. The number is the same for both.",
      win64: "64-bit Windows",
      x64: "64-bit browser for x86 processors. ARM laptops send it too.",
      wow64: "A 32-bit browser on 64-bit Windows",
      macintosh: "A Mac, or an iPad asking for desktop sites",
      macVersion: "macOS {v}",
      macFrozen:
        "Any macOS from 10.15 on, Intel or Apple silicon. Every newer one reports this value.",
      x11: "The X Window System: Linux, BSD or ChromeOS",
      linux: "The Linux kernel, here under Android or a TV system",
      linuxArch: "Linux on {v}. Chrome sends x86_64 on every PC, whatever the processor.",
      distro: "Linux distribution: {v}",
      tizen: "Tizen {v}, the system of Samsung TVs",
      cros: "ChromeOS on {v}. The build number after it no longer changes.",
      android: "Android {v}",
      androidFrozen: "Any Android. Chrome reports 10 on every phone and tablet.",
      modelFrozen: "Stands in for the phone model. Chrome sends K for every device.",
      model: "Device model: {v}",
      build: "Device model and the firmware build {v}",
      webview: "A page opened inside an app (Android WebView)",
      ios: "iOS or iPadOS {v}",
      iosSafari: "A frozen number. The real system is {v}, taken from the Version part further on.",
      iosFrozen: "Not a reliable number: it stays at {v} on newer systems",
      appleDevice: "Device: {v}",
      rv: "Gecko (Firefox engine) release {v}",
      formMobile: "Phone",
      formTablet: "Tablet",
      formTv: "TV",
      webkit: "WebKit build {v}",
      webkitFrozen:
        "Engine build {v}, a constant. Chromium stopped counting at 537.36, Safari at 605.1.15.",
      khtml: "WebKit grew out of KHTML and asks sites to treat it like Firefox's Gecko",
      geckoTrail: "Firefox on a computer. 20100101 is a constant, not a date of release.",
      geckoVersion: "The Gecko engine, release {v}",
      chromeReduced: "Chrome {v}. The zeros replace the exact build.",
      chromeFull: "Chrome {v}",
      chromeEngine: "The Chromium {v} inside this browser",
      browser: "The browser itself: {v}",
      browserHeadless: "Chrome {v} running without a window, driven by a script",
      safariVersion: "Safari {v}",
      versionCompat: "A compatibility value ({v}), not the browser's version",
      mobile: "A phone. Android tablets leave this word out.",
      mobileBuild: "A phone. {v} is the same on every iPhone.",
      safariCompat: "Not Safari: added so that sites written for Safari let the browser in",
      safariReal: "Safari, WebKit build {v}",
      trident: "The Internet Explorer engine, release {v}",
      app: "The app that opened the page: {v}",
      bot: "The crawler: {v}",
      url: "Where its owner explains it: {v}",
      locale: "Language setting {v}, sent by old browsers",
      encryption: "Old encryption mark: U strong, I weak, N none",
      script: "The program that made the request: {v}",
      product: "A product named {v}",
      unknown: "No fixed meaning",
    },
    partFrozen: "same for everyone",
    field: {
      browser: "Browser",
      os: "Operating system",
      architecture: "Processor",
      model: "Device model",
      formFactor: "Form factor",
    },
    hintNone: "not answered",
    hintSame: "same",
    hintOwnOnly: "Only for your own browser. Press My User Agent to see it.",
    hintUnsupported:
      "This browser has no Client Hints (Firefox and Safari do not), so nothing can be added to the string.",
    check: {
      headerSame: "The server received exactly the string your browser shows to scripts.",
      headerDiffers: "The server received a different string: {actual}",
      headerUnknown: "The header our server received could not be read right now.",
      platformSame:
        "The system in the string ({said}) fits the one the browser reports ({actual}).",
      platformDiffers:
        "The string says {said}, the browser reports {actual}. An extension, DevTools or an emulator has changed it.",
      desktopSite:
        "The string says {said}, but this is {actual}: the desktop version of sites is switched on.",
      ipadAsMac:
        "The string says {said}, but this is an {actual}: iPads ask for desktop sites by default.",
      engineSame: "Nothing contradicts the engine in the string ({said}).",
      engineDiffers: "The string says {said}, but another engine is running.",
      versionSame: "Chromium {actual} both in the string and in Client Hints.",
      versionDiffers: "The string says Chromium {said}, Client Hints say {actual}.",
      automationOff: "The browser is not under the control of a script.",
      automationOn: "The browser is driven by automation (navigator.webdriver is true).",
    },
    level: { ok: "OK", note: "Note", warn: "Differs" },
    frozen: "(version hidden by the browser)",
    atLeast: "{version} or later",
    captionOwn: "Your user-agent string",
    captionPasted: "Parsed string",
    summaryOwn: "You are using {browser} on {os}",
    summaryPasted: "This string is {browser} on {os}",
    summarySpoofed: "Your string says {browser} on {os}, but the browser itself answers: {actual}",
    inApp: "opened inside {app}",
    length: "{n} characters",
    bot: "{name} belongs to {owner}. Purpose: {purpose}.",
    botUnknown: "It calls itself a crawler, but it is not in our table.",
    botVerifyHosts:
      "Anyone can send this string. A genuine request comes from an address whose reverse DNS name ends in {hosts}.",
    botVerifyIps: "Genuine addresses:",
    botVerifyNone:
      "Anyone can send this string, and its owner publishes no way to check an address that we know of.",
    botDocs: "Documentation",
    tooLong: "Only the first {n} characters are decoded.",
    report: {
      ua: "User agent",
      browser: "Browser",
      engine: "Engine",
      os: "Operating system",
      device: "Device type",
      platform: "Architecture / model",
      languages: "Languages",
      timeZone: "Time zone",
      screen: "Screen",
      screenValue: "{w} × {h}, window {iw} × {ih}, pixel ratio {dpr}",
      cookies: "Cookies",
      on: "on",
      off: "off",
      hints: "Client Hints",
      date: "Date",
    },
    listSummary: "{lines}, {distinct}.",
    listLines: "{n} user agent|{n} user agents",
    listDistinct: "{n} distinct|{n} distinct",
    listSkipped: "Lines over the limit, not read: {n}.",
    listEmptyLines: "Lines without a user agent: {n}.",
    listNothing: "No user agents found. Paste one per line, or lines of an access log.",
    listMore: "The table shows the first {n}; the CSV has all of them.",
    listShares: "Device types: {list}.",
    csvHeaders: "Count|Browser|Browser version|OS|OS version|Device|Bot owner|User agent",
    csvName: "user-agents",
    copied: "Copied!",
    copyFailed: "Copy failed. Select the text and press Ctrl+C.",
  },
};

const ru: UaStrings = {
  ui: {
    copy: "Копировать",
    reset: "Мой User Agent",
    label: "Строка user-agent",
    placeholder: "Вставьте любую строку user-agent для расшифровки…",
    browser: "Браузер",
    engine: "Движок рендеринга",
    os: "Операционная система",
    device: "Тип устройства",
    platform: "Архитектура / модель",
    copyReport: "Копировать отчёт",
    copyLink: "Копировать ссылку",
    examples: "Примеры:",
    parts: "Что значит каждая часть",
    part: "Часть",
    meaning: "Значение",
    hints: "Чего нет в строке",
    hintsIntro:
      "На эти вопросы браузеры на Chromium отвечают отдельно, через User-Agent Client Hints.",
    hintField: "Поле",
    hintSaid: "В строке",
    hintReal: "Client Hints",
    checks: "Настоящий ли ваш user agent?",
    checksIntro:
      "Сравниваем строку с заголовком, который получил наш сервер, и с остальным, что сообщает браузер. При открытии этого блока уходит один запрос к belun.app.",
    list: "Разобрать список или лог сервера",
    listIntro:
      "По одному user agent на строку или строки лога Apache либо nginx. До 5000 строк, разбор идёт на вашем устройстве.",
    listLabel: "Список user agent, по одному на строку",
    listPlaceholder: "Вставьте строки user agent или лога…",
    listRun: "Разобрать список",
    listCsv: "Скачать CSV",
    listCount: "Сколько",
    listTable: "Разобранные user agent",
  },
  script: {
    device: {
      "": "",
      desktop: "Компьютер",
      mobile: "Телефон",
      tablet: "Планшет",
      tv: "Телевизор",
      console: "Игровая приставка",
      bot: "Бот / поисковый робот",
      script: "Скрипт / HTTP-клиент",
    },
    purpose: {
      search: "поиск",
      ads: "реклама",
      "ai-training": "обучение моделей ИИ",
      "ai-search": "индекс ИИ-поиска",
      "ai-user": "ИИ-ассистент по запросу человека",
      preview: "превью ссылок",
      seo: "SEO-сервис",
      archive: "архив интернета",
      monitor: "мониторинг",
      other: "прочее",
    },
    part: {
      mozilla: "С этого начинают все браузеры. Наследие Netscape, а не признак Firefox.",
      compatible:
        "«Совместим с Mozilla». Так пишут старый Internet Explorer и большинство роботов.",
      windows: "Windows NT {v}",
      windowsFrozen: "Windows 10 или 11: число у них одинаковое.",
      win64: "64-битная Windows",
      x64: "64-битный браузер для процессоров x86. Ноутбуки на ARM присылают то же самое.",
      wow64: "32-битный браузер в 64-битной Windows",
      macintosh: "Mac или iPad, который просит версии сайтов для компьютера",
      macVersion: "macOS {v}",
      macFrozen:
        "Любая macOS начиная с 10.15, на Intel или Apple silicon. Все более новые пишут это же число.",
      x11: "Оконная система X: Linux, BSD или ChromeOS",
      linux: "Ядро Linux, здесь под Android или системой телевизора",
      linuxArch:
        "Linux на {v}. Chrome пишет x86_64 на любом компьютере, какой бы ни был процессор.",
      distro: "Дистрибутив Linux: {v}",
      tizen: "Tizen {v}, система телевизоров Samsung",
      cros: "ChromeOS на {v}. Номер сборки после него больше не меняется.",
      android: "Android {v}",
      androidFrozen: "Любой Android: Chrome пишет 10 на всех телефонах и планшетах.",
      modelFrozen: "Стоит вместо модели телефона. Chrome пишет K для всех устройств.",
      model: "Модель устройства: {v}",
      build: "Модель устройства и сборка прошивки {v}",
      webview: "Страница открыта внутри приложения (Android WebView)",
      ios: "iOS или iPadOS {v}",
      iosSafari: "Замороженное число. Настоящая система — {v}, она взята из части Version дальше.",
      iosFrozen: "Ненадёжное число: на более новых системах остаётся {v}",
      appleDevice: "Устройство: {v}",
      rv: "Версия Gecko, движка Firefox: {v}",
      formMobile: "Телефон",
      formTablet: "Планшет",
      formTv: "Телевизор",
      webkit: "Сборка WebKit {v}",
      webkitFrozen:
        "Сборка движка {v}, постоянное число. Chromium остановился на 537.36, Safari — на 605.1.15.",
      khtml: "WebKit вырос из KHTML и просит сайты относиться к нему как к Gecko из Firefox",
      geckoTrail: "Firefox на компьютере. 20100101 — постоянное значение, а не дата выпуска.",
      geckoVersion: "Движок Gecko, версия {v}",
      chromeReduced: "Chrome {v}. Нули стоят вместо точной сборки.",
      chromeFull: "Chrome {v}",
      chromeEngine: "Chromium {v} внутри этого браузера",
      browser: "Сам браузер: {v}",
      browserHeadless: "Chrome {v} без окна, им управляет скрипт",
      safariVersion: "Safari {v}",
      versionCompat: "Значение для совместимости ({v}), а не версия браузера",
      mobile: "Телефон. Планшеты на Android это слово не пишут.",
      mobileBuild: "Телефон. {v} одинаково на всех iPhone.",
      safariCompat: "Не Safari: добавлено, чтобы браузер пускали сайты, написанные под Safari",
      safariReal: "Safari, сборка WebKit {v}",
      trident: "Движок Internet Explorer, версия {v}",
      app: "Приложение, в котором открыта страница: {v}",
      bot: "Робот: {v}",
      url: "Где владелец его описывает: {v}",
      locale: "Язык {v}, его писали старые браузеры",
      encryption: "Старая отметка о шифровании: U — сильное, I — слабое, N — без него",
      script: "Программа, которая сделала запрос: {v}",
      product: "Программа с названием {v}",
      unknown: "Закреплённого значения нет",
    },
    partFrozen: "у всех одинаково",
    field: {
      browser: "Браузер",
      os: "Операционная система",
      architecture: "Процессор",
      model: "Модель устройства",
      formFactor: "Форм-фактор",
    },
    hintNone: "ответа нет",
    hintSame: "совпадает",
    hintOwnOnly: "Только для вашего браузера. Нажмите «Мой User Agent».",
    hintUnsupported:
      "Этот браузер не поддерживает Client Hints (их нет в Firefox и Safari), поэтому добавить к строке нечего.",
    check: {
      headerSame: "Сервер получил ту же строку, которую браузер показывает скриптам.",
      headerDiffers: "Сервер получил другую строку: {actual}",
      headerUnknown: "Заголовок, который получил сервер, сейчас прочитать не удалось.",
      platformSame: "Система в строке ({said}) совпадает с той, что сообщает браузер ({actual}).",
      platformDiffers:
        "В строке {said}, а браузер сообщает {actual}. Строку изменило расширение, DevTools или эмулятор.",
      desktopSite: "В строке {said}, но это {actual}: включена версия сайтов для компьютера.",
      ipadAsMac:
        "В строке {said}, но это {actual}: iPad сразу просит версии сайтов для компьютера.",
      engineSame: "Движку в строке ({said}) ничто не противоречит.",
      engineDiffers: "В строке {said}, но работает другой движок.",
      versionSame: "Chromium {actual} и в строке, и в Client Hints.",
      versionDiffers: "В строке Chromium {said}, в Client Hints — {actual}.",
      automationOff: "Браузером не управляет скрипт.",
      automationOn: "Браузером управляет автоматика (navigator.webdriver равен true).",
    },
    level: { ok: "Верно", note: "Заметка", warn: "Расходится" },
    frozen: "(версию скрыл браузер)",
    atLeast: "{version} или новее",
    captionOwn: "Ваша строка user-agent",
    captionPasted: "Разбор вставленной строки",
    summaryOwn: "Вы используете {browser} на {os}",
    summaryPasted: "Эта строка — {browser} на {os}",
    summarySpoofed: "В строке {browser} на {os}, а сам браузер отвечает: {actual}",
    inApp: "открыто внутри {app}",
    length: "Символов: {n}",
    bot: "{name} — робот компании {owner}. Назначение: {purpose}.",
    botUnknown: "Программа называет себя роботом, но в нашей таблице её нет.",
    botVerifyHosts:
      "Такую строку может прислать кто угодно. У настоящего запроса имя адреса в обратной зоне DNS заканчивается на {hosts}.",
    botVerifyIps: "Настоящие адреса:",
    botVerifyNone:
      "Такую строку может прислать кто угодно, а способа проверить адрес владелец, насколько нам известно, не публикует.",
    botDocs: "Документация",
    tooLong: "Разобраны только первые {n} символов.",
    report: {
      ua: "User agent",
      browser: "Браузер",
      engine: "Движок",
      os: "Операционная система",
      device: "Тип устройства",
      platform: "Архитектура / модель",
      languages: "Языки",
      timeZone: "Часовой пояс",
      screen: "Экран",
      screenValue: "{w} × {h}, окно {iw} × {ih}, плотность {dpr}",
      cookies: "Cookies",
      on: "включены",
      off: "выключены",
      hints: "Client Hints",
      date: "Дата",
    },
    listSummary: "{lines}, {distinct}.",
    listLines: "{n} строка user agent|{n} строки user agent|{n} строк user agent",
    listDistinct: "{n} разная|{n} разные|{n} разных",
    listSkipped: "Строк сверх лимита, не прочитано: {n}.",
    listEmptyLines: "Строк без user agent: {n}.",
    listNothing: "User agent не найден. Вставьте по одному на строку или строки лога сервера.",
    listMore: "В таблице первые {n}, в CSV — все.",
    listShares: "Типы устройств: {list}.",
    csvHeaders: "Сколько|Браузер|Версия браузера|ОС|Версия ОС|Устройство|Владелец бота|User agent",
    csvName: "user-agents",
    copied: "Скопировано!",
    copyFailed: "Не удалось скопировать. Выделите текст и нажмите Ctrl+C.",
  },
};

export const UA_STRINGS = { en, ru };
