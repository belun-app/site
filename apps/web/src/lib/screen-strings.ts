import type {
  NativeCheck,
  OsCode,
  Tier,
} from "@belun/tool-engines/utility/what-is-my-screen-resolution";

/** Sentences the screen-resolution widget builds from readings, EN and RU. */
export interface ScreenStrings {
  landscape: string;
  portrait: string;
  square: string;
  density: Record<string, string>;
  bit: string;
  megapixels: string;
  about: (size: string) => string;
  verdict: (ratio: string, orientation: string, tiers: Tier[], percent: string) => string;
  scale: (percent: string) => string;
  scaleZoom: (scale: string, zoom: string) => string;
  scaleFirefox: (percent: string) => string;
  zoomNote: (zoom: string) => string;
  hiddenNote: string;
  unmaskedNote: (reported: string, real: string) => string;
  fixedSizeNote: (reported: string) => string;
  breakpoints: (tailwind: string, bootstrap: string) => string;
  gamut: Record<"srgb" | "p3" | "rec2020", string>;
  hdr: string;
  sdr: string;
  touch: (points: number) => string;
  noTouch: string;
  measuring: string;
  hz: (n: string) => string;
  noHz: string;
  device: (names: string, inches: string, ppi: string) => string;
  deviceOr: string;
  displayZoom: string;
  panelNote: (panel: string) => string;
  macScaled: (drawn: string, panel: string) => string;
  macMonitor: (drawn: string) => string;
  badDiagonal: string;
  size: (s: {
    ppi: string;
    cm: string;
    inch: string;
    pitch: string;
    sharp: string;
  }) => string;
  measured: (inches: string, cm: string, marketed: string) => string;
  cardMm: (value: string, edge: "long" | "short") => string;
  native: (check: NativeCheck, spec: string, current: string) => string;
  fix: Record<"windows" | "macos" | "other", string>;
  monitor: (n: number) => string;
  tags: { current: string; primary: string; internal: string; external: string };
  monitorLine: (real: string, name: string, scale: string, css: string) => string;
  monitorsDenied: string;
  monitorsOne: string;
  yours: string;
  date: string;
}

/** Which of the "where to change it" texts fits the visitor's system. */
export const fixKey = (os: OsCode): "windows" | "macos" | "other" =>
  os === "windows" || os === "macos" ? os : "other";

/** The largest of the four sizes the screen reaches. */
const topTier = (tiers: Tier[]): Tier | undefined => tiers.filter((t) => t.meets).pop();

/** Model lists carry a few English words; Russian pages spell them out. */
export function localModels(models: string, lang: "en" | "ru"): string {
  if (lang === "en") return models;
  return models
    .replace("2nd, 3rd gen", "2-го и 3-го поколения")
    .replace("6th, 7th gen", "6-го и 7-го поколения")
    .replace("7th, 8th, 9th gen", "7–9-го поколения")
    .replace("10th, 11th gen", "10-го и 11-го поколения")
    .replace("5th gen", "5-го поколения")
    .replace("6th gen", "6-го поколения")
    .replace("3rd gen", "3-го поколения")
    .replace("2018 to 2022", "2018–2022")
    .replace("M4 and later", "M4 и новее")
    .replace("M2 and later", "M2 и новее")
    .replace("outer screen", "внешний экран")
    .replace("inner screen", "внутренний экран")
    .replace("10.9 and 11 inch", "10,9 и 11″")
    .replace("12.9 inch", "12,9″")
    .replace(/(\d+) inch/g, "$1″");
}

