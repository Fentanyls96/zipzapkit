# Workspace guidance review

- **Done**: Every action has a question, help and result preview from its English manifest catalog. Main actions name the result, use known counts, and switch to a primary Download after conversion. Automatic actions prepare results without downloading or printing. ZIP and merge lists use the shared file badge. Organise PDF immediately queues the visible first thumbnail row; the remaining thumbnails remain lazy and all thumbnail jobs are serial.
- **Not done / known gaps**: Browser and Chrome visual verification are reserved for the reviewer, as requested. No browser, desktop automation, development server, deployment, git initialisation or commit was used. Chrome timing has not been measured.
- **Decisions**: Favicon generation also runs immediately because it has no settings. Ambiguous table encoding or delimiter detection waits for confirmation; conversion failures expose a manual retry without an automatic retry loop. Unknown cleanup and grouping counts are omitted. Image conversion promises at most the input count before conversion and names the actual successful count afterward. File badge classification moved into core; FileStrip only delegates and preserves its existing export, markup and copy. Existing image progress bars were removed to match the requested absence of progress bars. PDF split modes and CSV grouping modes have separate guidance.
- **Contract change requests**: none. `packages/core/src/contract.ts` was not edited.

## Verification

| Command | Result |
| --- | --- |
| `npm install` | Passed; dependencies unchanged. The launcher reported Node engine warnings; checks use the pinned local Node v22.23.5. |
| `npm run typecheck` | Passed, including engine compilation without DOM and Astro checks (0 errors, warnings or hints). |
| `npm test` | Passed: 64 test files, 1,337 tests. |
| `npm run build` | Passed, including voice, truth, lazy-loading and design checks. |
| `npm run check:licenses` | Passed: 412 production package contexts. |
| `npm run --silent eval -w @repo/bank-pdf-to-excel` | Passed: all 27 synthetic fixture evaluations. This does not measure real-world statement accuracy. |
| `npm run report:size` | Passed after the build and other checks; refreshed [size report](size-report.md). |

The test suite includes 63 guidance cases covering every action, live counts, outcomes, action and submode changes, immediate processing, ambiguity, retry, StrictMode and eager first-row / serial thumbnail behavior. Existing engine and workspace tests remain passing.

## Copy by action

All text below is the exact English catalog text. `{n}` is a live count. `**…**` renders as `<strong>`. The plain button and outcome are used while counts are unknown or options are invalid; invalid options keep the run button disabled. A completed guide omits its help line. After a result, the primary button is Download (Download all for multiple converted images); Markdown to PDF uses Print PDF. ZIP extraction downloads only after the user clicks a download button.

## pdf-kit

### Merge PDFs (merge)

- Question: What order should they go in?
- Help: Move files into order. All pages go into one PDF.
- Done: Your PDF is ready.
- Plain button: Merge PDFs
- Button, one: Merge {n} PDF
- Button, many: Merge {n} PDFs
- Outcome, unknown count: You'll get **one PDF**.
- Outcome, one: You'll get **one PDF** with {n} page.
- Outcome, many: You'll get **one PDF** with {n} pages.

### Split PDF (split)

- Question: Which pages go in each new file?
- Help: Type ranges separated by commas. Each range becomes one PDF.
- Done: Your files are ready.
- Plain button: Split PDF
- Button, one: Split into {n} file
- Button, many: Split into {n} files
- Outcome, unknown count: You'll get **PDF files** for your page ranges.
- Outcome, one: You'll get **{n} PDF**: {ranges}.
- Outcome, many: You'll get **{n} PDFs** in one ZIP: {ranges}.

### Organise pages (organise)

- Question: Arrange the pages the way you want them.
- Help: Move, rotate, duplicate or remove pages before saving.
- Done: Your PDF is ready.
- Plain button: Save PDF
- Button, one: Save {n} page
- Button, many: Save {n} pages
- Outcome, unknown count: You'll get **one PDF** with your chosen pages.
- Outcome, one: You'll get **one PDF** with {n} page.
- Outcome, many: You'll get **one PDF** with {n} pages.

### Export images (images)

- Question: Which image type do you want?
- Help: Choose PNG or JPG. Each page becomes an image.
- Done: Your files are ready.
- Plain button: Make images
- Button, one: Make {n} image
- Button, many: Make {n} images
- Outcome, unknown count: You'll get **page images** in one ZIP.
- Outcome, one: You'll get **{n} image** in one ZIP.
- Outcome, many: You'll get **{n} images** in one ZIP.

### Make PDF (from-images)

- Question: What order should the pictures go in?
- Help: Move pictures into order, then choose page size and margins.
- Done: Your PDF is ready.
- Plain button: Make PDF
- Outcome, unknown count: You'll get **one PDF**.
- Outcome, one: You'll get **one PDF** with {n} page.
- Outcome, many: You'll get **one PDF** with {n} pages.

### Get the text (text)

- Question: Want the words from this PDF?
- Help: The text is being prepared. Download it when ready.
- Done: Your text is ready.
- Plain button: Get text
- Outcome, unknown count: You'll get **one text file**.

