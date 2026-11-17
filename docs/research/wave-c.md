# Wave C implementation notes

Documentation checked on 2026-11-17 using static requests. No browser, development server or deployed service was used.

## Chosen approaches

- Photo details: validate container boundaries, then stream retained spans into a new local file. JPEG walks markers and entropy scans; PNG checks chunk CRCs; WebP checks RIFF lengths and padding. Image codecs are not called. JPEG orientation is copied into a minimal Exif IFD when needed; all other Exif data, MakerNotes and thumbnail pointers disappear. APP0, APP2 and APP14 remain. PNG rendering and APNG chunks, and WebP alpha, ICC and animation chunks remain byte-identical. Metadata text inspection is bounded, including compressed PNG text, so malformed or oversized metadata is rejected safely. Re-encoding was rejected because it could change pixels and discard animation or colour information.
- Sort: existing chunked record reader, stable sorted runs, bounded merge fan-in, streamed CSV output. Comparators can use exact decimal magnitudes instead of rounding identifiers through JavaScript numbers. Dates use valid ISO dates or timestamps with an explicit timezone; ambiguous dates remain text. Detection sorts numbers, then dates, then text. Descending reverses that ordering. No Node streaming ExcelJS APIs are used in browser workers.
- Filter: sequential row filtering, exact text comparisons, numeric comparison without rounding, positional column selection and literal replacement. Expansion is checked before allocating a replacement result. Filters combine with AND. Headers may be inferred or explicitly overridden; detection of all-text data is a suggestion, not certainty.
- Compare: sort by exact text keys and stream matching rows, or compare by position. Duplicate keys stop key-based comparison. Reports use a long table with change kind, key, column, before and after; changed values are marked in the preview. CSV and Excel retain that explicit change marking in report columns. Matching column headings are required. Excel report cells remain text. A temporary report allows counts and preview without transferring large tables to the UI.
- Join: a left lookup join over sorted cursors; the first original right row supplies values for repeated lookup keys. First-table duplicates remain. Unmatched and duplicate keys from both sides are reported with counts. The ZIP holds joined.csv and keys.csv. A Cartesian join was rejected because duplicate keys could create unexpectedly large results. Joined rows are ordered by key, stable within each key.
- Hash: @noble/hashes 2.4.0, exact version, incremental SHA-256/SHA-1/SHA-512 in the worker using 64 KiB reads. Web Crypto digest cannot stream and was rejected as the production path; tests cross-check all algorithms against it. Noble has no runtime dependencies. Its independent Cure53 audit covered older SHA-2 implementations and explicitly excluded SHA-1; this does not claim an audit of every line in the current release. SHA-1 is retained for compatibility with an expected checksum, not for authenticity verification.

## Limits and behaviour

Photo cleanup supports JPEG, PNG and WebP containers within the image tool's existing input limit. Metadata summaries show recognised fields, not every possible vendor tag; location detection covers Exif GPS, recognised XMP location names and IPTC place fields. Details visible in the picture remain visible. PNG tIME is modification time and is never labelled date taken. The picture's compressed data is copied; the tool does not repair corrupt image bitstreams.

Sort and Filter apply the same settings to every table in a selected batch; positional column choices must fit every table. Multiple results become one ZIP. Compare and Join require exactly two input files, with one worksheet chosen from each workbook. Existing table limits and the Excel workbook opening limit remain. Temporary data is owned by the workspace, removed on errors, and cleared on reset or page exit. CSV formula starters are escaped by the existing writer; no source formula is evaluated. CSV/TSV processing and output stream; Excel input still uses the existing bounded document reader because ExcelJS does not provide a browser streaming reader.

Checksum accepts opaque files of any type with a lower priority than format-specific actions. Expected values compare case-insensitively after trimming surrounding spaces, and every selected file is compared with the same expected value. Names with control characters or path separators are sanitised only in the downloadable list. Hashing runs automatically; downloads remain explicit. Unavailable chunked storage produces a clear error for large inputs rather than making another whole-file copy.

## Upstream references

- [Noble release metadata](https://registry.npmjs.org/@noble/hashes/latest)
- [Noble hashing API and audit scope](https://github.com/paulmillr/noble-hashes/blob/2.4.0/README.md)
- [Web Crypto digest and its non-streaming input](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)
- [Adobe JPEG metadata handlers and signatures](https://github.com/adobe/XMP-Toolkit-SDK/blob/main/XMPFiles/source/FileHandlers/JPEG_Handler.cpp)
- [PNG Third Edition](https://www.w3.org/TR/png-3/)
- [WebP container specification](https://github.com/webmproject/libwebp/blob/main/doc/webp-container-spec.txt)
- [PapaParse configuration](https://www.papaparse.com/docs)
- [ExcelJS browser support](https://github.com/exceljs/exceljs#browser)
- [ExcelJS streaming API scope](https://github.com/exceljs/exceljs#streaming-io)
