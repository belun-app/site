# belun.app

[![CI](https://github.com/belun-app/site/actions/workflows/ci.yml/badge.svg)](https://github.com/belun-app/site/actions/workflows/ci.yml)

The source of [belun.app](https://belun.app/): free online tools that work on your files and
text in the browser, without uploading them: 166 tools (PDF, images, text, developer, math
and converters, SEO, audio and video, device tests), each with an English page and a Russian
one under `/ru/`. The tools need no account.

This repository holds the website: the Astro pages, the browser code of every tool, the
engines the tools compute with, and the checks the build runs.

## What runs where

Almost every tool runs entirely in your browser. The page loads once, and the file or text you
give it is read and processed by JavaScript on your device; nothing of it is sent anywhere.

A few tools need the network, and each of their pages says so next to the tool:

- **The belun.app API**, three tools: the grammar checker (the text you check), DNS lookup (the
  domain and record type) and the webhook tester (the bins it creates), plus the "Report a
  problem" form. The server is open source too:
  [github.com/belun-app/api](https://github.com/belun-app/api). It keeps no request log.
- **Third-party services**: the IP address tools (a geo-IP service), the currency converter (a
  rate table), the YouTube thumbnail downloader (YouTube's image server), OCR (the Tesseract.js
  engine and language data, from jsDelivr), and speech recognition and network voices (the
  browser vendor's speech service).
- **belun.app itself**: dictionaries for the spell checker and word forms, and fonts for Word
  to PDF, downloaded only when a tool needs them; and the user-agent tool's check panel, which
  requests `belun.app/cdn-cgi/trace`, where Cloudflare echoes the User-Agent header and IP
  address the request arrived with.

The full, per-tool list of what leaves the device, to whom and why is the page
[What is sent to the server](https://belun.app/privacy/server/); its source is
[`apps/web/src/data/off-device.ts`](apps/web/src/data/off-device.ts), and the one-line note
on every tool page comes from
[`apps/web/src/data/tool-processing.ts`](apps/web/src/data/tool-processing.ts).

Offline use: a service worker (`apps/web/src/sw/`, assembled into `dist/sw.js` by
`apps/web/scripts/build-sw.mjs`) keeps a copy of each page you open and of the scripts and
files it loads, so the page works offline later. It stores GET
responses of the site itself (and pinned CDN files such as the OCR engine), never what you put
into a tool, and it does not touch API requests or other sites. `src/sw/switch.json` turns it
off for every visitor.

Analytics: Google Tag Manager (GA4) and Yandex Metrica load only after a visitor accepts the
cookie banner; Cloudflare Web Analytics counts page views without cookies on every page. None
of them runs on the embeddable widgets, and none receives the files or text you use in a tool.

## Check for yourself that files are not uploaded

1. Open the browser's developer tools on a tool page, choose the **Network** tab and clear it.
   Use the tool with a file. The requests you see are the page's own scripts and, after consent,
   analytics; none of them carries your file.
2. Load a tool page, then go offline (the **Offline** option in the Network tab, or airplane
   mode). The local tools keep working.
3. Read the code. A tool's browser code is in `apps/web/src/tools/<slug>/`, its engine in
   `packages/tool-engines/src/<category>/<slug>.ts`, and its page in
   `apps/web/src/pages/<category>/<slug>.astro`. `pnpm check:processing` scans the code of
   every tool for network use (`fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, injected
   scripts, CDN addresses, browser speech services) and fails when a tool whose page says
   "locally" uses the network, or when a tool that uses it is missing from the list above.

## Repository layout

| Path | What |
| --- | --- |
| `apps/web` | The site: Astro pages (`src/pages`), layouts and components, the browser code of each tool (`src/tools/<slug>/mount.ts`), catalog data (`src/data`), blog articles (`src/content/blog`), static files (`public`), and the checks of the built site (`scripts`) |
| `packages/tool-engines` | The logic of the tools as plain TypeScript: PDF reader and writer, ZIP, EXIF removal, calculators, converters, text and developer utilities, with their tests |
| `packages/seo` | Canonical URLs and structured data shared by the pages |
| `scripts/tests` | Unit tests of site code: consent and analytics loading, response headers, the embed snippet, the build checks |

`packages/tool-engines` is also published on its own as
[`@belun-app/tool-engines`](https://www.npmjs.com/package/@belun-app/tool-engines); its
canonical repository is [github.com/belun-app/tool-engines](https://github.com/belun-app/tool-engines).
The copy here is the workspace package the site builds from, including a few modules that are
UI glue rather than engines and are left out of the npm package.

## Build, run and test

Requirements: Node.js 22.13 or newer and pnpm 9 (`corepack enable` sets up the version named in
`package.json`).

```sh
pnpm install
pnpm dev               # http://localhost:4321
pnpm lint              # Biome: lint and formatting
pnpm test              # engine tests (Vitest) and site tests (node --test)
pnpm check:processing  # every tool's network note matches its code
pnpm build             # static site in apps/web/dist, then the build's own checks
pnpm preview           # serve the built site
```

`pnpm build` runs `astro build` and then checks the output: no developer comments left in the
HTML, no invented first-person experience in the text, no boilerplate template text on tool
pages, and the right API address with no call to `localhost`. `pnpm check:built` runs the
structured-data, sitemap and meta-length checks over `apps/web/dist` (after `pnpm build`;
sitemap dates come from the git history).

The three API tools call `https://api.belun.app` from a production build and
`http://localhost:3001` from `pnpm dev`; run the [API server](https://github.com/belun-app/api)
locally to use them in development.

The hero images of the blog articles are third-party stock photos that are not ours to
relicense, so they are not included. A build without them shows the articles without a hero
image and leaves them out of the page metadata and the sitemap.

## Forks and self-hosted copies

- **Remove or replace the analytics IDs.** The Google Tag Manager container, the Yandex Metrica
  counter and the Cloudflare Web Analytics token of belun.app are in
  [`apps/web/src/data/site-config.ts`](apps/web/src/data/site-config.ts). Left as they are,
  the page views of your visitors go to belun.app's analytics accounts. Set a value to `null`
  to turn that service off, or put in your own.
- **Use your own name and marks.** See [CONTENT-LICENSE.md](CONTENT-LICENSE.md).
- **Use your own API**, or none: the three API tools call `https://api.belun.app`
  (`apps/web/src/lib/api-base.ts`).

## Project status

Maintained by one person. Issues are welcome: bugs, wrong results, privacy questions, and
places where a page says something that is not true. Pull requests by prior discussion: please
open an issue first. See [CONTRIBUTING.md](CONTRIBUTING.md), and
[SECURITY.md](SECURITY.md) for vulnerabilities.

## Licence

The MIT licence in [LICENSE](LICENSE) covers the source code only. In full:

- **Code**: [MIT](LICENSE), © 2026 Dmitriy Semenkevich.
- **Content**: page texts, blog articles, the prose strings of the pages and our own images are
  licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit
  "belun.app (https://belun.app/)" with a link to the page you used. See
  [CONTENT-LICENSE.md](CONTENT-LICENSE.md).
- **Name and logo**: the name "belun" / "belun.app", the logo, the favicon and app icons, and
  the Belun figure are not licensed for reuse. A fork must use its own name and marks and must
  not present itself as belun.app.
- **Third-party files** (dictionaries, fonts, font metrics and other data) keep their own
  licences; see [THIRD_PARTY.md](THIRD_PARTY.md).
