# Wave B — PDF kit upgrade

## Done

Migrated every active `pdf-lib` user to maintained `@cantoo/pdf-lib` **2.11.1**. Added `@cantoo/fontkit` **2.0.12** to embed the existing OFL Arimo font. Direct versions are exact, transitive versions are locked, the runtime closure is declared in the PDF manifest, and generated third-party notices include the fork's vendored components. The licence audit passes all 424 production package contexts.

Seven manifest actions and distinct preset pages now ship:

| Action | Route |
| --- | --- |
| Protect PDF | `/protect-pdf/` |
| Unlock PDF | `/unlock-pdf/` |
| Add page numbers | `/add-page-numbers-to-pdf/` |
| Watermark PDF | `/watermark-pdf/` |
| Sign PDF | `/sign-pdf/` |
| Clean PDF details | `/remove-pdf-metadata/` |
| Compress PDF | `/compress-pdf/` |

Each has a guide question, help, result-named button, outcome, action hint and factual preset content with distinct FAQs. The manifest generates the Tools menu, sitemap, JSON-LD, AI indexes and [coverage](coverage.md). Non-secret options support URL preselection; passwords and signature sources do not. Download and print remain user actions.

Each new action accepts one PDF or up to 50 independent PDFs, with per-file results, isolated errors and a ZIP. Mixed selections use the existing type groups. Encrypted files in existing PDF actions offer Unlock first. Unlock can resume the original action and options; mixed merges restore the original image order alongside unlocked PDFs. Batch text extraction also resumes automatically after unlocking.

Passwords live only in the active field/request, clear when processing starts and after completion or errors, and never enter reusable shell options, URLs, storage or telemetry. Signature normalization returns only an in-memory PNG summary, rather than a separately persisted artifact. Optional drawing retention uses page-session memory, cleared by reload. Drawing feedback paints only new curves during pointer movement; decoding, normalization, PDF work and image encoding run in the worker.

No changes were made to `contract.ts`, `BoxScene.tsx`, `FileStrip.tsx`, `ActionPicker.tsx`, header markup, Tools menu styles or `global.css`. The new workspace uses existing guide, control and result classes. No browser, desktop controls, server, deployment, git initialization or commit was used.

## Decisions

