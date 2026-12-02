---
title: "Favicon Sizes in 2026: Every Size by Platform"
description: "Favicon size reference: ICO, PNG and SVG, Apple touch icon, manifest 192 and 512, maskable icons, Google and Yandex rules, with HTML and sources."
pubDate: 2026-07-23
updatedDate: 2026-11-14
relatedTool: favicon-generator
relatedToolCategory: dev
relatedToolName: "Favicon Generator"
image: "/images/blog/favicon-generator.avif"
imageWebp: "/images/blog/favicon-generator.webp"
imageAlt: "Laptop showing a website layout, with a favicon being chosen for the browser tab"
imageWidth: 1200
imageHeight: 627
---

A favicon is a set of files rather than one image. Desktop browsers, iOS, Android and search engines each read a different file, at a different size, declared in a different place. The table lists what each platform asks for and where that requirement is documented.

## Favicon size table by platform

| Platform or surface | Size | Format | Declared with | Status in 2026 |
|---|---|---|---|---|
| Browser tab, bookmarks, history | 16×16 and 32×32 (48×48 optional) | ICO, several bitmaps in one file | `/favicon.ico` in the site root, with or without `<link rel="icon">` | Needed: the fallback every browser knows |
| Browser tab on high-DPI screens | 32×32 | PNG | `<link rel="icon" type="image/png" sizes="32x32">` | Optional when the ICO already holds 32×32 |
| Modern browsers, any size | Square vector | SVG | `<link rel="icon" type="image/svg+xml">` | Chrome and Edge 80+, Firefox 41+, Safari 26+ |
| iPhone home screen | 180×180 | PNG | `<link rel="apple-touch-icon">` or `/apple-touch-icon.png` | Needed for iOS |
| iPad and iPad Pro home screen | 152×152 and 167×167 | PNG | `apple-touch-icon` with `sizes` | Optional: iOS falls back to the next larger icon |
| Android home screen, Chrome install | 192×192 | PNG | Web app manifest, `icons` | Needed for installable sites |
| Install splash screen | 512×512 | PNG | Web app manifest, `icons` | Needed for installable sites |
| Android adaptive (masked) icon | 512×512 | PNG, `"purpose": "maskable"` | Web app manifest, `icons` | Recommended for installable sites |
| Google Search result | Square, at least 8×8, larger than 48×48 recommended | BMP, GIF, ICO, PNG, JPEG, PPM, TIFF | `icon`, `shortcut icon` or `apple-touch-icon` link on the home page | Needed for an icon in results |
| Yandex Search result | 16×16, 32×32 or 120×120 | SVG (recommended), ICO, GIF, JPEG, PNG, BMP | `<link rel="icon">` on the home page | 120×120 or SVG recommended |
| Windows Start tiles | 70×70, 150×150, 310×150, 310×310 tile slots | PNG listed in `browserconfig.xml` | `<meta name="msapplication-config">` | Obsolete: IE11 retired in 2022, Windows 11 has no Live Tiles |

## Notes on each row

### favicon.ico

The HTML standard allows a browser to request `/favicon.ico` from the site root when a page declares no icon. That fallback is the reason the file still belongs in the root. ICO is a container, so a single file can carry 16×16, 32×32 and 48×48 bitmaps.

Evil Martians' widely used setup ships one 32×32 image inside the ICO. It adds a 16×16 bitmap only when the downscaled 32×32 looks blurry. In 2023 the same guide changed `sizes="any"` on the ICO link to `sizes="32x32"`. The old value made Chrome download both the ICO and the SVG.

### SVG favicon

SVG favicons work in Chromium browsers from version 80 and in Firefox from version 41. Safari and iOS Safari added support in version 26. The file must be served as `image/svg+xml`. An SVG can switch colours for dark mode with a `prefers-color-scheme` media query inside the file.

### Google Search

Google's guideline changed wording over time. Versions from 2023 and 2024 required "a multiple of 48px square, for example: 48x48px, 96x96px, 144x144px". The current page (last updated 27 October 2026) sets a minimum of 8×8 and recommends an icon larger than 48×48. It also lists the accepted formats, and SVG is not among them.

Other rules from the same page:

