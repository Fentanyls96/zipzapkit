# Owner mascot: home first-screen size impact

Measured from production builds immediately before and after this change with `npm run build` and `npm run report:size`. No browser or network trace was used.

The baseline includes the old inline artwork in HTML and JavaScript, plus the same 41,344-byte heading font. The updated build includes the new inline header mark, all startup HTML/CSS/JS, the font and one responsive cut-out. Media uses its original compressed file size; code uses per-response gzip level 9. Phone and desktop use the same density source sets.

| Build / image support | Total raw bytes | Estimated transfer bytes | Added raw bytes | Added transfer bytes |
| --- | ---: | ---: | ---: | ---: |
| Before | 365904 | 138499 | — | — |
| After: WebP, 1× | 379682 | 157875 | 13778 | 19376 |
| After: WebP, 2× | 409874 | 188067 | 43970 | 49568 |
| After: PNG fallback, 1× | 476432 | 254625 | 110528 | 116126 |
| After: PNG fallback, 2× | 796783 | 574976 | 430879 | 436477 |

Startup HTML/CSS/JS decreased from 324560 to 316220 raw bytes (-8340), and from 97155 to 94413 gzip bytes (-2742). The image bytes above are therefore the net cost after retiring the inline illustration and its part animations.

The 768px files and social image are exported but are not requested by the first screen. A browser supporting WebP skips PNG; a PNG-only browser skips the typed WebP preload. Favicons, app icons, HTTP headers and hosting compression differences are excluded. The current full inventory and measurement assumptions are in [the generated size report](../size-report.md).

Reviewer visual checks: paper removal around ears and whiskers on the mist background; paws aligned to the border at desktop/phone sizes; working, success and error movement; reduced motion; 16px mark legibility; About at 240px; social preview framing.
