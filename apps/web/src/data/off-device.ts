/**
 * Everything a belun.app tool sends off the device, for the page "What is sent to the
 * server" (/privacy/server/, /ru/privacy/server/).
 *
 * One entry per tool whose sentence in tool-processing.ts is a `net` one;
 * apps/web/scripts/check-processing.mjs fails when the two lists differ. Entries of
 * tools marked `staged` in categories.ts are left off the page.
 *
 * Each entry says what leaves the device, to whom, why the tool cannot do it on the
 * device, and what is kept. `source` links the server code that does it (the API
 * server, github.com/belun-app/api).
 */

export interface Text {
  en: string;
  ru: string;
}

export interface OffDeviceTool {
  slug: string;
  sent: Text;
  to: Text;
  why: Text;
  kept: Text;
  /** Files of the public API repository that handle the request. */
  source?: string[];
}

export interface OffDeviceGroup {
  id: string;
  title: Text;
  intro: Text;
  tools: OffDeviceTool[];
}

export const API_REPO = "https://github.com/belun-app/api";
export const apiSource = (path: string) => `${API_REPO}/blob/main/${path}`;

const thirdPartyKept: Text = {
  en: "Whatever that service keeps under its own privacy policy. belun.app receives nothing.",
  ru: "То, что хранит сам сервис по своей политике конфиденциальности. belun.app ничего не получает.",
};

const vendorKept: Text = {
  en: "Whatever the browser vendor keeps under its own policy. belun.app receives nothing.",
  ru: "То, что хранит производитель браузера по своей политике. belun.app ничего не получает.",
};

const downloadKept: Text = {
  en: "Nothing of yours: the request names only the file. Like every request to belun.app it passes through Cloudflare (see above).",
  ru: "Ничего вашего: в запросе только имя файла. Как и любой запрос к belun.app, он проходит через Cloudflare (см. выше).",
};

const tesseract = (en: string, ru: string): OffDeviceTool["sent"] => ({ en, ru });

