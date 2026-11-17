# Bank PDF to Excel

Generic positioned-text parsing. No bank names or bank-specific templates are used
by the parser. Processing has no network, OCR, or model dependency.

```sh
npm run fixtures -w @repo/bank-pdf-to-excel
npm run eval -w @repo/bank-pdf-to-excel
npm run parse -w @repo/bank-pdf-to-excel -- /absolute/path/to/local.pdf
npm run parse -w @repo/bank-pdf-to-excel -- /absolute/path/to/local.pdf --debug
```

Relative CLI paths resolve from this package. Never add real statements to the
repository; `fixtures/real/.gitignore` ignores everything in that directory.
Generated inputs and JSON expectations come from a seeded `@cantoo/pdf-lib` generator,
which never imports the parser. Synthetic consistency is not evidence of accuracy
on real statements.

The independent reviewer PDFs are immutable regression inputs. To regenerate
their expected JSON directly from the reviewer's source transactions, run from
this package (existing PDFs are also preserved without `--truth-only`):

```sh
node fixtures/reviewer/gen-reviewer.mjs ../../.. fixtures/reviewer --truth-only
node fixtures/reviewer/gen-reviewer-2.mjs ../../.. fixtures/reviewer --truth-only
node fixtures/reviewer/gen-reviewer-3.mjs ../../.. fixtures/reviewer --truth-only
```

`eval` includes every original fixture and every JSON/PDF pair in `fixtures/reviewer`.
Tests compare exact rows, metadata, and the original reviewer PDF hashes. Every
fixture (plus the public sample) also runs through header removal, unrelated
header words, six injected summary lines, and translated/scaled coordinates.
An image-only input with injected text becomes `no-table-found`, since it now
has selectable text but still has no transaction region. Debug
mode prints grouped lines with coordinates, accepted and rejected header
candidates, data regions, columns for each table, entry-shape evidence, and skip reasons even
when no table is found. This output contains local document text; it is opt-in,
stays in the CLI, and is never included in telemetry or operation summaries.

## Table and checks

The versioned artifact has MIME type `application/x-statement-table+json`.
`src/engine/statement/types.ts` defines its complete schema. Money is a safe integer
in minor units, with a document-level decimal convention and `minorUnitDigits: 2`.
An empty cell is `null`, not zero. `dateRaw` is empty when a date was carried from
an earlier line; `date` still contains the resolved ISO date. Missing years are
never taken from the computer clock. Ambiguous numeric dates fall back to MDY;
users can select DMY explicitly.

Dates accept ISO, slash and dot numeric forms, two-digit years (2000–2099), and
abbreviated or full English month names in either day/month or month/day order.
Free-text date ranges complete missing years, including December–January periods;
partial dates outside the period or with multiple possible years stay null. A single
Statement date supplies the year; row months after its month use the previous year.

Detection starts with dated data, including money on a following continuation.
Rows with consistent date positions and money right edges form regions. Section
titles, totals and continuations can separate rows; undated summary amounts cannot
seed a region. Columns use only that region's data: dates form separate lanes,
long digit strings are references, and other text is description. Running
balance arithmetic and exclusive movement lanes determine money roles, trying
both display orders. A lone co-occurring amount/balance pair is provisional until
more arithmetic evidence exists; it does not constitute a passed balance check.

Only nearby headers within the region's horizontal extent refine those roles.
Headers may wrap over three lines and use contained words with currency,
punctuation and parentheticals ignored. Unknown text stays description. Removing
or scrambling headers never prevents detection. `directionConfirmed: false` flags
exclusive money lanes whose debit/credit orientation lacks header or arithmetic
evidence. Transaction/purchase date tokens (including abbreviations) select the
primary date; posting/process/value/booking/settlement tokens name secondary dates.
Without a decisive header, a lane whose dates are never later than the other lane
becomes primary; ties or contradictory evidence retain the leftmost lane. The other
lane becomes `secondaryDate` / `secondaryDateRaw`; references preserve exact digits.
Entry assembly uses document evidence: dated text before
the first amount and relative spacing within/between entries distinguish amounts
on the first line from amounts on the last line. Short type codes stay with their
entry; descriptions retain line breaks. An amount with neither its own date nor
an entry description cannot create a transaction. Undated label/amount lines away
from the region's money lanes are excluded before column and row detection.

Rows retain PDF page and line IDs, amount text, and sign provenance. Page geometry
uses PDF coordinates (origin at the bottom left), including column ranges, money
right edges, page size, and original text items for later boundary editing.