### Remove pages (remove)

- Question: Which pages should go?
- Help: Remove the pages you do not need, then save a copy.
- Done: Your PDF is ready.
- Plain button: Save PDF
- Button, one: Save {n} page
- Button, many: Save {n} pages
- Outcome, unknown count: You'll get **one PDF** with the pages you keep.
- Outcome, one: You'll get **one PDF** with {n} page.
- Outcome, many: You'll get **one PDF** with {n} pages.

### Extract pages (extract)

- Question: Which pages do you want to keep?
- Help: Type page ranges separated by commas. They become one PDF.
- Done: Your PDF is ready.
- Plain button: Extract pages
- Button, one: Extract {n} page
- Button, many: Extract {n} pages
- Outcome, unknown count: You'll get **one PDF** with your chosen pages.
- Outcome, one: You'll get **one PDF** with {n} page.
- Outcome, many: You'll get **one PDF** with {n} pages.

### Additional mode: split-every

- Question: How many pages belong in each file?
- Help: Choose pages per file. The last file may have fewer.
- Done: Your files are ready.
- Buttons and outcomes: use the split action above. Grouping by column has no predicted file count.

## sheet-kit

### Excel to CSV (xlsx-csv)

- Question: Which sheets do you want?
- Help: Choose sheets to turn into CSV files.
- Done: Your files are ready.
- Plain button: Make CSV files
- Button, one: Make {n} CSV file
- Button, many: Make {n} CSV files
- Outcome, unknown count: You'll get **CSV files** for your chosen sheets.
- Outcome, one: You'll get **{n} CSV file**.
- Outcome, many: You'll get **{n} CSV files** in one ZIP.

### CSV to Excel (csv-xlsx)

- Question: Does this look right?
- Help: Check the detected settings and preview before making your Excel file.
- Done: Your Excel file is ready.
- Plain button: Convert to Excel
- Outcome, unknown count: You'll get **one Excel file**.
- Outcome, one: You'll get **one Excel file** with {n} sheet.
- Outcome, many: You'll get **one Excel file** with {n} sheets.

### CSV to JSON (csv-json)

- Question: Does this look right?
- Help: Check the preview. Each row becomes an object.
- Done: Your file is ready.
- Plain button: Convert to JSON
- Outcome, unknown count: You'll get **one JSON file**.

### JSON to CSV (json-csv)

- Question: Does this look right?
- Help: Check the preview. Objects become rows and columns.
- Done: Your file is ready.
- Plain button: Convert to CSV
- Outcome, unknown count: You'll get **one CSV file**.

### Combine CSV files (combine)

- Question: What order should the tables go in?
- Help: Move files into order. Matching columns stack into one table.
- Done: Your file is ready.
- Plain button: Combine tables
- Button, one: Combine {n} table
- Button, many: Combine {n} tables
- Outcome, unknown count: You'll get **one CSV file** with matching columns combined.

### Split CSV (split)

- Question: How many rows belong in each file?
- Help: Choose rows per file. Each file keeps the column headings.
- Done: Your files are ready.
- Plain button: Split CSV
- Button, one: Split into {n} file
- Button, many: Split into {n} files
- Outcome, unknown count: You'll get **CSV files** in one ZIP.
- Outcome, one: You'll get **{n} CSV file** in one ZIP.
- Outcome, many: You'll get **{n} CSV files** in one ZIP.

### Clean up (clean)

- Question: What needs tidying up?
- Help: Choose cleanup options and the columns to keep.
- Done: Your file is ready.
- Plain button: Clean up CSV
- Outcome, unknown count: You'll get **one CSV file** with your chosen cleanup applied.

### Combine sheets (combine-sheets)

- Question: Which sheets should go together?
- Help: Choose sheets with matching columns to stack into one table.
- Done: Your file is ready.
- Plain button: Combine sheets
- Button, one: Combine {n} sheet
- Button, many: Combine {n} sheets
- Outcome, unknown count: You'll get **one CSV file** with your chosen sheets combined.

### TSV to CSV (table-csv)

- Question: Does this look right?
- Help: Check the preview. Tabs become commas in the saved file.
- Done: Your file is ready.
- Plain button: Convert to CSV
- Outcome, unknown count: You'll get **one CSV file**.

### Look inside (inspect)

- Question: What would you like to check?
- Help: Browse sheets and preview their rows and columns.
- Done: Your preview is ready.
- Plain button: Refresh preview
- Outcome, unknown count: You'll see **a table preview**.

### Additional mode: split-value

- Question: Which column should group the rows?
- Help: Rows with the same value go into one file.
- Done: Your files are ready.
- Buttons and outcomes: use the split action above. Grouping by column has no predicted file count.

## zip-kit

### Zip it (zip)