export const offDeviceGroups: OffDeviceGroup[] = [
  {
    id: "api",
    title: { en: "Sent to the belun.app API server", ru: "Отправляется на API-сервер belun.app" },
    intro: {
      en: "These requests go to api.belun.app: through Cloudflare, then nginx, to a Node.js process on a Linode server in Frankfurt. Its source code is public. The process and nginx keep no request log (see below).",
      ru: "Эти запросы идут на api.belun.app: через Cloudflare, затем nginx, в процесс Node.js на сервере Linode во Франкфурте. Его исходный код открыт. Ни процесс, ни nginx не ведут журнал запросов (см. ниже).",
    },
    tools: [
      {
        slug: "grammar-checker",
        sent: {
          en: "The text you check, up to 20,000 characters, in a POST request.",
          ru: "Проверяемый текст, до 20 000 символов, в POST-запросе.",
        },
        to: { en: "api.belun.app", ru: "api.belun.app" },
        why: {
          en: "The Harper grammar engine is an 18 MB WebAssembly file; checking on the server spares every visitor that download.",
          ru: "Движок проверки Harper — файл WebAssembly размером 18 МБ; проверка на сервере избавляет каждого посетителя от этой загрузки.",
        },
        kept: {
          en: "Nothing. The text is checked in memory and dropped once the answer is sent.",
          ru: "Ничего. Текст проверяется в памяти и отбрасывается, как только отправлен ответ.",
        },
        source: ["src/routes/grammar.ts"],
      },
      {
        slug: "dns-lookup",
        sent: {
          en: "The domain name and the record type, in the address of a GET request.",
          ru: "Доменное имя и тип записи, в адресе GET-запроса.",
        },
        to: {
          en: "api.belun.app. The server's DNS resolver then asks DNS servers about the domain, from the server's address, not yours.",
          ru: "api.belun.app. Затем DNS-резолвер сервера спрашивает о домене DNS-серверы — с адреса сервера, а не с вашего.",
        },
        why: {
          en: "A web page cannot send DNS queries: browsers give pages no access to DNS.",
          ru: "Веб-страница не может отправлять DNS-запросы: браузер не даёт страницам доступа к DNS.",
        },
        kept: {
          en: "Nothing by belun.app. The server's resolver may cache the answers for as long as the records' TTL allows.",
          ru: "belun.app ничего не хранит. Резолвер сервера может держать ответы в кэше столько, сколько разрешает TTL записей.",
        },
        source: ["src/routes/dns.ts"],
      },
      {
        slug: "webhook-tester",
        sent: {
          en: "From your browser: a request that creates a bin, then a request every 3 seconds with the bin's id to fetch new captures. From whoever calls your capture URL: the whole request.",
          ru: "Из вашего браузера: запрос, создающий приёмник, и затем каждые 3 секунды запрос с его id за новыми запросами. От того, кто вызывает ваш адрес приёмника: весь запрос целиком.",
        },
        to: { en: "api.belun.app", ru: "api.belun.app" },
        why: {
          en: "A webhook sender needs a public address to call, and a browser tab cannot receive requests from the internet.",
          ru: "Отправителю вебхука нужен публичный адрес, а вкладка браузера не может принимать запросы из интернета.",
        },
        kept: {
          en: "In memory only, never on disk, and lost when the server restarts. For each captured request: the method, the path with its query string, up to 40 headers (each cut to 1,024 characters), the first 8 KB of the body, the body size, the sender's IP address and the time. A bin keeps its last 30 requests. It expires 2 hours after its last use and 24 hours after it was created at the latest, and is deleted within 5 minutes of expiring. At most 400 bins and about 24 MB of captured data exist at once; the oldest bins are deleted first. Bodies over 256 KB are refused. Anyone who has the bin's address can read it. Your browser also keeps the bin's address in localStorage, so a reload finds the bin again.",
          ru: "Только в памяти, никогда на диске, и пропадает при перезапуске сервера. Для каждого принятого запроса: метод, путь со строкой запроса, до 40 заголовков (каждый обрезан до 1024 символов), первые 8 КБ тела, размер тела, IP-адрес отправителя и время. Приёмник хранит последние 30 запросов. Он истекает через 2 часа после последнего обращения и не позже чем через 24 часа после создания, а удаляется в течение 5 минут после истечения. Одновременно существует не больше 400 приёмников и около 24 МБ принятых данных; первыми удаляются самые старые. Тело больше 256 КБ не принимается. Прочитать приёмник может любой, у кого есть его адрес. Браузер также хранит адрес приёмника в localStorage, чтобы после перезагрузки найти его снова.",
        },
        source: ["src/routes/webhook.ts"],
      },
    ],
  },
  {
    id: "third-party",
    title: {
      en: "Sent from your browser to another service",
      ru: "Отправляется из браузера в сторонний сервис",
    },
    intro: {
      en: "These requests go straight from your browser to another company's server; belun.app is not in between and receives nothing. Like any request, each one shows that service your IP address and browser (the User-Agent header), and that it came from belun.app (the Referer header carries only https://belun.app/).",
      ru: "Эти запросы идут из браузера прямо на сервер другой компании; belun.app в них не участвует и ничего не получает. Как любой запрос, каждый показывает сервису ваш IP-адрес и браузер (заголовок User-Agent), а также то, что запрос пришёл с belun.app (в заголовке Referer только https://belun.app/).",
    },
    tools: [
      {
        slug: "ip-address-lookup",
        sent: {
          en: "The IP address or domain you enter, in the address of the request. With an empty field, nothing but the request itself, from which the service reads your IP address.",
          ru: "Введённый IP-адрес или домен, в адресе запроса. С пустым полем — только сам запрос, из которого сервис узнаёт ваш IP-адрес.",
        },
        to: {
          en: "ipwho.is; if it does not answer, ipapi.co",
          ru: "ipwho.is; если он не отвечает — ipapi.co",
        },
        why: {
          en: "Placing an IP address on the map needs a geolocation database that changes constantly and is far too large to download into a page.",
          ru: "Чтобы определить местоположение IP-адреса, нужна база геолокации, которая постоянно меняется и слишком велика, чтобы загружать её в страницу.",
        },
        kept: thirdPartyKept,
      },
      {
        slug: "what-is-my-ip",
        sent: {
          en: "A request with no data in it; the service reads your IP address from the connection.",
          ru: "Запрос без данных; сервис узнаёт ваш IP-адрес из соединения.",
        },
        to: {
          en: "ipwho.is; if it does not answer, ipapi.co",
          ru: "ipwho.is; если он не отвечает — ipapi.co",
        },
        why: {
          en: "A page cannot see the public IP address it is reached from; only a server on the internet can.",
          ru: "Страница не видит публичный IP-адрес, с которого её открыли; его видит только сервер в интернете.",
        },
        kept: thirdPartyKept,
      },
      {
        slug: "currency-converter",
        sent: {
          en: "One request for the current rate table. The amounts and currencies you choose are not sent.",
          ru: "Один запрос текущей таблицы курсов. Суммы и выбранные валюты не отправляются.",
        },
        to: {
          en: "open.er-api.com; if it does not answer, api.frankfurter.dev",
          ru: "open.er-api.com; если он не отвечает — api.frankfurter.dev",
        },
        why: {
          en: "Exchange rates change every day and have to come from a service that publishes them.",
          ru: "Курсы меняются каждый день, и брать их нужно у сервиса, который их публикует.",
        },
        kept: thirdPartyKept,
      },
      {
        slug: "youtube-thumbnail-downloader",
        sent: {
          en: "The video ID, as part of the image addresses: the thumbnails load from YouTube's image server, and Download fetches the chosen one again.",
          ru: "ID видео, в составе адресов картинок: обложки загружаются с сервера изображений YouTube, а кнопка «Скачать» запрашивает выбранную ещё раз.",
        },
        to: { en: "i.ytimg.com (YouTube, Google)", ru: "i.ytimg.com (YouTube, Google)" },
        why: {
          en: "The thumbnails are stored on YouTube's server.",
          ru: "Обложки хранятся на сервере YouTube.",
        },
        kept: thirdPartyKept,
      },
      {
        slug: "image-to-text-ocr",
        sent: tesseract(
          "Requests for the Tesseract.js engine, its WebAssembly core and the data of the languages you pick, when recognition starts (the browser may keep them cached). The image is not sent: recognition runs on your device.",
          "Запросы движка Tesseract.js, его ядра WebAssembly и данных выбранных языков, когда начинается распознавание (браузер может держать их в кэше). Изображение не отправляется: распознавание идёт на вашем устройстве.",
        ),
        to: { en: "cdn.jsdelivr.net (jsDelivr)", ru: "cdn.jsdelivr.net (jsDelivr)" },
        why: {
          en: "The engine and the language data are several megabytes, so they are downloaded only when recognition is used, from jsDelivr rather than belun.app.",
          ru: "Движок и языковые данные занимают несколько мегабайт, поэтому скачиваются только при распознавании — с jsDelivr, а не с belun.app.",
        },
        kept: thirdPartyKept,
      },
      {
        slug: "pdf-to-word-converter",
        sent: tesseract(
          "Only for scanned pages: requests for the Tesseract.js engine, its WebAssembly core and the language data. The PDF is not sent: recognition runs on your device.",
          "Только для сканированных страниц: запросы движка Tesseract.js, его ядра WebAssembly и языковых данных. PDF не отправляется: распознавание идёт на вашем устройстве.",
        ),
        to: { en: "cdn.jsdelivr.net (jsDelivr)", ru: "cdn.jsdelivr.net (jsDelivr)" },
        why: {
          en: "The engine and the language data are several megabytes, so they are downloaded only when a scanned page needs recognition.",
          ru: "Движок и языковые данные занимают несколько мегабайт, поэтому скачиваются, только когда сканированную страницу нужно распознать.",
        },
        kept: thirdPartyKept,
      },
    ],
  },
  {
    id: "speech",
    title: {
      en: "Sent by the browser to its vendor's speech service",
      ru: "Отправляется браузером в речевой сервис его производителя",
    },
    intro: {
      en: "These tools use the speech functions built into the browser (the Web Speech API). Where the audio or text goes is decided by the browser, not by belun.app, and belun.app receives none of it.",
      ru: "Эти инструменты пользуются речевыми функциями, встроенными в браузер (Web Speech API). Куда уходит звук или текст, решает браузер, а не belun.app, и belun.app ничего из этого не получает.",
    },
    tools: [
      {
        slug: "speech-to-text",
        sent: {
          en: "The sound from your microphone while recognition is on. The transcript stays in the page.",
          ru: "Звук с микрофона, пока включено распознавание. Расшифровка остаётся на странице.",
        },
        to: {
          en: "The browser vendor's speech service: Chrome sends the audio to Google, Edge to Microsoft. Other browsers decide for themselves.",
          ru: "Речевой сервис производителя браузера: Chrome отправляет звук в Google, Edge — в Microsoft. Другие браузеры решают сами.",
        },
        why: {
          en: "Browsers provide speech recognition through their vendor's service, and a page cannot ask for a recogniser that runs on the device.",
          ru: "Браузеры распознают речь через сервис своего производителя, и страница не может попросить распознаватель, работающий на устройстве.",
        },
        kept: vendorKept,
      },
      {
        slug: "text-to-speech",
        sent: {
          en: "The text being read aloud, only with a network voice (marked online or Google in the list). Local voices work on the device.",
          ru: "Озвучиваемый текст — только с сетевым голосом (с пометкой online или Google в списке). Локальные голоса работают на устройстве.",
        },
        to: {
          en: "The browser vendor's speech service",
          ru: "Речевой сервис производителя браузера",
        },
        why: {
          en: "Network voices are synthesised on the vendor's servers; picking a local voice keeps the text on the device.",
          ru: "Сетевые голоса синтезируются на серверах производителя; локальный голос оставляет текст на устройстве.",
        },
        kept: vendorKept,
      },
      {
        slug: "words-to-minutes-calculator",
        sent: {
          en: "With a voice marked online: the fixed sample passage of the voice test. Your own script is never read aloud or sent.",
          ru: "С голосом с пометкой online: готовый образец текста для проверки голоса. Ваш собственный текст не озвучивается и не отправляется.",
        },
        to: {
          en: "The browser vendor's speech service",
          ru: "Речевой сервис производителя браузера",
        },
        why: {
          en: "Network voices are synthesised on the vendor's servers; a local voice is selected by default when the browser has one.",
          ru: "Сетевые голоса синтезируются на серверах производителя; по умолчанию выбирается локальный голос, если он есть в браузере.",
        },
        kept: vendorKept,
      },
    ],
  },
  {
    id: "downloads",
    title: {
      en: "Downloads from belun.app that send nothing of yours",
      ru: "Загрузки с belun.app, которые не передают ничего вашего",
    },
    intro: {
      en: "These tools fetch data files from belun.app itself, the way a page loads its images. The request names only the file; nothing you type or open goes with it.",
      ru: "Эти инструменты скачивают файлы данных с самого belun.app — так же, как страница загружает картинки. В запросе только имя файла; ничего из введённого или открытого вами в нём нет.",
    },
    tools: [
      {
        slug: "spell-checker",
        sent: {
          en: "A request for the dictionary of each language the check needs (English, Russian), once.",
          ru: "Запрос словаря каждого нужного для проверки языка (английский, русский), один раз.",
        },
        to: { en: "belun.app", ru: "belun.app" },
        why: {
          en: "The dictionaries are up to 4 MB, so they are loaded only when needed. The check itself runs on your device.",
          ru: "Словари занимают до 4 МБ, поэтому загружаются только по необходимости. Сама проверка идёт на вашем устройстве.",
        },
        kept: downloadKept,
      },
      {
        slug: "word-counter",
        sent: {
          en: "Only when you merge word forms: a request for the dictionary of the page's language, once.",
          ru: "Только при объединении форм слова: запрос словаря языка страницы, один раз.",
        },
        to: { en: "belun.app", ru: "belun.app" },
        why: {
          en: "The dictionary is up to 4 MB, so it is loaded only for that option. The counting runs on your device.",
          ru: "Словарь занимает до 4 МБ, поэтому загружается только для этой настройки. Подсчёт идёт на вашем устройстве.",
        },
        kept: downloadKept,
      },
      {
        slug: "word-cloud-generator",
        sent: {
          en: "Only when Russian word forms are merged: a request for the Russian dictionary, once.",
          ru: "Только при объединении форм русских слов: запрос русского словаря, один раз.",
        },
        to: { en: "belun.app", ru: "belun.app" },
        why: {
          en: "The dictionary is about 3.5 MB, so it is loaded only for that option. The cloud is drawn on your device.",
          ru: "Словарь занимает около 3,5 МБ, поэтому загружается только для этой настройки. Облако рисуется на вашем устройстве.",
        },
        kept: downloadKept,
      },
      {
        slug: "word-to-pdf-converter",
        sent: {
          en: "Requests for the font files the document's text needs.",
          ru: "Запросы файлов шрифтов, которые нужны тексту документа.",
        },
        to: { en: "belun.app", ru: "belun.app" },
        why: {
          en: "Fonts are embedded in the PDF and are loaded only when a document uses them. The conversion runs on your device.",
          ru: "Шрифты встраиваются в PDF и загружаются, только когда документ их использует. Конвертация идёт на вашем устройстве.",
        },
        kept: downloadKept,
      },
      {
        slug: "what-is-my-user-agent",
        sent: {
          en: "When you open the check panel: an ordinary request to belun.app/cdn-cgi/trace, which Cloudflare answers with the User-Agent header and the IP address it received. The page shows the User-Agent from that answer.",
          ru: "Когда вы открываете блок проверки: обычный запрос к belun.app/cdn-cgi/trace, на который Cloudflare отвечает полученными заголовком User-Agent и IP-адресом. Страница показывает User-Agent из этого ответа.",
        },
        to: { en: "belun.app (answered by Cloudflare)", ru: "belun.app (отвечает Cloudflare)" },
        why: {
          en: "A page can read the browser's own value, but only a server sees the header that was actually sent.",
          ru: "Страница может прочитать значение самого браузера, но заголовок, который реально ушёл, видит только сервер.",
        },
        kept: downloadKept,
      },
    ],
  },
];

/** Every slug the page covers, for scripts/check-processing.mjs. */
export const offDeviceSlugs = offDeviceGroups.flatMap((g) => g.tools.map((t) => t.slug));
