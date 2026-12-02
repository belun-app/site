export interface HowToStep {
  name: string;
  text: string;
}

export interface FAQItem {
  question: string;
  answer: string;
}

export interface RelatedTool {
  slug: string;
  category: string;
  name: string;
  description: string;
}

/** Site languages. Every user-facing string in structured data is localised per language. */
export type SchemaLang = "en" | "ru";

const SITE = "https://belun.app";
const BRAND = "belun.app";

const L = {
  en: {
    os: "Any (runs in a web browser)",
    orgDescription:
      "Free online tools for text, PDF, images, developers and everyday calculations. Most tools run entirely in the browser, so files and text stay on your device.",
  },
  ru: {
    os: "Любая (работает в браузере)",
    orgDescription:
      "Бесплатные онлайн-инструменты для текста, PDF, изображений, разработки и повседневных расчётов. Большинство работает прямо в браузере — файлы и текст остаются на устройстве.",
  },
} as const;

const lc = (lang: string | undefined): SchemaLang => (lang === "ru" ? "ru" : "en");

/**
 * `<title>` with the brand suffix. One rule for the whole site: ` | belun.app`
 * is appended only when the full title still fits in `max` characters (Google
 * truncates around 60). A suffix already present in `title` is stripped first,
 * so source titles may be written with or without it; a title that already
 * names the brand elsewhere gets no suffix.
 */
export function pageTitle(title: string, max = 60): string {
  const base = title.replace(/\s*\|\s*belun\.app\s*$/i, "").trim();
  if (base.toLowerCase().includes(BRAND)) return base;
  const full = `${base} | ${BRAND}`;
  return full.length <= max ? full : base;
}

/** The publisher entity referenced from every page's structured data. */
export function buildOrganizationSchema({ lang }: { lang?: string } = {}) {
  const l = lc(lang);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE}/#organization`,
    name: BRAND,
    url: `${SITE}/`,
    logo: `${SITE}/logo-512.png`,
    description: L[l].orgDescription,
    sameAs: [
      "https://github.com/belun-app",
      "https://github.com/belun-app/tool-engines",
      "https://www.npmjs.com/package/@belun-app/tool-engines",
    ],
    founder: {
      "@type": "Person",
      name: l === "ru" ? "Дмитрий Семенкевич (dimhold)" : "Dmitriy Semenkevich (dimhold)",
      url: l === "ru" ? "https://dimhold.by/ru/" : "https://dimhold.by/",
    },
  };
}

export function buildAboutPageSchema({
  name,
  description,
  url,
  lang,
  dateModified,
}: {
  name: string;
  description: string;
  url: string;
  lang?: string;
  dateModified?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name,
    description,
    url,
    inLanguage: lc(lang),
    ...(dateModified ? { dateModified } : {}),
    about: { "@id": `${SITE}/#organization` },
    isPartOf: { "@type": "WebSite", url: `${SITE}/`, name: BRAND },
  };
}

export function buildSoftwareApplicationSchema({
  name,
  description,
  url,
  lang,
  dateModified,
}: {
  name: string;
  description: string;
  url: string;
  lang?: string;
  /** ISO 8601 date of the last real content change of the page */
  dateModified?: string;
}) {
  const l = lc(lang);
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name,
    description,
    url,
    inLanguage: l,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: L[l].os,
    isAccessibleForFree: true,
    ...(dateModified ? { dateModified } : {}),
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    publisher: { "@id": `${SITE}/#organization` },
  };
}

export function buildFAQSchema({ items }: { items: FAQItem[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbSchema({
  items,
}: {
  items: Array<{ name: string; url: string }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildWebSiteSchema({
  url,
  name,
  lang,
}: {
  url: string;
  name: string;
  lang?: string;
}) {
  // The home page reads ?q= on load and runs its tool filter, so this target is real.
  const base = url.endsWith("/") ? url : `${url}/`;
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    url: base,
    name,
    ...(lang ? { inLanguage: lc(lang) } : {}),
    publisher: { "@id": `${SITE}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${base}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}