Current installed upstream documentation and APIs were checked before implementation: [Cantoo README and encryption handling](https://github.com/cantoo-scribe/pdf-lib#readme), [Cantoo fontkit](https://www.npmjs.com/package/@cantoo/fontkit), and the installed PDF.js rendering API. Version and licence evidence comes from the registry metadata and the installed package licences. Platform image processing reuses the existing worker `ImageCodec` (`createImageBitmap`, `OffscreenCanvas`) and page previews reuse the existing PDF.js rasterizer.

| Feature | Chosen approach and reason | Rejected approach |
| --- | --- | --- |
| Protect | AES-256 revision 6, using `PDFDocument.encrypt()` and cryptographically secure random keys. Preserve page content and ordinary XMP. Remove PDF/A XMP conformance metadata because encryption forbids PDF/A. | Legacy encryption, custom cryptography, and rasterizing pages. |
| Unlock | Supply the user's password, including an explicit empty password for owner restrictions. Save a full unencrypted rewrite and prune unreachable objects. | Password guessing and incremental saves that can retain encryption data. |
| Numbers | Subset the existing Arimo font and append vector text in visible crop coordinates. Account for all four right-angle rotations and each page's dimensions. | Rasterizing pages or using a new font dependency. |
| Watermark | Append real vector text with opacity, centred or diagonal placement and validated ranges. Preview the first affected page. | Full-page image watermarks or claims of removal protection. |
| Sign | Smooth midpoint curves, typed Arimo Italic or decoded PNG/JPEG; remove white matte, crop and embed transparent PNG. Normalize large uploads to at most 1200 pixels on a side. Use normalized visible-page coordinates for drag/resize and page ranges. | Certificate-signing claims, browser storage, standalone signature artifacts and main-thread encoding. |
| Clean | Remove Info fields, XMP, JavaScript, attachment links/streams and page thumbnails, then prune unreachable objects. Optionally remove all page annotations and form widgets. Show field names and category counts, never metadata values. | Merely blanking common setters, incremental redaction claims and silently removing comments. |
| Compress | Inspect JPEG XObject placements, including reused images, nested forms, transforms and UserUnit. Downscale only RGB/grayscale 8-bit DCT images above target density, one raster at a time. Replace a stream only when smaller; use object streams and offer the exact original when the whole output is not smaller. Preserve page content streams. | Whole-page rasterization, recompressing text/vectors, unsupported image conversions, and promised savings. |

Compression levels have a single manifest source: Light **200 PPI / quality 0.85**, Balanced **144 / 0.72**, Strong **96 / 0.55**. Masked, CMYK, indexed, custom-profile, non-JPEG, Decode/DecodeParms and inline images are skipped. Conservatively, a page with inline image data keeps its image resources unchanged, including shared resources reachable through forms.

The fork's eager content extraction parser can fail to advance on malformed delimiters. Compression instead uses a bounded incremental placement scanner that treats strings, composites and binary inline images as opaque. Page-tree validation runs before recursive page traversal, with cycle/depth/page caps. Form traversal, content decoding, operator counts and raster dimensions are bounded, with cancellation and yields between work chunks. The contract and upstream PDF writer still require a whole PDF in memory; this is not a streaming PDF implementation. Batches are sequential and ZIP output uses the existing chunked archive runner.

Two compatibility details are covered by regression tests: strict invalid-object parsing can reject encrypted object streams before decryption, so loading uses the documented default; old orphan XRef streams can retain an Encrypt reference after decryption, so Unlock prunes unreachable objects before a full rewrite. Local Arimo assets are warmed and SHA-256 checked before intake is enabled. Processing then uses in-memory resources without fetching them.

## Verification

All required commands ran from the repository root and exited successfully on the final implementation:

| Command | Result |
| --- | --- |
| `npm install` | PASS, using repository Node 22.23.5 in PATH |
| `npm run typecheck` | PASS; zero errors, warnings or hints |
| `npm test` | PASS; **1521 tests across 73 files**, including all existing PDF tests |
| `npm run build` | PASS; **57 pages**, discovery/truth/design checks and lazy-bundle checks |
| `npm run check:licenses` | PASS; **424 production package contexts** |
| `npm run --silent eval -w @repo/bank-pdf-to-excel` | PASS; all **27 synthetic fixtures**; not a real-world accuracy measurement |
| `npm run report:size` | PASS; [generated inventory](size-report.md) |
| `npm run report:coverage` | PASS; [generated coverage](coverage.md) |

The new engine tests use handwritten PDF objects, streams and classic xref tables, the existing independently encrypted fixture, actual JPEG/PNG data and PDF.js as a second PDF reader. They cover encryption parameters, wrong/empty passwords, crops and rotations, vector text, decoded signatures, physical metadata removal and idempotence, image stream preservation, density transforms, grayscale/filter arrays, JPEG eligibility exclusions, malformed/empty/oversized inputs, excessive pages, cyclic page trees/forms, hostile image headers and cancellation. ZIPs are opened with fflate. Metamorphic checks include disjoint-page watermark composition and stable compression after reaching target density.

Workspace tests cover every new guide/button/outcome for one and many files, password clearing and URL exclusion, signature pointer/keyboard/session behavior, preview cleanup, real before/after sizes, removal lists, all-file failures, mixed-file unlock restoration and batch extraction handoffs. Discovery tests cover all seven manifest-derived routes, hints, menus, schema, AI indexes and coverage.

The final measured PDF startup JavaScript inventory is **4,008,098 raw bytes / 1,235,269 gzip bytes**. Its 48 separately reported warmed font/CMap resources total **1,367,994 raw bytes / 1,148,096 gzip bytes**. Home startup JavaScript is **260,358 raw bytes / 84,182 gzip bytes**; build checks confirm that PDF engines are absent from home and unrelated tools and that large dependencies are not duplicated. These are build inventories, not browser transfer measurements. There is no retained pre-migration build for a reliable size delta.

## Not done / known gaps

Real-browser validation is reserved for the reviewer. No cross-browser or physical touch/pen result is claimed by the Node/jsdom tests. The inherited limits remain 200 MB per PDF and 2000 pages; mobile memory/storage can impose a lower practical ceiling. Processing cannot stream structural PDFs through the current contract/library.

Compression deliberately handles only eligible embedded JPEGs, and may save nothing. Pixel output and JPEG quality can differ by browser codec. Signatures are pictures, not certificate-based digital signatures or identity verification. Editing an already digitally signed PDF can invalidate its existing certificate signatures. Clean details is not redaction or a complete sensitive-data audit: page text/images remain, and annotations remain unless Remove comments is selected (except attachment annotations). Existing signed PDFs, unusual colour spaces and exotic/malformed documents still require careful reviewer inspection.

## needs a real browser

Run the following in current Chrome, Safari and Firefox on desktop and phones; include touch and pen where available.

| Area | Reviewer must check by hand |
| --- | --- |
| Existing design and discovery | Header, Tools menu, drop box and lower-page blocks remain visually unchanged. Open all seven routes and inspect focus, wrapping, native controls, guide questions, button names and outcome lines. |
| Protect / Unlock | Open protected output in independent viewers; require the right password. Test wrong passwords, empty-password owner restrictions, field clearing, PDF/A disclosure and Unlock first from every PDF action, including mixed merge and batch text. Inspect URLs/storage and ensure passwords never appear. |
| Numbers / watermark | Check all six positions, each rotation, cropped/mixed-size pages, first affected page, all formats, starting pages/numbers, watermark ranges/opacity and matching live previews versus saved PDFs. Confirm original selectable content remains. |
| Signature input | Draw with mouse, touch and pen; check capture, smooth strokes, cancellation and long drawings. Type a name; upload transparent PNG, white-background JPG and a large picture. Confirm transparent output and no standalone signature artifact/storage. |
| Signature placement | Drag and resize on rotated/mixed-size pages; compare preview and saved page locations, keyboard arrows/Shift, ranges and batch placement. Verify session retention only when chosen and clearing after reload. |
| Clean | Inspect metadata, XMP, document scripts, attachments and thumbnails in independent viewers. Compare removal lists. With Remove comments off/on, check comments, links and form widgets, including real customer documents cleared for testing. |
| Compress | Test RGB/grayscale JPEG scans at all levels, reused/nested images, unsupported/inline/masked/CMYK images, and files that cannot shrink. Check actual sizes, original fallback, readable text/vectors and visual image quality. |
| Offline / responsiveness | Wait for readiness, disconnect networking, then run every action and change previews/options. Confirm no processing requests, responsive controls, bounded memory, cancellation/reset and successful downloads. |
| Batch / storage | Use mixed type groups and multiple PDFs with a corrupt/locked middle file. Check per-file failures, ZIP contents/names, individual downloads, unavailable storage/quota and navigation cleanup. Downloads and printing must remain user-initiated. |

## Contract change requests

None. `packages/core/src/contract.ts` is unchanged.
