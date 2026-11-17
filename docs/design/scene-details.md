# Scene detail review

Implemented against the design brief v3/v3.1 and the browser-pass task. The owner's source artwork is preserved. No git initialization, commit, server, browser, desktop automation or deployment was used.

## Scene and phone fit

- Paw geometry measures the visible source silhouette, excluding transparent margins: each paw is 22% of the head width and the pair spans 65%. Both are positioned from the same head rectangle. The chin stays behind the front rim; paws overlap its front edge. About, sharing and app-icon compositions use the same paw proportions.
- On phones, the label occupies the upper front face. A single aligned lock-and-tag row sits below it, with at least 12 display pixels to the bottom at 360, 375 and 414px. The bank label places its two controls beside each other so the hint remains visible.
- The phone bubble stays above the head. Its tail sits near the right ear. The complete scene fits below the header and either a one-line or two-line headline in the 375×667 geometry model.
- Two equal 32×10px tape pieces are centred on the label's top corners at 65% opacity. Rotation is exactly −1.5° on desktop and 0° on phones; the soft shadow is offset downward.

## Direct review page

Open `/design/scene/` directly. Desktop and phone rows contain idle, over, working, done and error, plus the real image workspace strip. The sheet uses production FileBox, BoxScene and WorkspaceStrip components. Geometry and state are forced; the static working scene is frozen halfway through the duck and carries a note. No file is processed.

`/design/scene/?motion=1` repeats each card's transition sequence. Reduced motion keeps the frozen sheet; hidden documents pause the sequence. The sheet is noindex/nofollow, absent from the sitemap and both llms files, and has no incoming page links. Its styles stay off product pages.

Image-tool and all seven preset routes are checked for their own bubble, hint and picker controls. Image completion tests exercise the real compact scene and image-specific headline before and after conversion.

## Asset choices

Desktop head exports are 280/560px; phone exports are 140/280px. Paws use 76/152px and 40/80px. Retired oversized head/paw exports are removed by `npm run build:mascot`.

For every output, the pipeline compares lossless WebP, WebP quality 82 with full alpha quality, palette PNG quality 65 without dithering, and AVIF quality 65 with 4:4:4 chroma. Each density selects the smaller WebP/PNG, then AVIF only if smaller still. PNG stays available as the fallback. Local raster inspection checked outlines, eyes, bolt, ear colour and transparent edges; a test requires the head's PNG fidelity to exceed 35 dB against the resized source on white and mist backgrounds.

| Part, 1× export | Lossless WebP | WebP 82 | Palette PNG 65 | AVIF 65 | Preferred file with AVIF support |
| --- | ---: | ---: | ---: | ---: | --- |
| kitten-head, 140px | 16996 | 7198 | 5923 | 5635 | kitten-head-140.avif |
| kitten-head, 280px | 50048 | 15882 | 16157 | 11444 | kitten-head-280.avif |
| paw-left, 40px | 1770 | 1264 | 754 | 1338 | paw-left-40.png |
| paw-left, 76px | 4774 | 2330 | 1507 | 1991 | paw-left-76.png |
| paw-right, 40px | 1774 | 1306 | 684 | 1332 | paw-right-40.png |
| paw-right, 76px | 4756 | 2342 | 1360 | 1993 | paw-right-76.png |

The home page uses a 6,172-byte subset of the existing Bricolage variable font, retaining the original weight axis. The full Latin font remains available for additional glyphs after tool selection. The build checks every initial heading, brand and bubble glyph against the subset. Normal builds use the checked-in font. Regenerate it with `npm run build:font`; `scripts/requirements-fonts.txt` pins its optional FontTools dependency and `FONT_PYTHON` can select that Python installation. Node supplies Brotli compression.

Home hydration receives routing limits and choice copy; the full tool content and workspace sections load on selection. No new runtime dependency was added.

## First-screen transfer

`npm run report:size` was regenerated from the final production build. These are cold-cache estimates using gzip HTML/CSS/JS plus original compressed image/font bytes, not a browser trace. Every 1× choice is below 120,000 bytes. HTTP headers, favicons and app icons are excluded, as documented in the full report.

| Viewport | Image support | Density | Font bytes | Image bytes | Total raw | Estimated transfer |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 375 | AVIF | 1× | 6172 | 7073 | 316272 | 107610 |
| 375 | AVIF | 2× | 6172 | 14350 | 323549 | 114887 |
| 375 | WebP | 1× | 6172 | 7361 | 316560 | 107898 |
| 375 | WebP | 2× | 6172 | 18788 | 327987 | 119325 |
| 375 | PNG fallback | 1× | 6172 | 7361 | 316560 | 107898 |
| 375 | PNG fallback | 2× | 6172 | 19063 | 328262 | 119600 |
| 1280 | AVIF | 1× | 6172 | 14311 | 323510 | 114848 |
| 1280 | AVIF | 2× | 6172 | 26583 | 335782 | 127120 |
| 1280 | WebP | 1× | 6172 | 18749 | 327948 | 119286 |
| 1280 | WebP | 2× | 6172 | 39056 | 348255 | 139593 |
| 1280 | PNG fallback | 1× | 6172 | 19024 | 328223 | 119561 |
| 1280 | PNG fallback | 2× | 6172 | 51598 | 360797 | 152135 |

## Verification

- `npm install --offline --no-audit --no-fund`: passed.
- `npm run typecheck`: passed; 0 Astro errors, warnings or hints.
- `npm test`: passed; 45 files, 998 tests.
- `npm run build`: passed, including route controls, state-sheet discovery exclusions, font coverage, engine isolation and generated icons.
- `npm run check:licenses`: passed; 224 production package contexts.
- `npm run report:size`: regenerated `docs/size-report.md` successfully.
- `npm run build:mascot` and `npm run build:font`: passed. Artwork tests verify deterministic exports, transparent margins, opaque fur, source-part masks and image fidelity.

All npm commands used the repository's pinned Node executable. Browser rendering, animation playback and an actual network trace remain for the reviewer. The first-screen fit tests model the shipped CSS and geometry; they do not replace that browser pass. No contract change is requested.