Import the pure checker without PDF.js or ExcelJS:

```ts
import { recompute, swapDebitCredit, type StatementTable } from '@repo/bank-pdf-to-excel';
const checked = recompute(editedTable);
const reversed = swapDebitCredit(checked); // Pure; keeps printed totals and rechecks.
```

Edit `debit`, `credit`, or `balance` using integers or null. `recompute` clones rows,
retains their IDs and sign provenance, and returns new check counts. It respects
edited directions; an inferred row never becomes `ok` merely because it was edited.
For a fresh unsigned amount with both sides null, the checker can infer a direction
from its `amount` magnitude. It does not solve ambiguous combinations of signs.

Balances are interpreted as the balance **after** the transaction. Reverse display
order is traversed backwards without changing exported order. A printed balance
proves the sum of all rows since the preceding printed balance; it cannot prove
the internal ordering of that group. All group members receive the group result.
No opening balance leaves the first group unchecked. Balance labels combine the
word `balance` with start/end tokens anywhere on the page, including intervening
words; `running total` alone is a column heading, never boundary metadata.
Conventional brought/carried-forward labels also remain supported. When multiple
boundaries exist, candidates reconciling with the chronological first/last rows
take priority. Without row balances, opening/closing candidates use the net sum.

The table records `accountKind` (`deposit`, `card`, or `unknown`) and the document
labels used in `accountKindEvidence`. Credit limits, minimum payments, card account
headings and combined previous/new balance plus payments/purchases summaries supply
card evidence. Checking/savings labels and transaction running balances supply
deposit evidence. Insufficient evidence remains explicit as `unknown`.

Section headings supply direction, outranking printed signs. Card payments and
credits populate credit; purchases, fees and interest populate debit. Card balances
follow previous + debits − credits = new; deposit balances follow opening + credits
− debits = closing. Signed card amounts without sections follow liability signs. Total lines are excluded
from rows and stored with section row IDs so edits can recompute their sums.
Section totals and account-appropriate balance arithmetic are recorded separately
in `checkSummary.aggregateChecks`, with expected/actual values and nullable matches.
Any row or aggregate mismatch reports `failed`. Otherwise, at least one checked or
inferred row reports `passed`; unchecked rows are counted and still need review.
When only aggregates verify, the status is `totals-verified`, including partial
aggregate coverage. `unavailable` means nothing could be verified. Without printed
row balances, rows remain `unchecked`, and `groupsChecked` remains zero.
This proves arithmetic consistency, not correct extraction of dates or descriptions.

## Export and startup

CSV uses UTF-8 and RFC 4180 escaping with ISO dates and exact decimal strings.
Formula-like descriptions receive a single quote. XLSX stores descriptions as
string cells, dates as Excel dates, and money as numeric cells. Mismatch rows use
a red fill. Secondary dates and reference columns appear only when present in the
statement; references remain text to preserve leading zeros and long digit runs.
Both formats enforce the manifest's free page allowance and return
`{ exportedRows, totalRows, truncated }`.

ExcelJS 4.4.0 (MIT) is imported dynamically inside the XLSX operation using its
self-contained browser bundle; it also runs in Node. The browser worker caches
its source bytes before signaling readiness and imports a local Blob module only
on export. This allows exports after disconnection without evaluating ExcelJS
while parsing. Vite emits that browser source exactly once; the Node fallback uses
a runtime module specifier so it cannot add a second bundled copy. Build metadata
checks repeated large dependency modules, including raw URL assets, and prevents
ExcelJS references in initial tool HTML or its static module graph. The browser bundle is tested in an isolated JavaScript context
without Node globals, a DOM, or fetch, in addition to the actual Node worker test.
The Node-only unzipper dependency is pinned by a root override to 0.12.3 (MIT),
avoiding the old dependency chain's missing/ambiguous license metadata. The
third-party closure remains audited and recorded in the manifest.

Redaction requires the `redact` entitlement and masks long digit runs, IBANs, email
addresses, and phone numbers in descriptions and reference fields. It is a heuristic, can mask other
numeric references, and does not remove names. Review redacted files before sharing.

## Known limitations requiring real-statement evaluation

- Scans, encrypted PDFs, rotated/vertical text, and broken or missing font mappings.
- Multiple accounts/currencies or side-by-side transaction blocks. Sequential tables
  and sections on the same page are supported.
