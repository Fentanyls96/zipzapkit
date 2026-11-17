# Wave A: smarter file selection

## Done

Home and tool pages share detected-type grouping and action availability from `packages/core/src/selection.ts`. The matcher exposes offers and machine-readable reasons for the whole usable selection and each kind. It checks action file bounds, tool file bounds and per-file byte caps before importing files. Group selection imports only that group's contents; detection reads a short local header first.

Selection chips use the existing classes and native buttons with `aria-pressed`. Choices append drops, picker files and clipboard files; identity is name, size and modification time. Folder traversal feeds the same path. Unsupported formats appear in one skipped line. Additions in compatible workspaces retain existing file references, order and current options. Other actions ask before replacing the file.

PDF merge accepts PDFs and the existing supported raster images in listed order. PDF pages retain their content, geometry and rotation. Picture page size and margins reuse Images to PDF options. A new manifest preset generates `/merge-pdf-and-images/`, its metadata, JSON-LD, sitemap entry and AI index links. Existing conversion presets now describe independent results, failures and ZIP downloads. Coverage remains generated from manifests.

The shared `runEach` worker runner handles Word to text/Markdown/HTML, PDF to text, Excel to CSV, TSV to CSV, JSON to CSV, CSV to JSON and SVG to PNG. Each action accepts up to 50 files within its existing per-file byte cap. Jobs run in sequence, show file progress, isolate individual failures, and provide named individual downloads plus a ZIP. Downloads and printing require user action. Single SVG and Excel-to-CSV actions also start automatically. SVG reuses its result for preview.

## Decisions and approaches

- **Routing:** pure metadata grouping and availability in core; shared shell presentation. Rejected separate per-tool routers and importing every file before choosing an action.
- **Mixed PDF merge:** pdf-lib `copyPages`, `embedJpg` and `embedPng`; the existing codec converts other supported image formats. Rejected rasterizing existing PDF pages or re-encoding JPG/PNG pictures. PNG dimensions are checked before decoded pixel allocation. PDF operations still use whole-file PDFDocument instances because the existing library does not provide a streaming structural writer; files and pages are processed sequentially with existing size/page caps and cancellation points.
- **Independent conversions:** one shell workspace and core worker runner, reusing existing engine operations. Rejected nine separate batch implementations and concurrent jobs that multiply memory pressure.
- **ZIP:** the existing fflate streaming archive helper with compression disabled, bounded 64 KiB input reads, safe flat names and collision suffixes. Rejected a synchronous whole-batch ZIP on the main thread and recompressing encoded outputs. A storage failure while building the ZIP preserves successful individual outputs and reports the missing archive.
- **Unsupported formats:** wildcard ZIP packaging does not count as opening a format. Home and ordinary tool selection skip HEIC and other formats without an opener. The Zip files page still explicitly packages opaque files. This distinction preserves both the skipped-file rule and arbitrary-file ZIP functionality.
- **Dependencies:** no new runtime library, model or font. Reused versions remain pinned, with existing manifest declarations (including fflate).
- **Privacy:** selection names, types and counts stay local. Host telemetry calls contain only existing static event identifiers.

Current upstream documentation consulted before implementation:

- [pdf-lib PDFDocument API](https://pdf-lib.js.org/docs/api/classes/pdfdocument): page copying and direct image embedding.
- [fflate README](https://github.com/101arrowz/fflate#readme): streaming ZIP and avoiding compression for encoded formats.
- [React useEffect](https://react.dev/reference/react/useEffect): effect cleanup and stale asynchronous work.

## Verification

Engine tests include handwritten PDF objects/xref, directly constructed OOXML documents/workbooks, raw delimited and JSON inputs, known image bytes, malformed/empty/locked/hostile inputs, PNG dimension bombs, excessive input counts, cancellation, safe names, order metamorphisms and a large chunked output. PDF.js checks written PDFs; fflate opens ZIPs; the image codec decodes PNG results. The generic runner is also exercised inside a real Node worker.

Workspace tests cover all nine independent action formats, guide questions, result counts, result-named buttons, per-file progress/failures and explicit downloads. Home/tool intake tests cover chips, append/deduplicate, active-group-only import, paste, folder traversal, retained references, replacement confirmation and skipped files alongside direct preset opening.

All requested commands exited successfully on the final implementation.

| Command | Result |
| --- | --- |
| `npm install` | PASS |
| `npm run typecheck` | PASS; zero errors, warnings or hints |
| `npm test` | PASS; 1386 tests across 69 files |
| `npm run build` | PASS, including generated-page, design and bundle checks |
| `npm run check:licenses` | PASS |
| `npm run --silent eval -w @repo/bank-pdf-to-excel` | PASS; synthetic consistency evaluation |
| `npm run report:size` | PASS; [measured build inventory](size-report.md) |
| `npm run report:coverage` | PASS; [generated coverage](coverage.md) |


## Not done / known gaps

Browser verification is intentionally left to the reviewer. Existing browser codec support, available memory, storage quota and memory fallback limits still apply. A ZIP storage failure keeps individual successful results; it cannot promise a ZIP when storage is unavailable. No browser, desktop automation, dev server, deployment, git initialization or commit was used.

## Contract change requests

`contract.ts` is unchanged. Optional future fields on `ActionSpec`: a declarative independent-input execution policy and an optional per-action byte cap. The implementation uses a companion core policy and the current tool-level per-file cap, so neither field blocks this wave.

## Needs a real browser

| Area | Reviewer checks |
| --- | --- |
| Chrome, Safari, Firefox on desktop and phones | Drop two PDFs and three photos; switch All/PDF/images chips, confirm counts, pressed state, cards, keyboard focus, wrapping and the existing visual design. |
| Additions and replacement | Append via drop, picker and paste; repeat exact duplicates; add to merge/ZIP/images/tables, preserving order/options. Confirm and cancel replacement in split/crop workspaces. |
| Folder and clipboard support | Drop a folder containing supported and unsupported files; check retained paths, regrouping and skipped names. Check file paste on supported OS/browser combinations. |
| Offline mixed merge | After readiness, disconnect networking; merge PDFs and each browser-supported image format, change image size/margins, reorder, download and inspect the PDF. |
| Batch results and failure | Run each independent action with several files and a corrupt middle file. Check responsiveness, progress, isolated errors, individual downloads and ZIP; confirm nothing downloads or prints automatically. |
| Storage and lifecycle | Test unavailable storage/quota, ZIP failure with individual results retained, cancel/reset, navigation and page restoration. |
