import type { ToolManifest } from '@repo/core/contract';
export const manifest: ToolManifest = {
  "id": "sheet-kit",
  "version": "0.1.0",
  "category": "cad-data",
  "status": "beta",
  "related": [],
  "accepts": {
    "types": [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/csv",
      "text/tab-separated-values",
      "application/json",
      "application/x-ndjson"
    ],
    "extensions": [
      ".xlsx",
      ".csv",
      ".tsv",
      ".json",
      ".ndjson",
      ".jsonl"
    ],
    "maxFiles": 50,
    "maxBytes": 400000000
  },
  "operations": [
    {
      "id": "xlsx-csv",
      "input": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "csv-xlsx",
      "input": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "csv-json",
      "input": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "application/json"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "json-csv",
      "input": [
        "application/json",
        "application/x-ndjson"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "table-csv",
      "input": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "combine",
      "input": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "split",
      "input": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "clean",
      "input": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "output": [
        "text/csv",
        "application/zip"
      ],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    },
    {
      "id": "inspect",
      "input": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values",
        "application/json",
        "application/x-ndjson"
      ],
      "output": [],
      "params": {
        "previewOnly": {
          "type": "boolean",
          "default": false,
          "url": false
        },
        "mode": {
          "type": "enum",
          "values": [
            "xlsx-csv",
            "csv-xlsx",
            "csv-json",
            "json-csv",
            "table-csv",
            "combine",
            "split",
            "clean",
            "inspect"
          ],
          "default": "inspect"
        },
        "encoding": {
          "type": "enum",
          "values": [
            "auto",
            "utf-8",
            "utf-16le",
            "utf-16be",
            "windows-1252",
            "windows-1251",
            "iso-8859-2"
          ],
          "default": "auto"
        },
        "delimiter": {
          "type": "enum",
          "values": [
            "auto",
            ",",
            "\t",
            ";",
            "|"
          ],
          "default": "auto"
        },
        "quote": {
          "type": "enum",
          "values": [
            "auto",
            "\"",
            "'"
          ],
          "default": "auto"
        },
        "detectTypes": {
          "type": "boolean",
          "default": false
        },
        "sheets": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "trim": {
          "type": "boolean",
          "default": true
        },
        "empty": {
          "type": "boolean",
          "default": true
        },
        "duplicates": {
          "type": "boolean",
          "default": true
        },
        "columns": {
          "type": "string",
          "maxLength": 10000,
          "default": "",
          "url": false
        },
        "splitMode": {
          "type": "enum",
          "values": [
            "rows",
            "value"
          ],
          "default": "rows"
        },
        "every": {
          "type": "number",
          "min": 1,
          "max": 1048575,
          "default": 10000
        },
        "column": {
          "type": "string",
          "maxLength": 1000,
          "default": "",
          "url": false
        }
      }
    }
  ],
  "actions": [
    {
      "id": "xlsx-csv",
      "operation": "xlsx-csv",
      "params": {
        "mode": "xlsx-csv"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 80,
      "presetId": "xlsx-to-csv"
    },
    {
      "id": "csv-xlsx",
      "operation": "csv-xlsx",
      "params": {
        "mode": "csv-xlsx"
      },
      "accepts": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 1,
      "maxFiles": 20,
      "rank": 81,
      "presetId": "csv-to-xlsx"
    },
    {
      "id": "csv-json",
      "operation": "csv-json",
      "params": {
        "mode": "csv-json"
      },
      "accepts": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 82,
      "presetId": "csv-to-json"
    },
    {
      "id": "json-csv",
      "operation": "json-csv",
      "params": {
        "mode": "json-csv"
      },
      "accepts": [
        "application/json",
        "application/x-ndjson"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 83,
      "presetId": "json-to-csv"
    },
    {
      "id": "combine",
      "operation": "combine",
      "params": {
        "mode": "combine"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 2,
      "maxFiles": 50,
      "rank": 84,
      "presetId": "merge-csv"
    },
    {
      "id": "split",
      "operation": "split",
      "params": {
        "mode": "split"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 85,
      "presetId": "split-csv"
    },
    {
      "id": "clean",
      "operation": "clean",
      "params": {
        "mode": "clean"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 86,
      "presetId": "remove-duplicate-rows"
    },
    {
      "id": "combine-sheets",
      "operation": "combine",
      "params": {
        "mode": "combine"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 87,
      "presetId": "merge-csv"
    },
    {
      "id": "table-csv",
      "operation": "table-csv",
      "params": {
        "mode": "table-csv"
      },
      "accepts": [
        "text/csv",
        "text/tab-separated-values"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 89,
      "presetId": "tsv-to-csv"
    },
    {
      "id": "inspect",
      "operation": "inspect",
      "params": {
        "mode": "inspect"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "text/tab-separated-values",
        "application/json",
        "application/x-ndjson"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 95
    }
  ],
  "features": [],
  "freeLimits": {
    "workbookBytes": 50000000,
    "rowChars": 4000000,
    "columns": 16384,
    "splitFiles": 500,
    "duplicateRows": 250000
  },
  "requires": [],
  "assets": [],
  "network": "none",
  "samples": [],
  "presets": [
    {
      "id": "xlsx-to-csv",
      "slug": "xlsx-to-csv",
      "params": {
        "mode": "xlsx-csv"
      },
      "content": {
        "en": {
          "title": "Excel to CSV",
          "h1": "Excel to CSV.",
          "tagline": "Turn workbook sheets into CSV files.",
          "description": "Choose the sheets you need from your workbook. Each selected sheet becomes a CSV, and several arrive in a ZIP. Cells use stored values; formulas are not recalculated. Check the preview before saving, especially dates and formula results. Your original workbook stays as it was, on this device. Choose one file or several; get separate results and a ZIP.",
          "answer": "Excel to CSV reads XLSX workbooks on this device and exports worksheets as CSV. Several workbooks run separately, with individual results and one ZIP; multiple sheets within a workbook are packaged together. Cells use stored values and formulas are not recalculated. Review dates and formula results. A failed workbook does not stop the others.",
          "steps": [
            "Turn workbook sheets into CSV files.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "What will I get?",
              "a": "Choose the sheets you need from your workbook. Each selected sheet becomes a CSV, and several arrive in a ZIP."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "csv-to-xlsx",
      "slug": "csv-to-xlsx",
      "params": {
        "mode": "csv-xlsx"
      },
      "content": {
        "en": {
          "title": "CSV to Excel",
          "h1": "CSV to Excel.",
          "tagline": "Put your tables into one workbook.",
          "description": "Bring CSV or TSV files into one Excel workbook, with a sheet for each file. Text stays text unless you choose number and date detection. ZIP codes, phone numbers and long IDs keep their characters. Tables that exceed a sheet’s row limit continue on another sheet without dropping rows.",
          "answer": "Bring CSV or TSV files into one Excel workbook, with a sheet for each file. Text stays text unless you choose number and date detection. ZIP codes, phone numbers and long IDs keep their characters. Tables that exceed a sheet’s row limit continue on another sheet without dropping rows.",
          "steps": [
            "Put your tables into one workbook.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {
              "q": "What will I get?",
              "a": "Bring CSV or TSV files into one Excel workbook, with a sheet for each file. Text stays text unless you choose number and date detection."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "csv-to-json",
      "slug": "csv-to-json",
      "params": {
        "mode": "csv-json"
      },
      "content": {
        "en": {
          "title": "CSV to JSON",
          "h1": "CSV to JSON.",
          "tagline": "Turn table rows into JSON objects.",
          "description": "Convert CSV rows into a JSON array of objects on this device. The first row supplies the keys, and cell values remain strings. Check the detected delimiter and encoding before converting. Repeated or blank column names need fixing first, so one field cannot silently replace another in the result. Choose one file or several; get separate results and a ZIP.",
          "answer": "CSV to JSON reads tables on this device and writes arrays of objects. The first row supplies keys and cell values remain strings; repeated or blank column names are rejected. Several files run separately with individual downloads and one ZIP. Detection uses encoding and delimiter defaults; review uncertain input separately. Failed files do not stop others.",
          "steps": [
            "Turn table rows into JSON objects.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "What will I get?",
              "a": "Convert CSV rows into a JSON array of objects on this device. The first row supplies the keys, and cell values remain strings."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "json-to-csv",
      "slug": "json-to-csv",
      "params": {
        "mode": "json-csv"
      },
      "content": {
        "en": {
          "title": "JSON to CSV",
          "h1": "JSON to CSV.",
          "tagline": "Give your JSON a table shape.",
          "description": "Turn an array of objects or newline separated JSON objects into CSV. Nested fields become dotted column names, and arrays keep their JSON text. The table includes keys found across all rows. Colliding dotted names are reported for review. Missing values become empty cells, and formula starters are protected by default. Choose one file or several; get separate results and a ZIP.",
          "answer": "JSON to CSV reads arrays of objects or newline separated JSON on this device. Nested fields become dotted columns; arrays retain JSON text, and missing values become empty cells. Dotted name collisions are rejected and formula starters are protected by default. Several files produce independent results and one ZIP. A failed file does not stop the others.",
          "steps": [
            "Give your JSON a table shape.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "What will I get?",
              "a": "Turn an array of objects or newline separated JSON objects into CSV. Nested fields become dotted column names, and arrays keep their JSON text."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "tsv-to-csv",
      "slug": "tsv-to-csv",
      "params": {
        "mode": "table-csv",
        "delimiter": "\t"
      },
      "content": {
        "en": {
          "title": "TSV to CSV",
          "h1": "TSV to CSV.",
          "tagline": "Swap tabs for commas. Keep text.",
          "description": "Convert a tab separated table into comma separated CSV on this device. Quoted tabs and line breaks stay inside their cells. Check the detected encoding, quotes and line endings before saving. Text values keep their characters; formula starters receive protection by default. Rows with different column counts are reported for review. Choose one file or several; get separate results and a ZIP.",
          "answer": "TSV to CSV reads tab separated tables on this device. Quoted tabs and line breaks stay inside cells; text values keep their characters and formula starters receive protection by default. Rows with inconsistent column counts are rejected. Several files run separately with individual downloads and one ZIP. Review uncertain encoding separately; a failed file does not stop others.",
          "steps": [
            "Swap tabs for commas. Keep text.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "What will I get?",
              "a": "Convert a tab separated table into comma separated CSV on this device. Quoted tabs and line breaks stay inside their cells."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "merge-csv",
      "slug": "merge-csv",
      "params": {
        "mode": "combine"
      },
      "content": {
        "en": {
          "title": "Combine CSV files",
          "h1": "Combine CSV files.",
          "tagline": "Bring matching tables into one file.",
          "description": "Combine CSV, TSV or workbook sheets into a single CSV table on this device. Columns are matched by heading, so tables with a different column order still line up. A heading found in only some tables gets blank cells in the others. Headers appear once in the result, and rows keep the chosen file order.",
          "answer": "Combine CSV, TSV or workbook sheets into a single CSV table on this device. Columns are matched by heading, so tables with a different column order still line up. A heading found in only some tables gets blank cells in the others. Headers appear once in the result, and rows keep the chosen file order.",
          "steps": [
            "Bring matching tables into one file.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {
              "q": "What will I get?",
              "a": "Combine CSV, TSV or workbook sheets into a single CSV table on this device. Columns are matched by heading, so a different column order is fine."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "split-csv",
      "slug": "split-csv",
      "params": {
        "mode": "split"
      },
      "content": {
        "en": {
          "title": "Split CSV",
          "h1": "Split CSV.",
          "tagline": "Give each part its own CSV.",
          "description": "Split one CSV, TSV or workbook sheet into several CSV files in a ZIP. Choose a row count for each part, or group rows by a column’s value. Each file keeps the header. Group values remain in the data, while safe numbered file names avoid collisions and path characters.",
          "answer": "Split one CSV, TSV or workbook sheet into several CSV files in a ZIP. Choose a row count for each part, or group rows by a column’s value. Each file keeps the header. Group values remain in the data, while safe numbered file names avoid collisions and path characters.",
          "steps": [
            "Give each part its own CSV.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {
              "q": "What will I get?",
              "a": "Split one CSV, TSV or workbook sheet into several CSV files in a ZIP. Choose a row count for each part, or group rows by a column’s value."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "remove-duplicate-rows",
      "slug": "remove-duplicate-rows",
      "params": {
        "mode": "clean"
      },
      "content": {
        "en": {
          "title": "Remove duplicate rows",
          "h1": "Remove duplicate rows.",
          "tagline": "Keep one copy of each row.",
          "description": "Remove exact duplicate rows from one CSV, TSV or workbook sheet on this device. Choose whether to trim spaces and remove empty rows first, then select the columns to keep. The workspace shows how many rows each step removed. Duplicate checks compare complete rows before the chosen columns are saved.",
          "answer": "Remove exact duplicate rows from one CSV, TSV or workbook sheet on this device. Choose whether to trim spaces and remove empty rows first, then select the columns to keep. The workspace shows how many rows each step removed. Duplicate checks compare complete rows before the chosen columns are saved.",
          "steps": [
            "Keep one copy of each row.",
            "Check the preview and your choices.",
            "Download a copy to keep."
          ],
          "faq": [
            {
              "q": "What will I get?",
              "a": "Remove exact duplicate rows from one CSV, TSV or workbook sheet on this device. Choose whether to trim spaces and remove empty rows first, then select the columns to keep."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    }
  ],
  "benchmarks": [],
  "dependencies": [
    {
      "name": "@fast-csv/format",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@fast-csv/format",
      "use": "runtime"
    },
    {
      "name": "@fast-csv/parse",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@fast-csv/parse",
      "use": "runtime"
    },
    {
      "name": "@types/node",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@types/node",
      "use": "runtime"
    },
    {
      "name": "archiver",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/archiver",
      "use": "runtime"
    },
    {
      "name": "archiver-utils",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/archiver-utils",
      "use": "runtime"
    },
    {
      "name": "async",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/async",
      "use": "runtime"
    },
    {
      "name": "balanced-match",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/balanced-match",
      "use": "runtime"
    },
    {
      "name": "base64-js",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/base64-js",
      "use": "runtime"
    },
    {
      "name": "bl",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/bl",
      "use": "runtime"
    },
    {
      "name": "bluebird",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/bluebird",
      "use": "runtime"
    },
    {
      "name": "brace-expansion",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/brace-expansion",
      "use": "runtime"
    },
    {
      "name": "buffer",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/buffer",
      "use": "runtime"
    },
    {
      "name": "buffer-crc32",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/buffer-crc32",
      "use": "runtime"
    },
    {
      "name": "compress-commons",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/compress-commons",
      "use": "runtime"
    },
    {
      "name": "concat-map",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/concat-map",
      "use": "runtime"
    },
    {
      "name": "core-util-is",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/core-util-is",
      "use": "runtime"
    },
    {
      "name": "crc-32",
      "spdx": "Apache-2.0",
      "url": "https://www.npmjs.com/package/crc-32",
      "use": "runtime"
    },
    {
      "name": "crc32-stream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/crc32-stream",
      "use": "runtime"
    },
    {
      "name": "dayjs",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/dayjs",
      "use": "runtime"
    },
    {
      "name": "duplexer2",
      "spdx": "BSD-3-Clause",
      "url": "https://www.npmjs.com/package/duplexer2",
      "use": "runtime"
    },
    {
      "name": "end-of-stream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/end-of-stream",
      "use": "runtime"
    },
    {
      "name": "exceljs",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/exceljs",
      "use": "runtime"
    },
    {
      "name": "fast-csv",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/fast-csv",
      "use": "runtime"
    },
    {
      "name": "fflate",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/fflate",
      "use": "runtime"
    },
    {
      "name": "fs-constants",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/fs-constants",
      "use": "runtime"
    },
    {
      "name": "fs-extra",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/fs-extra",
      "use": "runtime"
    },
    {
      "name": "fs.realpath",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/fs.realpath",
      "use": "runtime"
    },
    {
      "name": "glob",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/glob",
      "use": "runtime"
    },
    {
      "name": "graceful-fs",
      "spdx": "BlueOak-1.0.0",
      "url": "https://www.npmjs.com/package/graceful-fs",
      "use": "runtime"
    },
    {
      "name": "ieee754",
      "spdx": "BSD-3-Clause",
      "url": "https://www.npmjs.com/package/ieee754",
      "use": "runtime"
    },
    {
      "name": "immediate",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/immediate",
      "use": "runtime"
    },
    {
      "name": "inflight",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/inflight",
      "use": "runtime"
    },
    {
      "name": "inherits",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/inherits",
      "use": "runtime"
    },
    {
      "name": "isarray",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/isarray",
      "use": "runtime"
    },
    {
      "name": "jsonfile",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/jsonfile",
      "use": "runtime"
    },
    {
      "name": "jszip",
      "spdx": "(MIT OR GPL-3.0-or-later)",
      "url": "https://www.npmjs.com/package/jszip",
      "use": "runtime"
    },
    {
      "name": "lazystream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lazystream",
      "use": "runtime"
    },
    {
      "name": "lie",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lie",
      "use": "runtime"
    },
    {
      "name": "lodash.defaults",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.defaults",
      "use": "runtime"
    },
    {
      "name": "lodash.difference",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.difference",
      "use": "runtime"
    },
    {
      "name": "lodash.escaperegexp",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.escaperegexp",
      "use": "runtime"
    },
    {
      "name": "lodash.flatten",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.flatten",
      "use": "runtime"
    },
    {
      "name": "lodash.groupby",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.groupby",
      "use": "runtime"
    },
    {
      "name": "lodash.isboolean",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isboolean",
      "use": "runtime"
    },
    {
      "name": "lodash.isequal",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isequal",
      "use": "runtime"
    },
    {
      "name": "lodash.isfunction",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isfunction",
      "use": "runtime"
    },
    {
      "name": "lodash.isnil",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isnil",
      "use": "runtime"
    },
    {
      "name": "lodash.isplainobject",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isplainobject",
      "use": "runtime"
    },
    {
      "name": "lodash.isundefined",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.isundefined",
      "use": "runtime"
    },
    {
      "name": "lodash.union",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.union",
      "use": "runtime"
    },
    {
      "name": "lodash.uniq",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/lodash.uniq",
      "use": "runtime"
    },
    {
      "name": "minimatch",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/minimatch",
      "use": "runtime"
    },
    {
      "name": "node-int64",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/node-int64",
      "use": "runtime"
    },
    {
      "name": "normalize-path",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/normalize-path",
      "use": "runtime"
    },
    {
      "name": "once",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/once",
      "use": "runtime"
    },
    {
      "name": "pako",
      "spdx": "(MIT AND Zlib)",
      "url": "https://www.npmjs.com/package/pako",
      "use": "runtime"
    },
    {
      "name": "papaparse",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/papaparse",
      "use": "runtime"
    },
    {
      "name": "path-is-absolute",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/path-is-absolute",
      "use": "runtime"
    },
    {
      "name": "process-nextick-args",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/process-nextick-args",
      "use": "runtime"
    },
    {
      "name": "react",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/react",
      "use": "runtime"
    },
    {
      "name": "readable-stream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/readable-stream",
      "use": "runtime"
    },
    {
      "name": "readdir-glob",
      "spdx": "Apache-2.0",
      "url": "https://www.npmjs.com/package/readdir-glob",
      "use": "runtime"
    },
    {
      "name": "safe-buffer",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/safe-buffer",
      "use": "runtime"
    },
    {
      "name": "saxes",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/saxes",
      "use": "runtime"
    },
    {
      "name": "setimmediate",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/setimmediate",
      "use": "runtime"
    },
    {
      "name": "string_decoder",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/string_decoder",
      "use": "runtime"
    },
    {
      "name": "tar-stream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/tar-stream",
      "use": "runtime"
    },
    {
      "name": "tmp",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/tmp",
      "use": "runtime"
    },
    {
      "name": "universalify",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/universalify",
      "use": "runtime"
    },
    {
      "name": "unzipper",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/unzipper",
      "use": "runtime"
    },
    {
      "name": "util-deprecate",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/util-deprecate",
      "use": "runtime"
    },
    {
      "name": "uuid",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/uuid",
      "use": "runtime"
    },
    {
      "name": "wrappy",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/wrappy",
      "use": "runtime"
    },
    {
      "name": "xmlchars",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/xmlchars",
      "use": "runtime"
    },
    {
      "name": "zip-stream",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/zip-stream",
      "use": "runtime"
    }
  ],
  "content": {
    "en": {
      "title": "Data kit",
      "h1": "Make room for your data.",
      "tagline": "Convert, combine and clean your tables.",
      "description": "Convert Excel, CSV and JSON, combine matching tables, clean rows or split files. Check your data on your device.",
      "answer": "The data kit converts Excel, CSV, TSV and JSON on this device. Preview rows, check detected formatting, combine matching columns, clean tables or split them into files. CSV values stay text in Excel unless you choose detection. Nested JSON uses dotted keys. CSV formula starters are protected by default, and combined tables are matched by heading.",
      "featureList": [
        "All actions free",
        "No file uploads",
        "Text stays text by default"
      ],
      "steps": [
        "Choose a table and an action.",
        "Check the rows and your settings.",
        "Save a copy. Keep your originals."
      ],
      "faq": [
        {
          "q": "Will my IDs stay text?",
          "a": "CSV values stay text in Excel by default. Turn on detection to read plain numbers and ISO dates."
        },
        {
          "q": "What happens to nested JSON?",
          "a": "Objects use dotted column names; arrays keep JSON text. Overlapping dotted names are reported."
        },
        {
          "q": "What if columns differ?",
          "a": "Combine matches columns by heading, so a different order is fine. A heading found in only some tables gets blank cells in the others."
        },
        {
          "q": "Can I choose the encoding?",
          "a": "The workspace shows detected formatting before conversion. Choose an encoding override if the preview looks wrong."
        },
        {
          "q": "How are formulas handled?",
          "a": "CSV exports add an apostrophe before formula starters by default, with an exception for plain signed numbers. XLSX cells use stored values without executing formulas."
        },
        {
          "q": "What are the limits?",
          "a": "Files can be up to 400 MB; opening Excel workbooks is limited to 50 MB. Splits allow up to 500 files, and duplicate removal tracks up to 250000 distinct rows."
        },
        {
          "q": "Can I work offline?",
          "a": "After this tool is ready, processing needs no connection. Large jobs need available local storage."
        }
      ],
      "paramLabels": {
        "previewOnly": "Preview first rows",
        "mode": "Action",
        "keepText": "Cells that start with + − = @",
        "encoding": "Encoding",
        "delimiter": "Delimiter",
        "quote": "Quotes",
        "detectTypes": "Detect numbers and dates",
        "sheets": "Sheets",
        "trim": "Trim spaces",
        "empty": "Remove empty rows",
        "duplicates": "Remove duplicate rows",
        "columns": "Columns",
        "splitMode": "Split by",
        "every": "Rows per file",
        "column": "Group column",
        "auto": "Detect",
        ",": "Comma",
        "\t": "Tab",
        ";": "Semicolon",
        "|": "Pipe",
        "\"": "Double quotes",
        "'": "Single quotes",
        "rows": "Row count",
        "value": "Column value",
        "utf-8": "UTF-8",
        "utf-16le": "UTF-16 LE",
        "utf-16be": "UTF-16 BE",
        "windows-1252": "Windows 1252",
        "windows-1251": "Windows 1251",
        "iso-8859-2": "ISO 8859-2",
        "xlsx-csv": "Excel to CSV",
        "csv-xlsx": "CSV to Excel",
        "csv-json": "CSV to JSON",
        "json-csv": "JSON to CSV",
        "table-csv": "TSV to CSV",
        "combine": "Combine CSV files",
        "split": "Split CSV",
        "clean": "Remove duplicate rows",
        "inspect": "Look inside"
      },
      "ui": {
        "question.split-value": "Which column should group the rows?",
        "help.split-value": "Rows with the same value go into one file.",
        "done.split-value": "Your files are ready.",
        "fileBadgeOther": "FILE",
        "retry": "Try again",
        "question.xlsx-csv": "Which sheets do you want?",
        "help.xlsx-csv": "Choose sheets to turn into CSV files.",
        "buttonPlain.xlsx-csv": "Make CSV files",
        "outcomePlain.xlsx-csv": "You'll get **CSV files** for your chosen sheets.",
        "done.xlsx-csv": "Your files are ready.",
        "question.csv-xlsx": "Does this look right?",
        "help.csv-xlsx": "Check the detected settings and preview before making your Excel file.",
        "buttonPlain.csv-xlsx": "Convert to Excel",
        "outcomePlain.csv-xlsx": "You'll get **one Excel file**.",
        "done.csv-xlsx": "Your Excel file is ready.",
        "question.csv-json": "Does this look right?",
        "help.csv-json": "Check the preview. Each row becomes an object.",
        "buttonPlain.csv-json": "Convert to JSON",
        "outcomePlain.csv-json": "You'll get **one JSON file**.",
        "done.csv-json": "Your file is ready.",
        "question.json-csv": "Does this look right?",
        "help.json-csv": "Check the preview. Objects become rows and columns.",
        "buttonPlain.json-csv": "Convert to CSV",
        "outcomePlain.json-csv": "You'll get **one CSV file**.",
        "done.json-csv": "Your file is ready.",
        "question.table-csv": "Does this look right?",
        "help.table-csv": "Check the preview. Tabs become commas in the saved file.",
        "buttonPlain.table-csv": "Convert to CSV",
        "outcomePlain.table-csv": "You'll get **one CSV file**.",
        "done.table-csv": "Your file is ready.",
        "question.combine": "What order should the tables go in?",
        "help.combine": "Move files into order. Matching columns stack into one table.",
        "buttonPlain.combine": "Combine tables",
        "outcomePlain.combine": "You'll get **one CSV file** with matching columns combined.",
        "done.combine": "Your file is ready.",
        "question.combine-sheets": "Which sheets should go together?",
        "help.combine-sheets": "Choose sheets with matching columns to stack into one table.",
        "buttonPlain.combine-sheets": "Combine sheets",
        "outcomePlain.combine-sheets": "You'll get **one CSV file** with your chosen sheets combined.",
        "done.combine-sheets": "Your file is ready.",
        "question.split": "How many rows belong in each file?",
        "help.split": "Choose rows per file. Each file keeps the column headings.",
        "buttonPlain.split": "Split CSV",
        "outcomePlain.split": "You'll get **CSV files** in one ZIP.",
        "done.split": "Your files are ready.",
        "question.clean": "What needs tidying up?",
        "help.clean": "Choose cleanup options and the columns to keep.",
        "buttonPlain.clean": "Clean up CSV",
        "outcomePlain.clean": "You'll get **one CSV file** with your chosen cleanup applied.",
        "done.clean": "Your file is ready.",
        "question.inspect": "What would you like to check?",
        "help.inspect": "Browse sheets and preview their rows and columns.",
        "buttonPlain.inspect": "Refresh preview",
        "outcomePlain.inspect": "You'll see **a table preview**.",
        "done.inspect": "Your preview is ready.",
        "button.xlsx-csv": "Make {n} CSV files",
        "button.xlsx-csvOne": "Make {n} CSV file",
        "button.combine": "Combine {n} tables",
        "button.combineOne": "Combine {n} table",
        "button.combine-sheets": "Combine {n} sheets",
        "button.combine-sheetsOne": "Combine {n} sheet",
        "button.split": "Split into {n} files",
        "button.splitOne": "Split into {n} file",
        "outcome.xlsx-csv": "You'll get **{n} CSV files** in one ZIP.",
        "outcome.xlsx-csvOne": "You'll get **{n} CSV file**.",
        "outcome.csv-xlsx": "You'll get **one Excel file** with {n} sheets.",
        "outcome.csv-xlsxOne": "You'll get **one Excel file** with {n} sheet.",
        "outcome.split": "You'll get **{n} CSV files** in one ZIP.",
        "outcome.splitOne": "You'll get **{n} CSV file** in one ZIP.",

        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
        "text/csv": "CSV",
        "text/tab-separated-values": "TSV",
        "application/json": "JSON",
        "application/x-ndjson": "NDJSON",
        "application/zip": "ZIP",
        "workspace": "Your data",
        "bubbleIdle": "Drop your tables.",
        "dropHint": "Excel, CSV, TSV or JSON",
        "menuLine": "Convert, combine and clean tables.",
        "openGroup": "Open data",
        "unsupportedNext": "Choose a table or workbook.",
        "accountRequirement": "No account needed.",
        "browserStorage": "Temporary files stay in browser storage or page memory. Start over clears this workspace.",
        "loading": "Opening rows…",
        "working": "Zapping…",
        "ready": "Choose your table",
        "inBox": "{n} tables in the box",
        "inBoxOne": "{n} table in the box",
        "counting": "Counting rows…",
        "partial": "{rows} rows shown",
        "partialOne": "{rows} row shown",
        "previewColumns": "Columns {first} to {last}",
        "refresh": "Refresh",
        "noSelection": "Keep at least one choice.",
        "status": "{rows} rows, {columns} columns",
        "statusOneRow": "{rows} row, {columns} columns",
        "statusOneColumn": "{rows} rows, {columns} column",
        "statusOneRowOneColumn": "{rows} row, {columns} column",
        "removedOne": "{n} duplicate removed",
        "trimmedOne": "{n} row trimmed",
        "emptyRemovedOne": "{n} empty row removed",
        "duplicatesRemovedOne": "{n} duplicate removed",
        "keptOne": "{n} row kept",
        "removed": "{n} duplicates removed",
        "trimmed": "{n} rows trimmed",
        "emptyRemoved": "{n} empty rows removed",
        "duplicatesRemoved": "{n} duplicates removed",
        "kept": "{n} rows kept",
        "convert": "Convert",
        "combine": "Combine",
        "clean": "Clean up",
        "split": "Split",
        "inspect": "Look inside",
        "download": "Download",
        "reset": "Start over",
        "cancel": "Cancel",
        "done": "Done in {time}",
        "help": "Open table help",
        "helpSymbol": "?",
        "helpText": "Text stays text unless you turn on number and date detection.",
        "flattenHelp": "Nested JSON uses dotted keys. Arrays keep their JSON text.",
        "formulaHelp": "CSV formula starters get an apostrophe by default. Excel cells use text values.",
        "optionLabel.keepText.false": "Protect for spreadsheets",
        "optionHelp.keepText.false": "Adds an apostrophe before formula starters so Excel and Google Sheets read them as text.",
        "optionLabel.keepText.true": "Keep exactly",
        "optionHelp.keepText.true": "Keeps phone numbers and text as written for other programs, though a spreadsheet may read some cells as formulas.",
        "typesHelp": "Detection reads plain numbers and ISO dates. Ambiguous dates stay text.",
        "orderHelp": "Tables combine in the order shown.",
        "detected": "Detected: {encoding}, {delimiter}, {quote}, {lineEnding}",
        "encodingGuess": "Encoding is a suggestion. Confirm it or choose an override.",
        "encodingOverride": "Encoding override applied.",
        "delimiterGuess": "Delimiter is a suggestion. Check the preview or choose an override.",
        "noQuotes": "No quoted cells",
        "LF": "LF",
        "CRLF": "CRLF",
        "CR": "CR",
        "mixed": "Mixed line endings",
        "none": "No line endings",
        "bom": "UTF-8 BOM",
        "quoteDouble": "Double quotes",
        "quoteSingle": "Single quotes",
        "text": "Text",
        "number": "Number",
        "date": "Date",
        "boolean": "Boolean",
        "emptyType": "Empty",
        "mixedType": "Mixed",
        "columnFallback": "Column {n}",
        "columnType": "{name}: {type}",
        "previewCells": "Long cells are shortened in this preview.",
        "preview": "First rows",
        "previewNote": "Preview shows the first {n} rows.",
        "previewNoteOne": "Preview shows the first {n} row.",
        "previewOne": "Preview shows the first row.",
        "sheetsLabel": "Choose sheets",
        "columnsLabel": "Keep columns",
        "allSheets": "All sheets",
        "progress": "Reading {done} of {total}",
        "rowDetail": "Row {row}",
        "mismatchDetail": "Columns differ in {table}.",
        "expected": "Expected: {columns}",
        "found": "Found: {columns}",
        "fileOrder": "File order",
        "moveUp": "Move before",
        "moveDown": "Move after",
        "sheetFallback": "Table",
        "sheetName": "sheet",
        "zipName": "tables.zip",
        "csvName": "table.csv",
        "jsonName": "table.json",
        "xlsxName": "tables.xlsx",
        "partName": "part",
        "splitValue": "Group {n}",
        "selection": "{file} / {sheet}",
        "sheetsReady": "{n} sheets ready",
        "sheetsReadyOne": "{n} sheet ready",
        "format": "{n} tables ready",
        "formatOne": "{n} table ready",
        "menuBadge": "XLS", "actionHint.xlsx-csv": "One result per file, plus a ZIP", "action.xlsx-csv": "Excel to CSV",
        "actionHint.csv-xlsx": "Codes and long numbers stay as typed", "action.csv-xlsx": "CSV to Excel",
        "actionHint.csv-json": "One result per file, plus a ZIP", "action.csv-json": "CSV to JSON",
        "actionHint.json-csv": "One result per file, plus a ZIP", "action.json-csv": "JSON to CSV",
        "actionHint.table-csv": "One result per file, plus a ZIP", "action.table-csv": "TSV to CSV",
        "actionHint.combine": "Stack tables with matching columns", "action.combine": "Combine CSV files",
        "actionHint.split": "By row count or by a column", "action.split": "Split CSV",
        "actionHint.clean": "Trim spaces, drop empty and duplicate rows", "action.clean": "Clean up",
        "actionHint.inspect": "Preview rows and columns", "action.inspect": "Look inside",
        "actionHint.combine-sheets": "Stack the sheets into one table", "action.combine-sheets": "Combine sheets"
      },
      "sampleLabels": {},
      "featureLabels": {},
      "limitLabels": {
        "workbookBytes": "Workbook reading limit applies before opening.",
        "rowChars": "Long rows need splitting before opening.",
        "columns": "Excel column limit applies.",
        "splitFiles": "Split file count is limited.",
        "duplicateRows": "Duplicate tracking is limited."
      },
      "errorMessages": {
        "invalid-table": "Couldn’t read this table. Check the file and settings.",
        "ragged-rows": "Some rows have different columns. Check the row shown.",
        "column-mismatch": "These columns can’t be matched. Check for repeated or different headings.",
        "invalid-columns": "Column names are blank or repeated. Fix the header first.",
        "flatten-collision": "Some dotted keys overlap. Rename those JSON keys first.",
        "invalid-json": "Couldn’t read these JSON objects. Check the file.",
        "invalid-options": "Those choices don’t fit. Check your settings.",
        "invalid-encoding": "This encoding doesn’t fit. Choose another encoding.",
        "workbook-limit": "This workbook exceeds the reading limit. Export smaller sheets first.",
        "formula-result-missing": "A formula has no saved result. Recalculate and save the workbook first.",
        "cell-limit": "A cell exceeds Excel’s text limit. Save as CSV instead.",
        "row-limit": "This row exceeds the reading limit. Split long cells first.",
        "column-limit": "This table has too many columns. Choose a narrower table.",
        "group-limit": "This split makes too many files. Choose larger groups.",
        "duplicate-limit": "Duplicate tracking reached its limit. Split the table first.",
        "storage-required": "Local storage is unavailable or full. Free space and try again.",
        "too-many-files": "Too many files were chosen. Choose fewer files.",
        "file-too-large": "This file exceeds the size limit. Choose a smaller file.",
        "cancelled": "Work stopped. Start over when ready.",
        "file-not-found": "The local file was removed. Choose it again.",
        "file-unavailable": "The local file is unavailable. Choose it again.",
        "internal-error": "Couldn’t finish this table. Check the file and try again.",
        "unknown-operation": "That action isn’t available. Start over.",
        "export-failed": "Couldn’t save the download. Try downloading again."
      }
    }
  }
};
export const engineErrorCodes = Object.keys(manifest.content.en.errorMessages);





import {addTableActions} from './wave-c.js';
addTableActions(manifest);
for(const op of manifest.operations)if(op.params.mode?.type==='enum')op.params.mode.values=[...new Set([...op.params.mode.values,'sort','filter','compare','join'])];

// Landing pages: each action page carries its own answer and questions (reviewer audit, 2026-11-17).
for (const [id, page] of Object.entries({"csv-to-xlsx": {"faq": [{"q": "Will ZIP codes and long numbers stay as typed?", "a": "Yes. Cells stay text unless you turn on number and date detection, so ZIP codes, phone numbers and long IDs keep every character."}]}, "merge-csv": {"faq": [{"q": "What if the files have columns in a different order?", "a": "Columns are matched by heading, so the order does not matter. A heading missing from one file leaves blank cells for its rows."}]}, "split-csv": {"faq": [{"q": "Does each part keep the header row?", "a": "Yes. Every file in the ZIP starts with the same header as the original table."}]}, "remove-duplicate-rows": {"faq": [{"q": "What counts as a duplicate?", "a": "Rows whose cells all match exactly. Turn on trimming first if stray spaces should not count as differences."}]}} as Record<string,{answer?:string;steps?:string[];faq:{q:string;a:string}[]}>)) {
  const content = manifest.presets.find(preset => preset.id === id)!.content.en!;
  if (page.answer) content.answer = page.answer;
  if (page.steps) content.steps = page.steps;
  content.faq = [...(content.faq ?? []), ...page.faq];
}

const csvOperationIds = new Set<string>();
for (const op of manifest.operations) {
  if (!op.output.includes('text/csv')) continue;
  op.params = { ...op.params, keepText: { type: 'boolean', default: false, url: false } };
  csvOperationIds.add(op.id);
}

const csvTextFaq = {
  q: 'Why did my phone number gain an apostrophe?',
  a: 'Protect for spreadsheets adds an apostrophe before formula starters by default. Choose Keep exactly to keep numbers such as +86 138 0013 8000 as written in the CSV, which a spreadsheet may read as a formula.',
};
manifest.content.en.faq = [...(manifest.content.en.faq ?? []), csvTextFaq];
for (const preset of manifest.presets) {
  if (!manifest.actions.some(action => action.presetId === preset.id && csvOperationIds.has(action.operation))) continue;
  const content = preset.content.en!;
  content.faq = [...(content.faq ?? []), csvTextFaq];
}