- Headers beyond three lines or outside the supported vocabulary, unusual column
  roles, overlapping descriptions and numeric columns, and descriptions continued
  across page boundaries. Only one secondary date and one reference column are supported.
- Non-English dates and headers, and ambiguous dates with neither useful period
  text nor monotonic evidence. Account-kind detection is evidence-based and may
  remain undetermined; swapping directions corrects rows but retains account evidence.
- Mixed first-line/last-line entry conventions within one document, or undated
  entries with indistinguishable spacing and no other boundary evidence.
- Zero- or three-decimal currencies, integer-only money columns, and mixed decimal
  conventions or sign conventions in one statement.
- Statements that print the balance before a transaction, interest accrual sections,
  pending entries mixed into posted transactions, or internal group order changes.
- Ambiguous mixed-sign groups with only end-of-day balances; these stay unchecked.
- Individual intermediate brought/carried-forward balances are captured as boundary
  labels, but are not retained as independent checkpoints; the first opening and
  final closing values are used for document-level verification.

The 60-page performance test creates 2,400 transactions in memory. A separate
100,000-item grouping guard catches unbounded all-pairs baseline searches. No real
statement accuracy claim or benchmark is published in the manifest.

## Changes outside this package

The task explicitly requested private workspace licenses and generic worker boot.
Accordingly the root LICENSE was removed; root/core/web package metadata, the lock
file, and the third-party audit were updated. Core now exports `bootToolWorker`,
and the web worker provides only dependency setup plus that shared lifecycle call.
The public sample was regenerated. The existing root engine test was updated for
the new artifact and implemented export; no core contract changes were made.


## Statement workspace

Intake automatically runs `parse` in the worker. Cancel returns to intake through
`host.reset()`, which cancels outstanding worker requests. The UI reads and removes
the table artifact after loading it. Cell edits and row actions use the pure
`recompute` function on the main thread; the history keeps 60 immutable snapshots
and shares unchanged page geometry. Problems first changes presentation only:
merge and insert always use the original statement order.

The grid renders at most 16 fixed-height data rows, including overscan, regardless
of the document row count. Arrow keys move between cells; Enter or double click
starts editing with the existing text selected, Escape cancels, and Tab saves and
moves. A valid draft also saves when focus leaves the cell; an invalid draft is
cancelled without changing the original or adding an edited mark. Validation lives
in a fixed reserved area and describes the input, so rows do not move on an error.
The summary shows detected account kind, and Swap debits and credits is one
undoable action. Optional secondary dates and references also appear in the grid. Dates use ISO input; amounts use the parser's money
reader and the statement's decimal convention. Debit and credit columns store
magnitudes. Editing either makes the direction explicit instead of retaining an
inferred direction. Ctrl/Cmd+Z, Ctrl+Y and Ctrl/Cmd+Shift+Z operate on history when
focus is outside a text input. Enter in the row actions cell reaches its buttons;
Escape returns to the grid cell.

Fix columns displays extracted text geometry without a PDF display layer. Its
boundary handles support pointer dragging and Left/Right keys (Shift moves farther).
The extra parse input is `application/x-statement-columns+json`:

```json
{"version":1,"width":612,"columns":[{"role":"date","xMin":0,"xMax":120},{"role":"description","xMin":120,"xMax":400},{"role":"amount","xMin":400,"xMax":612}]}
```

Ranges partition the reference width and scale proportionally on every page.
Roles other than description and ignore must be unique, with a date role and at
least one amount role.
Manual ranges take precedence over both header roles and numeric alignment
heuristics. Ignored text is excluded from transaction fields. The `inspect`
operation makes page geometry available after `no-table-found`; a PDF without a
text layer cannot be repaired by moving columns. Applying columns or changing
date order reparses the original PDF and replaces current edits.

Export writes the current reviewed table to the FileStore, invokes `export`, then
removes temporary input and download artifacts. Editing is paused while exporting.
Redact unlock and a truncated export's all-pages unlock resume the requested export
when the host reports success. Checkout itself remains the shell's existing preview.
All workspace strings and export headings live in `content.en.ui`; `resolveContent`
provides locale and preset fallbacks for the workspace, shell and generated pages.

DOM component tests cover the editing, history, ordering, export and unlock flows,
plus keyboard navigation, validation, cancellation, reparse and 3,000-row
virtualization. Actual pointer dragging, mobile layout and horizontal overflow,
screen reader output, and native browser download dialogs still require browser QA.
