import { type Tool, categories, categoriesRu } from "./categories";

/**
 * Tools catalogued in one category that a visitor of another hub is looking
 * for: the PDF merger sits under `file` and image-to-PDF under `convert`, but
 * both belong on the PDF hub too. Each hub lists them below its own tools, so
 * every hub links to every tool of its topic regardless of where it is filed.
 */
const crossLinks: Record<string, { category: string; slug: string }[]> = {
  pdf: [
    { category: "file", slug: "pdf-merger" },
    { category: "convert", slug: "image-to-pdf" },
    { category: "file", slug: "invoice-generator" },
  ],
  file: [
    { category: "pdf", slug: "compress-pdf" },
    { category: "pdf", slug: "pdf-splitter" },
    { category: "pdf", slug: "word-to-pdf-converter" },
    { category: "convert", slug: "image-to-pdf" },
  ],
  image: [
    { category: "convert", slug: "image-to-pdf" },
    { category: "convert", slug: "svg-to-png-converter" },
    { category: "convert", slug: "base64-to-image" },
    { category: "dev", slug: "image-to-base64" },
    { category: "dev", slug: "favicon-generator" },
    { category: "pdf", slug: "pdf-to-jpg-converter" },
  ],
  convert: [
    { category: "image", slug: "image-converter" },
    { category: "image", slug: "heic-to-jpg-converter" },
    { category: "pdf", slug: "pdf-to-word-converter" },
    { category: "pdf", slug: "word-to-pdf-converter" },
    { category: "pdf", slug: "pdf-to-jpg-converter" },
    { category: "dev", slug: "color-converter" },
    { category: "dev", slug: "number-base-converter" },
    { category: "dev", slug: "timestamp-converter" },
    { category: "dev", slug: "px-to-rem-converter" },
    { category: "dev", slug: "text-to-binary" },
    { category: "dev", slug: "text-to-hex-converter" },
    { category: "text", slug: "text-case-converter" },
    { category: "text", slug: "markdown-to-html" },
    { category: "utility", slug: "timezone-converter" },
  ],
  text: [
    { category: "seo", slug: "keyword-density-checker" },
    { category: "utility", slug: "word-cloud-generator" },
    { category: "utility", slug: "typing-speed-test" },
    { category: "utility", slug: "text-to-speech" },
    { category: "utility", slug: "speech-to-text" },
    { category: "convert", slug: "number-to-words-converter" },
    { category: "convert", slug: "morse-code-translator" },
    { category: "convert", slug: "url-slug-generator" },
    { category: "dev", slug: "text-encryption" },
  ],
  dev: [
    { category: "convert", slug: "json-to-csv-converter" },
    { category: "convert", slug: "csv-to-json-converter" },
    { category: "convert", slug: "json-to-yaml-converter" },
    { category: "convert", slug: "html-to-markdown" },
    { category: "convert", slug: "base64-to-image" },
    { category: "seo", slug: "robots-txt-generator" },
  ],
  math: [
    { category: "convert", slug: "unit-converter" },
    { category: "convert", slug: "currency-converter" },
    { category: "convert", slug: "roman-numeral-converter" },
    { category: "dev", slug: "number-base-converter" },
  ],
  seo: [
    { category: "convert", slug: "url-slug-generator" },
    { category: "text", slug: "character-counter" },
    { category: "text", slug: "readability-checker" },
    { category: "dev", slug: "favicon-generator" },
  ],
  system: [
    { category: "utility", slug: "what-is-my-screen-resolution" },
    { category: "utility", slug: "what-is-my-user-agent" },
    { category: "utility", slug: "click-speed-test" },
    { category: "utility", slug: "typing-speed-test" },
  ],
  media: [
    { category: "system", slug: "microphone-test" },
    { category: "system", slug: "webcam-test" },
    { category: "utility", slug: "text-to-speech" },
    { category: "utility", slug: "speech-to-text" },
  ],
  utility: [
    { category: "convert", slug: "currency-converter" },
    { category: "media", slug: "online-metronome" },
  ],
};

export interface CrossTool extends Tool {
  category: string;
}

/** Tools from other categories that belong on this hub, in the hub's language. */
export function hubCrossLinks(lang: string, hub: string): CrossTool[] {
  const cats = lang === "ru" ? categoriesRu : categories;
  return (crossLinks[hub] ?? []).flatMap(({ category, slug }) => {
    const tool = cats.find((c) => c.slug === category)?.tools.find((t) => t.slug === slug);
    if (!tool)
      throw new Error(`hub-cross-links: ${category}/${slug} is not in the ${lang} catalog`);
    return [{ ...tool, category }];
  });
}