- Question: How should the files be packed?
- Help: Choose compression and whether to keep folders.
- Done: Your file is ready.
- Plain button: Zip files
- Button, one: Zip {n} file
- Button, many: Zip {n} files
- Outcome, unknown count: You'll get **one ZIP**.
- Outcome, one: You'll get **one ZIP** with {n} file.
- Outcome, many: You'll get **one ZIP** with {n} files.

### Look inside (unzip)

- Question: Which files do you want?
- Help: Select files to download, or take them all.
- Done: Your files are ready.
- Plain button: Download selected
- Button, one: Download {n} file
- Button, many: Download {n} files
- Outcome, unknown count: You'll get **the selected files**.
- Outcome, one: You'll get **{n} file** from this ZIP.
- Outcome, many: You'll get **{n} files** from this ZIP.

## doc-text

### Word to text (text)

- Question: Want the words from this document?
- Help: The text is being prepared. Download it when ready.
- Done: Your text is ready.
- Plain button: Make text
- Outcome, unknown count: You'll get **one text file**. Images, if present, come in a ZIP.

### Word to Markdown (md)

- Question: Want a Markdown copy?
- Help: Headings, lists and tables are being prepared for Markdown.
- Done: Your file is ready.
- Plain button: Make Markdown
- Outcome, unknown count: You'll get **one Markdown file**. Images, if present, come in a ZIP.

### Word to HTML (html)

- Question: Want an HTML copy?
- Help: A web page is being prepared from your document.
- Done: Your file is ready.
- Plain button: Make HTML
- Outcome, unknown count: You'll get **one HTML file**. Images, if present, come in a ZIP.

### Markdown to HTML (markdown)

- Question: Want an HTML copy?
- Help: A web page is being prepared from your Markdown.
- Done: Your file is ready.
- Plain button: Make HTML
- Outcome, unknown count: You'll get **one HTML file**.

### Markdown to PDF (print)

- Question: Ready to make a PDF?
- Help: Prepare the page, then choose Save as PDF when printing.
- Done: Your file is ready.
- Plain button: Prepare PDF
- Outcome, unknown count: You'll get **a printable page** to save as PDF.

## image-convert

### Convert images (convert)

- Question: Which image type do you want?
- Help: Choose JPG, PNG or WebP. Resize if you like.
- Done: Your files are ready.
- Plain button: Convert images
- Button, one: Make {n} image
- Button, many: Make {n} images
- Outcome, unknown count: You'll get **converted images**.
- Outcome, one: You'll get **{n} image** as {format}, if supported.
- Outcome, many: You'll get **up to {n} images** as {format}.
- Outcome after conversion, one: You’ll get **{n} image** as {format}.
- Outcome after conversion, many: You’ll get **{n} images** as {format}.

### Crop image (crop)

- Question: Which part do you want to keep?
- Help: Set the crop area and shape. Check the preview before saving.
- Done: Your file is ready.
- Plain button: Save cropped image
- Outcome, unknown count: You'll get **one PNG** of the area you keep.

### Rotate image (rotate)

- Question: Which way should it face?
- Help: Turn or flip the image. Check the preview before saving.
- Done: Your file is ready.
- Plain button: Save rotated image
- Outcome, unknown count: You'll get **one PNG** with your changes.

### SVG to PNG (svg)

- Question: How big should the PNG be?
- Help: Set the width and height in pixels.
- Done: Your file is ready.
- Plain button: Make PNG
- Outcome, unknown count: You'll get **one PNG** at your chosen size.

### Make favicon (favicon)

- Question: Ready to make your site icons?
- Help: Icons are being prepared. Download the ZIP when ready.
- Done: Your files are ready.
- Plain button: Make icons
- Outcome, unknown count: You'll get **one ZIP** with ICO, PNG icons and HTML.

## Shared copy and behavior

- PDF ranges: `page {n}` or `pages {first}–{last}`; ranges join with `, ` and the final ` and `.
- A failed initial inspection in ZIP or tables uses “Try again”. A failed PDF inspection retries from its existing action button.
- Download labels are unchanged: Download, Download all, Download selected, Download file; bank download labels remain Download Excel / Download CSV.
- Bank statement to Excel only gained the primary class on its existing download button.
- Shared badge fallback: FILE. No badge label enters telemetry.

## Automatic actions

Word to text, Word to Markdown, Word to HTML, Markdown to HTML, PDF to text, JSON to CSV and CSV to JSON with unambiguous detection, TSV to CSV with confirmed detection, favicon generation, and ZIP inspection. Markdown to PDF remains explicit. Tests assert automatic host.run calls and the absence of automatic download or print calls, including failures, retries and StrictMode rerenders.

## Example live outcomes

- Split PDF, ranges `1-2,3-6`: “Split into 2 files” / “You'll get **2 PDFs** in one ZIP: pages 1–2 and pages 3–6.”
- Organise PDF, one retained page: “Save 1 page” / “You'll get **one PDF** with 1 page.”
- CSV to Excel, one table: “Convert to Excel” / “You'll get **one Excel file** with 1 sheet.”
- Zip three files: “Zip 3 files” / “You'll get **one ZIP** with 3 files.”
