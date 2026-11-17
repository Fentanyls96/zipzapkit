# Data kit

`sheet-kit` is a free, device-only tool registered under Data (`cad-data`). Its nine operations share Wave 1's action picker and generic worker host. The eight preset pages have their own copy and settings. YAML is outside this wave; no YAML dependency was needed.

## Processing

- PapaParse parses complete CSV/TSV records framed across 64 KiB reads, including quoted newlines and escaped quotes. UTF-8, BOM, UTF-16 and suggested Windows 1252 are detected locally. Encoding, delimiter, quotes and line endings are returned to the workspace; Windows 1251 and ISO 8859-2 are also available as overrides.
- JSON arrays and NDJSON are framed one object at a time. A schema pass collects all keys; the output pass includes every discovered column. Nested objects become dotted keys and arrays keep JSON text. Dotted-key collisions are rejected.
- ExcelJS reads workbooks and writes the workbook package and styles. CSV to XLSX counts rows first, then streams worksheet XML into an fflate ZIP using inline text cells. It does not accumulate rows or shared strings. Sheets continue after 1,048,575 data rows plus their header. ExcelJS's different handling of shared and inline OOXML escapes is accounted for on read.
- Text-safe mode never infers CSV values. Optional detection reads plain numbers with at most 15 digits and valid ISO dates; ambiguous dates, exponent-like strings and longer IDs stay text. Typed XLSX string cells cannot execute a formula. CSV headers and cells use the bank tool's apostrophe protection for `=`, `+`, `-`, `@`, tab and carriage return.
- Combine requires identical columns in the same order. Clean up trims, removes empty rows, removes exact duplicates, then projects columns. Column choices use indices so repeated or blank headers can be preserved. JSON export requires distinct, nonblank keys.
- Split spools groups locally and then streams them into a ZIP. Numbered entry names avoid path characters, sanitisation collisions and accidental overwrite.

## Storage and limits

The frozen `contract.ts` is unchanged. `core/runtime/chunks.ts` supplies an optional structural FileStore extension: `readRange`, `begin`, `append`, `finish`. The worker RPC preserves backpressure and workspace ownership. OPFS stores unfinished writes, supports sliced intake and returns a file-backed Blob for download. Existing whole-file ports continue to serve other tools. The memory fallback explicitly stops chunked outputs above 8 MB and asks for local storage.

The manifest declares a 400 MB per-file ceiling, a 50 MB workbook-read ceiling, 16,384 columns, 4,000,000 characters per record, 500 split files and 250,000 distinct tracked rows for duplicate removal. Workbook reading still materialises ExcelJS's document model. CSV/JSON conversion and XLSX row writing use chunks. Large jobs require sufficient local storage; limits fail explicitly and unfinished files are removed.

Preview reads return the first rows before a separate full count. Preview data is capped at 200 rows / 20,000 cells per table, with long cell text shortened to 512 characters. Conversion keeps the full values. The table virtualises both rows and columns; type labels describe the sampled rows.

## Verification

Regenerate small synthetic fixtures with:

```
node packages/tools/sheet-kit/fixtures/generate.mjs
```

`tests/sheet-engine.test.ts` covers formats, encoding, hostile records, text-safe round trips, formula protection, limits and cleanup. A smaller sheet boundary exercises continuation with real ExcelJS output. Component tests run each action against the engine and test preview, choices, status, download, error and cancel states.

`tests/sheet-streaming.test.ts` generates a multi-chunk CSV on disk, converts it through a real Node worker, forbids whole-file reads/writes and asserts bounded read/write chunks, sequential writes and heap growth below 32 MiB. It also tests CSV to XLSX through disk-backed chunk ports and cancellation cleanup. `tests/sheet-storage.test.ts` verifies the OPFS adapter with a file-system double, including sliced intake, remote chunk ownership and file-backed downloads. These are implementation checks, not product benchmarks.

Actual browser layout, storage, offline and download verification remains with the reviewer. No server or browser is started by these checks.
