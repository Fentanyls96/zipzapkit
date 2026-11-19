# Real spreadsheet exports (reader corpus)

Workbooks written by other software, with expected CSV output reviewed by the planner. `expected/` is protected:
executors may not edit it.

| File | Made by | How |
| --- | --- | --- |
| `libreoffice-mixed.xlsx` | LibreOffice (headless) | `soffice --headless --convert-to xlsx source/libreoffice-mixed.fods`: dates, formulas with cached values, a #DIV/0! error, leading zeros, formula-like text, a two-line cell, a percentage, a boolean, a hidden sheet, a sparse sheet 30 columns wide |
| `../sheets.xlsx` | ExcelJS (existing fixture) | `fixtures/generate.mjs` |

Expected output is what the ExcelJS-based reader produced on 2026-11-20, checked by eye. The new reader must match it
byte for byte unless a difference is listed, with a reason, in `allowed-differences.json` and approved by the planner.
Files saved by Microsoft Excel and Apple Numbers are still wanted: the owner can export them and add them here.
