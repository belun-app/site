import { langPath } from "@belun/seo";

/**
 * Browser extensions of belun.app (source: github.com/belun-app/extensions).
 *
 * Store links: a store URL is `null` until the extension is published there. A `null`
 * store gets no button; while every store is `null` the extension page names the stores
 * as plain text instead. Set the URL here once the listing is live; nothing else changes.
 *
 * `relatedTools`: tool pages the extension page links to. `toolNotes`: tool pages that
 * get one line under their intro pointing to the extension (layouts/ToolPage.astro).
 */

export type StoreId = "chrome" | "edge" | "firefox" | "opera";

export interface ToolNote {
  category: string;
  slug: string;
  /** One sentence; `{link}` is replaced with the extension's name as a link. */
  en: string;
  ru: string;
}

export interface BrowserExtension {
  slug: string;
  /** Product name, the same in both languages. */
  name: string;
  version: string;
  /** Short description for cards and structured data. */
  summary: { en: string; ru: string };
  source: string;
  stores: Record<StoreId, string | null>;
  /** Tool pages that do the same jobs for files on the computer; the extension page links to them. */
  relatedTools: { category: string; slug: string }[];
  toolNotes: ToolNote[];
}

/**
 * Store order on the page, and their names as each store calls itself in that language;
 * `ruIn` is the Russian name after «в» (prepositional case).
 */
export const STORES: { id: StoreId; en: string; ru: string; ruIn: string }[] = [
  {
    id: "chrome",
    en: "Chrome Web Store",
    ru: "Интернет-магазин Chrome",
    ruIn: "Интернет-магазине Chrome",
  },
  {
    id: "edge",
    en: "Edge Add-ons",
    ru: "Надстройки Microsoft Edge",
    ruIn: "Надстройках Microsoft Edge",
  },
  { id: "firefox", en: "Firefox Add-ons", ru: "Дополнения Firefox", ruIn: "Дополнениях Firefox" },
  { id: "opera", en: "Opera add-ons", ru: "Дополнения Opera", ruIn: "Дополнениях Opera" },
];

export const extensions: BrowserExtension[] = [
  {
    slug: "image-saver",
    name: "Belun Image Saver",
    version: "1.0.0",
    summary: {
      en: "Right-click an image on a web page to save it as JPG, PNG or WebP, at a smaller size or without EXIF.",
      ru: "Правый клик по картинке на странице: сохранить её как JPG, PNG или WebP, с меньшим весом или без EXIF.",
    },
    source: "https://github.com/belun-app/extensions",
    stores: {
      chrome: null,
      edge: null,
      firefox: null,
      opera: null,
    },
    relatedTools: [
      { category: "image", slug: "image-converter" },
      { category: "image", slug: "image-compressor" },
      { category: "image", slug: "exif-metadata-remover" },
      { category: "image", slug: "heic-to-jpg-converter" },
    ],
    toolNotes: [
      {
        category: "image",
        slug: "image-converter",
        en: "To save a picture from a web page in another format without downloading it first, the {link} browser extension adds Save as JPG, PNG and WebP to the right-click menu.",
        ru: "Чтобы сохранить картинку с веб-страницы сразу в другом формате, есть расширение для браузера {link}: оно добавляет в меню правой кнопки сохранение в JPG, PNG и WebP.",
      },
      {
        category: "image",
        slug: "image-compressor",
        en: "Pictures on web pages can be made smaller from the right-click menu with the {link} browser extension; it keeps the result only if the file really gets smaller.",
        ru: "Уменьшить вес картинки прямо на веб-странице можно расширением для браузера {link} из меню правой кнопки; результат сохраняется, только если файл правда стал меньше.",
      },
      {
        category: "image",
        slug: "exif-metadata-remover",
        en: "A photo on a web page can be saved without its EXIF data straight from the right-click menu with {link}, a browser extension.",
        ru: "Фото с веб-страницы можно сразу сохранить без EXIF через меню правой кнопки: для этого есть расширение для браузера {link}.",
      },
    ],
  },
];

export function extensionBySlug(slug: string): BrowserExtension {
  const ext = extensions.find((e) => e.slug === slug);
  if (!ext) throw new Error(`Unknown extension: ${slug}`);
  return ext;
}

/** Stores where the extension is published, in page order. */
export function publishedStores(ext: BrowserExtension) {
  return STORES.filter((s) => ext.stores[s.id]).map((s) => ({
    ...s,
    url: ext.stores[s.id] as string,
  }));
}

/** Stores where it is not published yet. */
export function pendingStores(ext: BrowserExtension) {
  return STORES.filter((s) => !ext.stores[s.id]);
}

/** The extension line of a tool page, if an extension does the same job. */
export function toolExtensionNote(
  lang: string,
  category: string,
  slug: string,
): { before: string; after: string; name: string; href: string } | null {
  for (const ext of extensions) {
    const note = ext.toolNotes.find((n) => n.category === category && n.slug === slug);
    if (!note) continue;
    const text = lang === "ru" ? note.ru : note.en;
    const [before, after = ""] = text.split("{link}");
    const href = langPath(lang, "extensions", ext.slug);
    return { before, after, name: ext.name, href };
  }
  return null;
}

/** schema.org SoftwareApplication of an extension page; every text in the page language. */
export function extensionSchema({
  ext,
  lang,
  url,
  description,
  dateModified,
}: {
  ext: BrowserExtension;
  lang: string;
  url: string;
  description: string;
  dateModified?: string;
}) {
  const isRu = lang === "ru";
  const stores = publishedStores(ext).map((s) => s.url);
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: isRu ? `Расширение ${ext.name}` : ext.name,
    description,
    url,
    inLanguage: isRu ? "ru" : "en",
    applicationCategory: "BrowserApplication",
    operatingSystem: isRu
      ? "Windows, macOS, Linux (в браузерах Chrome, Edge, Firefox, Opera)"
      : "Windows, macOS, Linux (in Chrome, Edge, Firefox, Opera)",
    softwareVersion: ext.version,
    image: `https://belun.app/images/extensions/${ext.slug}/logo-128.png`,
    license: "https://opensource.org/licenses/MIT",
    isAccessibleForFree: true,
    ...(dateModified ? { dateModified } : {}),
    // An offer only once there is somewhere to get it.
    ...(stores.length
      ? { downloadUrl: stores, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }
      : {}),
    publisher: { "@id": "https://belun.app/#organization" },
  };
}
