# Language foundation

English, Spanish and Japanese share page templates. Build catalogs read the translation files directly. The page island receives only its language, including small labels for routing to other tools. A different tool's full translation loads when that tool is chosen. No dependency or font was added.

The build emits 237 sitemap URLs with sibling alternates and three flat 404 documents. Japanese uses system fonts. The footer keeps the current page when switching language, including inline tool handoffs. Legal translations link to the English original through the new notice.

## Verification

- `npm install`: passed.
- `npm run typecheck`: passed, no diagnostics.
- `npm test -- --maxWorkers=4`: 108 files, 2215 tests passed. Default concurrency hit the existing 50-image test's 5000 ms timeout; earlier runs also timed out in the statement CLI test. No assertion or timeout was relaxed.
- `npm run build`: Astro generated 240 pages and response headers, then the protected English-only check failed at `scripts/check-build.mjs:184`: expected `Tools`, received `⟦es⟧ Tools`. That check also assumes English links and Latin font preloads on every page. It must become locale aware before the full build command can pass; the Executor did not edit it.
- The English extraction check, Spanish/Japanese shape checks, license audit and 27-fixture statement evaluation passed. The evaluation measures synthetic consistency only.
- `node scripts/check-guides.mjs`: all three English guides passed the content, metadata, discovery and embed checks.
- Static DOM inspection checked 237 sitemap pages and three 404 files: lang, self canonical, alternates, localized links, structured data, language isolation and Japanese font preload exclusion. The requested five Spanish pages passed copy checks against the translation files.
- `npm run report:size`: passed. Compared 222 pages with JavaScript against a fresh build of main (f8a27b7), using an isolated source archive inside the repository, removed afterward. Maximum JS growth: 1.55% raw, 1.80% gzip. The size report includes localized tool workers and workspaces.
- Eight e2e cases cover every localized sitemap page, copy, downloads, language links, serialized language isolation and phone widths. The Executor did not run a browser; the Verifier must run these cases.

## Decisions

English editorial word counts stay enforced on English. Translated sentences are checked for translation completeness rather than English word counts. The required en slot in an island manifest contains the page language, so resolveContent can use its existing contract without transmitting an English fallback block. Preset translations remain partial and resolve over that copy.

New shell keys are extracted from English sources; es/ja values use the prescribed todo marker for the planner. Existing pseudo translations were retained. A TypeScript non-null assertion fixes narrowing across a callback in the translation checker without changing its checks. Sitemap tests now check every language and its alternates; size tests also assert that localized routes include their workers.

Contract change requests: none.
