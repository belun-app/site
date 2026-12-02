# Third-party material

The code of this repository is MIT and its content CC BY 4.0 (see [LICENSE](LICENSE) and
[CONTENT-LICENSE.md](CONTENT-LICENSE.md)). The files below come from third parties and keep
their own licences.

## Files in this repository

| Path | What | Source | Licence |
| --- | --- | --- | --- |
| `apps/web/public/dict/en.aff.txt`, `en.dic.txt` | en_US Hunspell dictionary, unmodified (renamed to `.txt`) | SCOWL 2020.12.07 (size 60), <http://wordlist.aspell.net/>, via the npm package `dictionary-en@4.0.0` | MIT AND BSD, [`LICENSE-en.txt`](apps/web/public/dict/LICENSE-en.txt) |
| `apps/web/public/dict/ru.aff.txt`, `ru.dic.txt` | ru_RU Hunspell dictionary, unmodified (renamed to `.txt`) | © 1997–2008 Alexander I. Lebedev, LibreOffice dictionaries, via the npm package `dictionary-ru@3.0.0` | BSD-3-Clause, [`LICENSE-ru.txt`](apps/web/public/dict/LICENSE-ru.txt) |
| `apps/web/public/dict/en.freq.txt`, `ru.freq.txt` | Word-frequency bands of the dictionary words, computed from text corpora (no corpus text is included) | Tatoeba sentences, <https://tatoeba.org/>; Leipzig Corpora Collection 2020 news corpora, <https://wortschatz-leipzig.de/> | Tatoeba: CC BY 2.0 FR; Leipzig: CC BY. Attribution in [`SOURCES.txt`](apps/web/public/dict/SOURCES.txt) |
| `apps/web/src/tools/word-to-pdf-converter/fonts/*.ttf` | Subsets of Tinos, Arimo, Carlito and Cousine, renamed "Belun Serif", "Belun Sans", "Belun Humanist" and "Belun Mono" as the licence requires for modified fonts | <https://github.com/googlefonts/tinos>, `/arimo`, `/carlito`, `/cousine` | SIL Open Font License 1.1, [`OFL.txt`](apps/web/src/tools/word-to-pdf-converter/fonts/OFL.txt) |
| `packages/tool-engines/src` | Glyphs of the FIGlet `standard` font; Adobe Core 14 AFM advance widths; Adobe Glyph List names; Liberation Sans advance widths; Unicode emoji sequences and CLDR names | see the notices | BSD-3-Clause, Adobe AFM notice, BSD-3-Clause, SIL OFL 1.1, Unicode License v3: full texts in [`packages/tool-engines/THIRD_PARTY_NOTICES.md`](packages/tool-engines/THIRD_PARTY_NOTICES.md) |
| `apps/web/src/lib/screen-tables.ts` (and the screen-resolution pages that print it) | Shares of screen resolutions, worldwide, October 2026 | StatCounter Global Stats, <https://gs.statcounter.com/screen-resolution-stats> | CC BY-SA 3.0; credit StatCounter with a link, as the pages do. Tables built from these figures are shared under the same licence |
| `apps/web/src/lib/speech-samples.ts`, `speech-tables-ru.ts` | Short passages used to time reading speed: Lincoln's Gettysburg Address (Bliss copy), Carroll's *Alice's Adventures in Wonderland* (1865), 17 U.S.C. § 107; word counts of Russian classics from Wikisource | public sources | Public domain |

The names, trademarks and published facts the pages describe (file formats, standards, crawler
names, tax rates, and so on) are not listed.

## Loaded at run time, not in this repository

| What | From | Licence |
| --- | --- | --- |
| Tesseract.js and its language data (OCR, PDF to Word for scanned pages) | cdn.jsdelivr.net, version pinned in `packages/tool-engines/src/image/image-to-text-ocr.ts` | Apache-2.0 |
| npm dependencies (Astro, Tailwind CSS, Vite and their dependencies) | the npm registry, versions in `pnpm-lock.yaml` | their own licences |

## Not in this repository

The hero images of the blog articles: third-party stock photos that are not ours to
relicense; not included. A build without them shows the articles without a hero image.