- One favicon per hostname, read from the `<link>` in the home page.
- The icon must be square (1:1).
- The favicon URL should stay stable.
- Googlebot-Image must be allowed to crawl the file, so robots.txt must not block it.

A raster icon of 96×96, 144×144 or 192×192 satisfies both the old and the current wording.

### Yandex

Yandex Webmaster lists three sizes: 16×16, 32×32 and 120×120. It recommends 120×120 or SVG because they render the logo sharper across Yandex services. Animation is not supported. If the HTML declares several icons, the Yandex robot may pick any of them. A site on a Cyrillic domain writes the icon URL in Punycode.

### Apple touch icon

Apple's Safari documentation lists 180×180 for iPhone Retina, 167×167 for iPad Pro and 152×152 for iPad. When no file matches the device, iOS takes the smallest icon larger than the recommended size. A single 180×180 PNG therefore covers all three. Without any `<link>`, Safari looks for `apple-touch-icon.png` in the site root.

### Web app manifest and maskable icons

For Chromium, a manifest needs at least a 192×192 and a 512×512 icon. Chrome scales those two to fit each device. It also builds the splash screen from the manifest `name`, `background_color` and icons.

The platform crops a maskable icon to its own shape. The W3C manifest spec defines its safe zone as a centred circle with a radius of 40% of the icon size. On a 512×512 icon that circle is about 410 pixels across. Anything outside it may be cut off. A separate maskable file keeps the regular icon free of that extra padding.

### Windows tiles

`browserconfig.xml` defined tile images for sites pinned to the Windows Start screen. IE11 requested the file from the server root automatically. Microsoft ended support for the IE11 desktop app on most Windows 10 versions in June 2022, and Windows 11 removed Live Tiles. The file and the `msapplication-*` meta tags no longer have a mainstream consumer.

## HTML and manifest snippet

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
```

```json
{
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icon-512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

The 180×180 file behind `apple-touch-icon` is a PNG, and Google accepts that `rel` value. Google cannot use the SVG, so the raster files in the same `<head>` carry the search icon.

## Which favicon sizes you actually need in 2026

| Site type | Files | Why |
|---|---|---|
| Any website | `favicon.ico` (32×32, optionally 16×16) and `apple-touch-icon.png` (180×180) | Tab fallback, iOS home screen, and a raster icon above 48×48 for Google |
| Any website, optional | `icon.svg` | One sharp file for every tab size, dark mode, and Yandex's preferred format |
| Installable site or PWA | Manifest with 192×192, 512×512 and a 512×512 maskable icon | Chromium install requirement, splash screen, Android adaptive icon |
| Not needed | `browserconfig.xml`, `msapplication-*` tags, Apple sizes 57 to 152 | No current consumer, or iOS downscales the 180×180 |

The [Favicon Generator](/dev/favicon-generator/) renders the raster sizes in this table from text or an uploaded logo. The SVG has to come from a vector source.

## Sources

- Google Search Central: [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search) (current version, last updated 2026-10-27); 2024 wording via the [Internet Archive](https://web.archive.org/web/20240601/https://developers.google.com/search/docs/appearance/favicon-in-search)
- Yandex Webmaster: [Фавиконка](https://yandex.ru/support/webmaster/search-results/favicon.html)
- WHATWG HTML Living Standard: [Link type "icon"](https://html.spec.whatwg.org/multipage/links.html#rel-icon)
- Apple: [Configuring Web Applications, Safari Web Content Guide](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)
- web.dev: [Add a web app manifest](https://web.dev/articles/add-manifest)
- W3C: [Web Application Manifest, icon masks and safe zone](https://www.w3.org/TR/appmanifest/#icon-masks)
- Can I use: [SVG favicons](https://caniuse.com/link-icon-svg)
- Evil Martians: [How to Favicon in 2026: Three files that fit most needs](https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs)
- Microsoft Learn: [Browser configuration schema reference](https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/dn320426(v=vs.85)), [Internet Explorer 11 end of support](https://learn.microsoft.com/en-us/lifecycle/announcements/internet-explorer-11-end-of-support-windows-10), [Windows 11 specifications](https://www.microsoft.com/en-us/windows/windows-11-specifications)
