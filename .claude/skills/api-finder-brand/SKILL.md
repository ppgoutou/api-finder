---
name: api-finder-brand
description: Use the API-Finder (api-finder.com) logo, wordmark, favicon/app icons, social avatars and brand colours from the repo's brand/ folder. Use whenever a task needs the site's logo or brand mark — share cards, posters, X/Telegram images, emails, slides, video end cards, watermarks, new pages, favicons — or asks what the brand colours are. Never redraw the mark or type "API-Finder" in a font as a stand-in for the wordmark.
---

# API-Finder brand assets

The only source of the API-Finder logo is `brand/` at the repo root. Read
`brand/README.md` in full before using it: colours, file list, clear space,
minimum sizes, allowed backgrounds, misuse, and where the site uses each file.

## Quick picks

| Need | File |
|---|---|
| Logo on a light background | `brand/svg/api-finder-horizontal-ink.svg` (or `png/…-ink.png`) |
| Logo on a dark background or video | `brand/svg/api-finder-horizontal-white.svg` |
| Symbol only | `brand/svg/api-finder-symbol-{ink,white,blue}.svg` |
| Symbol at 32 px or less | `brand/svg/api-finder-symbol-small{,-blue}.svg` |
| Wordmark only | `brand/svg/api-finder-wordmark-{ink,white,blue}.svg` |
| Wordmark in the web app | `SiteNameMark` / `ApiFinderWordmark` components, not an `<img>` |
| Favicon / app icons | `brand/icons/` |
| X / Telegram avatars | `brand/social/` |

Colours: ink `#0B0F1F`, brand blue `#2563EB`, white `#FFFFFF`. The mark is
always one colour; the only two-colour use is the video end card.

## Rules

- Use the files as they are. Scale proportionally; never stretch, recolour
  with gradients, add shadows or outlines, or rebuild the letters.
- Raster output: render the SVG at the size you need (for example with
  headless Chrome) instead of upscaling a small PNG.
- When the site's own logo files change, ship them under new file names:
  Cloudflare and browsers cache static images for 7 days.
- If `brand/` and a file under `web/public/` or `service/watermark_assets/`
  disagree, `brand/` is the reference; say so instead of silently picking one.