export const SCREEN_STRINGS: Record<"en" | "ru", ScreenStrings> = {
  en: {
    landscape: "Landscape",
    portrait: "Portrait",
    square: "Square",
    density: {
      standard: "Standard (1×)",
      hidpi: "HiDPI (1.25–1.99×)",
      retina: "Retina / HiDPI (2×)",
      "super-retina": "Super Retina (3×+)",
    },
    bit: "-bit",
    megapixels: "MP",
    about: (size) => `about ${size}`,
    verdict: (ratio, orientation, tiers, percent) => {
      const top = topTier(tiers);
      const shape = `${ratio}, ${orientation.toLowerCase()}.`;
      if (!top) return `${shape} Below 720p: ${percent}% of the pixels of 4K.`;
      if (top.id === "4K") return `${shape} That is 4K or better.`;
      return `${shape} Enough pixels for ${top.id}, and ${percent}% of the pixels of 4K.`;
    },
    scale: (p) => `System scale ${p}%`,
    scaleZoom: (s, z) => `System scale ${s}% × page zoom ${z}%`,
    scaleFirefox: (p) => `System scale and page zoom together: ${p}%`,
    zoomNote: (z) =>
      `Page zoom looks like ${z}%. It is already taken out of the resolution above; the viewport and pixel ratio below include it. Ctrl+0 (Cmd+0 on a Mac) resets it.`,
    hiddenNote:
      "The reported screen is exactly as big as this window. Safari private windows, Tor Browser and Firefox with resistFingerprinting hide the real screen this way, so check in a normal window.",
    unmaskedNote: (reported, real) =>
      `Safari reported ${reported}, one of four fixed sizes it gives out in private tabs. The page is laid out for a ${real} screen, so that is what you see above.`,
    fixedSizeNote: (reported) =>
      `Safari gives out ${reported} as a fixed size in private tabs, so this may not be your screen. Hold the phone upright at 100% page zoom, or open this page in a normal tab.`,
    breakpoints: (t, b) => `Tailwind ${t || "below sm"}, Bootstrap ${b || "xs"}`,
    gamut: { srgb: "sRGB", p3: "Display P3", rec2020: "Rec. 2020" },
    hdr: "HDR on",
    sdr: "HDR off",
    touch: (n) => `Yes, ${n} ${n === 1 ? "finger" : "fingers"} at once`,
    noTouch: "No",
    measuring: "Measuring…",
    hz: (n) => `${n} Hz`,
    noHz: "Could not measure",
    device: (names, inches, ppi) => `${names}: ${inches} inches, ${ppi} PPI`,
    deviceOr: " or ",
    displayZoom: "a larger iPhone with Display Zoom set to Larger Text",
    panelNote: (panel) => `panel ${panel}`,
    macScaled: (drawn, panel) =>
      `macOS draws ${drawn} and shrinks the picture to the panel. Built-in panel of this shape: ${panel}.`,
    macMonitor: (drawn) =>
      `${drawn} is what macOS draws. A monitor can have a different panel: 4K set to "looks like 2560 × 1440" reports 5120 × 2880. Its specification has the true figure.`,
    badDiagonal: "Enter the diagonal in inches, for example 15.6 or 27.",
    size: (s) =>
      `${s.ppi} PPI. The picture is ${s.cm} cm (${s.inch} in). One pixel is ${s.pitch} mm, too small to see from ${s.sharp} cm.`,
    measured: (inches, cm, marketed) =>
      marketed
        ? `Measured: about ${inches} inches (${cm} cm) corner to corner, most likely sold as ${marketed}″.`
        : `Measured: about ${inches} inches (${cm} cm) corner to corner.`,
    cardMm: (v, edge) => `Drawn card: ${v} px along its ${edge} edge`,
    native: (c, spec, current) => {
      if (c.state === "native") return `Native: the screen runs at its full ${spec}.`;
      if (c.state === "below")
        return `Below native: ${current} is ${c.percent}% of the pixels of ${spec}, so the monitor stretches the picture and text looks soft.`;
      if (c.state === "above")
        return `Above the specification: ${current} is drawn and shrunk to ${spec}, or another size was picked from the list.`;
      return `Different proportions: ${current} on a ${spec} panel is stretched or gets black bars, and uses ${c.percent}% of its pixels.`;
    },
    fix: {
      windows:
        "Settings → System → Display → Display resolution, pick the entry marked (Recommended).",
      macos:
        "System Settings → Displays, pick Default. For the full list Control-click the thumbnails, choose Show List and turn on Show all resolutions.",
      other:
        "Open the display settings of your system and pick the largest resolution in the list.",
    },
    monitor: (n) => `Monitor ${n}`,
    tags: { current: "this window", primary: "main", internal: "built-in", external: "external" },
    monitorLine: (real, name, scale, css) =>
      `${real}${name ? ` · ${name}` : ""} · scale ${scale}% · ${css} CSS px`,
    monitorsDenied:
      "The browser did not give access to the list of monitors. Allow it in the site settings (the icon left of the address), or drag this window to each monitor: the numbers above follow it.",
    monitorsOne:
      "The browser sees one monitor. A second one in mirror mode counts as the same screen.",
    yours: "your screen",
    date: "Date",
  },
  ru: {
    landscape: "Альбомная",
    portrait: "Книжная",
    square: "Квадратная",
    density: {
      standard: "обычная плотность (1×)",
      hidpi: "повышенная плотность (1,25–1,99×)",
      retina: "высокая плотность (2×)",
      "super-retina": "сверхвысокая плотность (3× и выше)",
    },
    bit: " бит",
    megapixels: "Мп",
    about: (size) => `около ${size}`,
    verdict: (ratio, orientation, tiers, percent) => {
      const top = topTier(tiers);
      const shape = `${ratio}, ориентация ${orientation.toLowerCase()}.`;
      if (!top) return `${shape} Меньше 720p: ${percent} % пикселей 4K.`;
      if (top.id === "4K") return `${shape} Это 4K или больше.`;
      return `${shape} Пикселей хватает для ${top.id}, это ${percent} % от 4K.`;
    },
    scale: (p) => `Масштаб системы ${p} %`,
    scaleZoom: (s, z) => `Масштаб системы ${s} % × масштаб страницы ${z} %`,
    scaleFirefox: (p) => `Масштаб системы вместе с масштабом страницы: ${p} %`,
    zoomNote: (z) =>
      `Масштаб страницы около ${z} %. На разрешение выше он уже не влияет, а в размере окна и плотности пикселей ниже остался. Сбросить: Ctrl+0 (Cmd+0 на Mac).`,
    hiddenNote:
      "Экран, о котором сообщает браузер, точно совпадает с этим окном. Так настоящий размер прячут приватные окна Safari, Tor Browser и Firefox с resistFingerprinting. Проверьте в обычном окне.",
    unmaskedNote: (reported, real) =>
      `Safari сообщил ${reported}: это один из четырёх постоянных размеров, которые он отдаёт в приватных вкладках. Страница свёрстана под экран ${real}, его вы и видите выше.`,
    fixedSizeNote: (reported) =>
      `${reported} — один из постоянных размеров, которые Safari отдаёт в приватных вкладках, у вас экран может быть другим. Держите телефон вертикально при масштабе страницы 100 % или откройте страницу в обычной вкладке.`,
    breakpoints: (t, b) => `Tailwind ${t || "ниже sm"}, Bootstrap ${b || "xs"}`,
    gamut: { srgb: "sRGB", p3: "Display P3", rec2020: "Rec. 2020" },
    hdr: "HDR включён",
    sdr: "HDR выключен",
    touch: (n) => `Да, касаний сразу: ${n}`,
    noTouch: "Нет",
    measuring: "Измеряем…",
    hz: (n) => `${n} Гц`,
    noHz: "Не удалось измерить",
    device: (names, inches, ppi) => `${names}: ${inches}″, ${ppi} PPI`,
    deviceOr: " или ",
    displayZoom: "iPhone большего размера с увеличенной картинкой (настройка «Масштаб»)",
    panelNote: (panel) => `матрица ${panel}`,
    macScaled: (drawn, panel) =>
      `macOS рисует ${drawn} и сжимает картинку под матрицу. Встроенная матрица такой формы: ${panel}.`,
    macMonitor: (drawn) =>
      `${drawn} — столько рисует macOS. Матрица монитора может быть другой: 4K в режиме «как 2560 × 1440» сообщает 5120 × 2880. Точное число — в его характеристиках.`,
    badDiagonal: "Введите диагональ в дюймах, например 15,6 или 27.",
    size: (s) =>
      `${s.ppi} PPI. Размер картинки ${s.cm} см (${s.inch}″). Один пиксель ${s.pitch} мм, с ${s.sharp} см глаз его уже не различит.`,
    measured: (inches, cm, marketed) =>
      marketed
        ? `Измерено: около ${inches}″ (${cm} см) по диагонали, скорее всего продаётся как ${marketed}″.`
        : `Измерено: около ${inches}″ (${cm} см) по диагонали.`,
    cardMm: (v, edge) =>
      `Нарисованная карта: ${v} px по ${edge === "long" ? "длинной" : "короткой"} стороне`,
    native: (c, spec, current) => {
      if (c.state === "native") return `Родное: экран работает в полном разрешении ${spec}.`;
      if (c.state === "below")
        return `Ниже родного: ${current} — это ${c.percent} % пикселей от ${spec}, монитор растягивает картинку, и текст мылит.`;
      if (c.state === "above")
        return `Больше, чем в характеристиках: система рисует ${current} и сжимает до ${spec}, или из списка выбран не тот размер.`;
      return `Другие пропорции: ${current} на матрице ${spec} растягивается или получает чёрные полосы и занимает ${c.percent} % её пикселей.`;
    },
    fix: {
      windows:
        "Параметры → Система → Дисплей → Разрешение экрана, выберите строку с пометкой «рекомендуется».",
      macos:
        "Системные настройки → Дисплеи, выберите вариант по умолчанию. Полный список: щёлкните по миниатюрам с клавишей Control, «Показать список», затем включите «Показать все разрешения».",
      other: "Откройте настройки экрана в системе и выберите наибольшее разрешение из списка.",
    },
    monitor: (n) => `Монитор ${n}`,
    tags: {
      current: "это окно",
      primary: "основной",
      internal: "встроенный",
      external: "внешний",
    },
    monitorLine: (real, name, scale, css) =>
      `${real}${name ? ` · ${name}` : ""} · масштаб ${scale} % · ${css} CSS-пикселей`,
    monitorsDenied:
      "Браузер не дал доступа к списку мониторов. Разрешите его в настройках сайта (значок слева от адреса) или перетащите окно на каждый монитор: числа выше обновятся.",
    monitorsOne: "Браузер видит один монитор. Второй в режиме повтора считается тем же экраном.",
    yours: "ваш экран",
    date: "Дата",
  },
};
