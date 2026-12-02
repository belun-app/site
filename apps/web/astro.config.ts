import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";
import { writeServiceWorker } from "./scripts/build-sw.mjs";
import { noindexPaths } from "./src/data/noindex";
import { blogHeroImages } from "./src/lib/blog-images";
import { pageLastmod } from "./src/lib/lastmod";

const SITE = "https://belun.app";

// Hero images keyed by the page that displays them, so the sitemap can carry an
// <image:image> entry per blog URL instead of leaving the heroes to be found only
// as <picture> sources.
const heroImages = blogHeroImages(SITE);

/**
 * Optional folder for the pages of tools that are not published yet:
 * src/staged-pages/{category}/{slug}.astro and src/staged-pages/ru/…, the same depth
 * as src/pages/, so their relative imports are identical. Its routes are injected only
 * when BELUN_INCLUDE_STAGED=1; a normal build never emits them, so they are not
 * deployed and not in the sitemap. Without the folder this integration does nothing.
 */
function stagedPages(): AstroIntegration {
  return {
    name: "belun-staged-pages",
    hooks: {
      "astro:config:setup": ({ injectRoute, logger }) => {
        if (process.env.BELUN_INCLUDE_STAGED !== "1") return;
        const root = fileURLToPath(new URL("./src/staged-pages/", import.meta.url));
        const walk = (dir: string): string[] => {
          let out: string[] = [];
          let entries: string[] = [];
          try {
            entries = readdirSync(dir);
          } catch {
            return out;
          }
          for (const e of entries) {
            const full = join(dir, e);
            if (statSync(full).isDirectory()) out = out.concat(walk(full));
            else if (e.endsWith(".astro")) out.push(full);
          }
          return out;
        };
        for (const file of walk(root)) {
          const rel = relative(root, file).split("\\").join("/");
          const pattern = `/${rel.replace(/\.astro$/, "")}`;
          injectRoute({ pattern, entrypoint: `./src/staged-pages/${rel}` });
          logger.info(`staged page included: ${pattern}/`);
        }
      },
    },
  };
}

/**
 * The service worker (src/sw/) is not a Vite entry: it must live at /sw.js, unhashed,
 * as one classic script. It is assembled after the pages are written, because its
 * version is a hash of the built offline pages (scripts/build-sw.mjs).
 */
function serviceWorker(): AstroIntegration {
  return {
    name: "belun-service-worker",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        logger.info(`sw.js written, shell ${writeServiceWorker(fileURLToPath(dir))}`);
      },
    },
  };
}

export default defineConfig({
  site: SITE,
  output: "static",
  // By default Astro 7 compresses HTML "as JSX" and drops the spaces between inline
  // elements, so words in the text run together. This keeps the HTML mode.
  compressHTML: true,
  trailingSlash: "always",
  i18n: {
    defaultLocale: "en",
    locales: ["en", "ru"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    stagedPages(),
    serviceWorker(),
    sitemap({
      // Legal pages, the blog indexes, the offline pages of the service worker and the
      // embed widgets (/embed/…, /ru/embed/…)
      // are noindex; a sitemap should list only pages meant for the index. Only the
      // site-level pages: an extension's own privacy policy (/extensions/…/privacy/) is indexed.
      filter: (page) =>
        !/^\/(ru\/)?(privacy|terms|blog|offline)\/$/.test(new URL(page).pathname) &&
        !/^\/(ru\/)?embed\//.test(new URL(page).pathname) &&
        !noindexPaths.has(new URL(page).pathname),
      i18n: {
        defaultLocale: "en",
        // Same codes as the <link rel="alternate" hreflang> tags in <head>: plain
        // language, no region. The RU audience is RU/UA/BY/KZ, so `ru-RU` was wrong.
        locales: {
          en: "en",
          ru: "ru",
        },
      },
      serialize(item) {
        const out = { ...item };
        // A blog article that exists in one language only gets self + x-default,
        // matching the <head> of layouts/BlogPost.astro.
        if (!out.links?.length && /\/blog\/[^/]+\/$/.test(out.url)) {
          const lang = out.url.includes("/ru/blog/") ? "ru" : "en";
          out.links = [
            { lang, url: out.url },
            { lang: "x-default", url: out.url },
          ];
        }
        // x-default → the EN version, matching <head>.
        const en = out.links?.find((l) => l.lang === "en");
        if (out.links && en && !out.links.some((l) => l.lang === "x-default")) {
          out.links = [...out.links, { lang: "x-default", url: en.url }];
        }
        const lastmod = pageLastmod(out.url);
        if (lastmod) out.lastmod = lastmod;
        const hero = heroImages.get(out.url);
        // `img` is supported by the underlying `sitemap` package; @astrojs/sitemap
        // just narrows it out of its public SitemapItem type.
        return hero ? ({ ...out, img: [hero] } as typeof item) : out;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      minify: "esbuild",
    },
  },
});
