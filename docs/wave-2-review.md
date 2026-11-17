# Wave 2 review

## Done

The free, offline `sheet-kit` is registered under Data (`cad-data`) and uses Wave 1's action model. It provides Excel to CSV with sheet selection and ZIP export, CSV/TSV to Excel, CSV to JSON, JSON/NDJSON to CSV, matching-column combination, cleanup, row/value splitting and inspection. All eight requested preset routes have distinct content. No SheetJS or YAML dependency was added; ExcelJS 4.4.0, PapaParse 5.5.3 and fflate 0.8.2 have pinned versions and their complete production dependency closure is recorded in the manifest.

The workspace presents status first, formatting detection with visible overrides, sampled column types, a preview virtualised in both directions and an action that changes to Download. Initial previews return before the full row count. Cleanup reports trimmed rows, removed empty rows, removed duplicates and retained rows. Sheet selection, column selection and file ordering remain local. Encoding failures, ragged rows, column mismatches, missing cached formula results and resource limits produce actionable errors.

Text-safe CSV to XLSX uses string cells, preserving ZIP codes, phones, long IDs, exponent-like strings, ambiguous dates and whitespace. Round-trip tests compare both cell values and canonical CSV text. CSV formula starters receive the same protection as the bank tool; XLSX strings cannot execute formulas. Dotted JSON-key collisions are rejected. Repeated or blank table headers can remain in CSV/XLSX, while JSON export rejects ambiguous object keys. Empty workbooks and trailing empty rows are covered.

The optional FileStore extension in `core/runtime/chunks.ts` provides backpressured range reads and incremental writes across the worker port. Browser intake copies slices, OPFS stores output chunks, and downloads use file-backed Blobs. Conversion never calls a whole-file read for CSV inputs. ExcelJS writes the package and styles; worksheet XML streams into the XLSX ZIP. Continuation repeats the header after the Excel sheet limit. Temporary output and split groups are removed after failure, cancellation or ZIP assembly.

| Root command | Result |
| --- | --- |
| `npm install --offline --no-audit --no-fund` | Passed using the repository's pinned Node 22.23.5 and npm cache |
| `npm run typecheck` | Passed, including the negative no-DOM check; Astro: 0 errors, warnings or hints |
| `npm test` | Passed: 56 files, 1,130 tests |
| `npm run build` | Passed: 37 pages, discovery, isolation, copy, design and gateway build checks |
| `npm run check:licenses` | Passed: 349 production package contexts |
| `npm run report:size` | Passed; `docs/size-report.md` regenerated from the final build |

The size inventory includes ExcelJS in Data startup, where it is warmed before intake, and keeps the bank tool's post-parse preparation separate. Shared workspace CSS follows the existing global stylesheet entry so Astro's inline stylesheet removal cannot leave stale CSS entries in the report.

The real Node worker test generates an 80,000-row CSV on disk. It asserts zero whole-file reads/writes, reads at most 64 KiB, output writes below 128 KiB for this fixture, one write in flight, heap growth below 32 MiB, progress and cancellation cleanup. A separate generated fixture exercises chunked CSV to XLSX. The Excel continuation test lowers the writer's sheet boundary while using the same production path and reads every resulting sheet with ExcelJS. These checks are not product benchmarks; `manifest.benchmarks` remains empty.

Component tests exercise every operation plus the workbook-sheet combination action and TSV preset, download transitions, selection, ordering, formatting overrides, cleanup counts, virtualisation, errors and cancellation. Storage tests exercise sliced intake, worker ownership, incremental reads/writes, quota errors and file-backed downloads using a file-system double.

Small synthetic review inputs and their regeneration script are in `packages/tools/sheet-kit/fixtures/`. Implementation details and limits are in `packages/tools/sheet-kit/README.md`.

## Not done / known gaps

- No browser or desktop was driven, no server was started, no git repository was initialised, no commit was made and nothing was deployed. Actual browser layout, keyboard scrolling, file picker, offline processing, OPFS behaviour, cancellation, download and history/lifecycle checks remain for the reviewer.
- As requested, automated memory verification uses a smaller generated file and checks the streaming path. A full 300 MB run has not been performed. Large browser conversions require enough OPFS storage; the memory fallback explicitly stops chunked output above 8 MB.
- XLSX reading uses ExcelJS's in-memory document model and has an explicit 50 MB input ceiling. The overall input ceiling is 400 MB per file. Other declared limits are 16,384 columns, 4,000,000 characters per record, 500 split files and 250,000 distinct rows tracked during duplicate removal. Resource errors do not return a truncated result.
- Preview data is capped at 200 rows / 20,000 cells per table, and cells longer than 512 characters are shortened only in the preview. Column types describe that sample. Complete values are used for conversion.

## Decisions

- The frozen core contract remains unchanged. A structural optional chunk port supplies streaming through existing `ctx.files`; smaller legacy stores retain their existing interface.
- CSV output uses UTF-8, CRLF record endings and conventional double-quote escaping. Cell text is retained, except for the documented formula-starter protection. Source formatting remains visible before conversion.
- Number/date detection is opt-in and conservative: plain numbers with at most 15 digits and valid ISO dates. Ambiguous dates, exponent-like strings and longer IDs remain text.
- Duplicate comparison happens after trimming and empty-row removal, before projecting chosen columns. This avoids removing rows whose hidden columns differ. Indices identify chosen columns so repeated names remain usable.
- JSON uses the union of discovered dotted keys, with missing values saved as empty cells and arrays saved as JSON text. Collisions are reported. Workbook formulas use cached results; missing results require recalculation in another app.
- Split ZIP entries use numbered names rather than column values to avoid path characters and collisions. XLSX sheet names are sanitised, shortened and made unique.

## Contract change requests

None. `packages/core/src/contract.ts` was not edited.
