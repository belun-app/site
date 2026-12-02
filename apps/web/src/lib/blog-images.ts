import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Hero image of a blog post, in the shape the `sitemap` package expects for an
 * `<image:image>` entry nested under the page `<url>` that displays it.
 */
export interface HeroImage {
  url: string;
  title: string;
  caption: string;
}

const LANGS = ["en", "ru"] as const;

/** Build runs with cwd at `apps/web`; a repo-root invocation is tolerated too. */
function blogDir(): string {
  for (const candidate of ["src/content/blog", "apps/web/src/content/blog"]) {
    const dir = resolve(process.cwd(), candidate);
    if (existsSync(dir)) return dir;
  }
  throw new Error(`Blog content directory not found from ${process.cwd()}`);
}

function frontmatter(raw: string): string | undefined {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  return match?.[1];
}

function field(block: string, key: string): string | undefined {
  for (const line of block.split(/\r?\n/)) {
    if (!line.startsWith(`${key}:`)) continue;
    let value = line.slice(key.length + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/\\"/g, '"');
    }
    return value || undefined;
  }
  return undefined;
}

/** The site's `public/` folder, next to `src/`. */
function publicDir(): string {
  return resolve(blogDir(), "..", "..", "..", "public");
}

/**
 * True when a site path such as `/images/blog/x.avif` is a file in `public/`. A checkout
 * may lack some images (the blog photos are not in the public repository); a page then
 * shows no hero, and the sitemap lists none.
 */
export function publicFileExists(urlPath: string): boolean {
  return existsSync(join(publicDir(), urlPath.replace(/^\/+/, "")));
}

/**
 * Map of blog page URL -> its hero image, read straight from the markdown
 * frontmatter. Used by the sitemap `serialize` hook: without it Google only ever
 * discovers the heroes as `<picture>` sources, which it crawls and never indexes.
 */
export function blogHeroImages(site: string): Map<string, HeroImage> {
  const root = blogDir();
  const images = new Map<string, HeroImage>();

  for (const lang of LANGS) {
    const dir = join(root, lang);
    if (!existsSync(dir)) continue;

    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;

      const block = frontmatter(readFileSync(join(dir, file), "utf8"));
      if (!block) continue;

      // The `<img src>` is the WebP; the AVIF is only a `<picture>` source, so it
      // is not the image Google can index for the page.
      const image = field(block, "imageWebp") ?? field(block, "image");
      if (!image || !publicFileExists(image)) continue;

      const slug = file.slice(0, -3);
      const title = field(block, "title") ?? slug;
      const path = lang === "en" ? `/blog/${slug}/` : `/${lang}/blog/${slug}/`;

      images.set(new URL(path, site).href, {
        url: new URL(image, site).href,
        title,
        caption: field(block, "imageAlt") ?? title,
      });
    }
  }

  return images;
}
