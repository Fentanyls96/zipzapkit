import type { ToolManifest } from '@repo/core/contract';
import { offeredEncodings, unsupportedEncodings } from './encodings.js';
import { modes, textActionCopy, textActions, textFormatLabels, textIntake, textOperations, textPresets } from './text-actions.js';

export const engineErrorCodes = ["invalid-json", "invalid-yaml", "invalid-xml", "xml-entities", "xml-name", "xml-shape", "yaml-limit", "too-deep", "file-too-large", "intake-invalid", "invalid-options", "invalid-encoding", "encoding-unsupported", "not-text", "invalid-subtitles", "too-different", "cancelled", "internal-error", "export-failed"] as const;

export const manifest: ToolManifest = {
  "id": "text-kit",
  "version": "0.1.0",
  "category": "cad-data",
  "status": "beta",
  "related": [
    "sheet-kit"
  ],
  "accepts": textIntake,
  "operations": [
    ...textOperations,
    {
      "id": "json",
      "input": [
        "application/json"
      ],
      "output": [
        "application/json"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "jsonMode": {
          "type": "enum",
          "values": [
            "format",
            "minify",
            "validate"
          ],
          "default": "format"
        },
        "indent": {
          "type": "enum",
          "values": [
            "2",
            "4",
            "tab"
          ],
          "default": "2"
        }
      }
    },
    {
      "id": "yaml-json",
      "input": [
        "application/yaml"
      ],
      "output": [
        "application/json"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "yamlVersion": {
          "type": "enum",
          "values": [
            "1.2",
            "1.1"
          ],
          "default": "1.2"
        },
        "indent": {
          "type": "enum",
          "values": [
            "2",
            "4",
            "tab"
          ],
          "default": "2"
        }
      }
    },
    {
      "id": "json-yaml",
      "input": [
        "application/json"
      ],
      "output": [
        "application/yaml"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "indent": {
          "type": "enum",
          "values": [
            "2",
            "4",
            "tab"
          ],
          "default": "2"
        }
      }
    },
    {
      "id": "xml",
      "input": [
        "application/xml"
      ],
      "output": [
        "application/xml"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "xmlMode": {
          "type": "enum",
          "values": [
            "format",
            "minify",
            "validate"
          ],
          "default": "format"
        },
        "indent": {
          "type": "enum",
          "values": [
            "2",
            "4",
            "tab"
          ],
          "default": "2"
        },
        "keepComments": {
          "type": "boolean",
          "default": true
        }
      }
    },
    {
      "id": "xml-json",
      "input": [
        "application/xml"
      ],
      "output": [
        "application/json"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "xmlStyle": {
          "type": "enum",
          "values": [
            "simple",
            "jsonml"
          ],
          "default": "simple"
        },
        "arrays": {
          "type": "enum",
          "values": [
            "auto",
            "always"
          ],
          "default": "auto"
        }
      }
    },
    {
      "id": "json-xml",
      "input": [
        "application/json"
      ],
      "output": [
        "application/xml"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": modes,
          "default": "json"
        },
        "xmlStyle": {
          "type": "enum",
          "values": [
            "simple",
            "jsonml"
          ],
          "default": "simple"
        }
      }
    }
  ],
  "actions": [
    ...textActions,
    {
      "id": "json-formatter",
      "operation": "json",
      "params": {
        "mode": "json",
        "jsonMode": "format"
      },
      "accepts": [
        "application/json"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 50,
      "presetId": "json-formatter"
    },
    {
      "id": "json-validator",
      "operation": "json",
      "params": {
        "mode": "json",
        "jsonMode": "validate"
      },
      "accepts": [
        "application/json"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 51,
      "presetId": "json-validator"
    },
    {
      "id": "minify-json",
      "operation": "json",
      "params": {
        "mode": "json",
        "jsonMode": "minify"
      },
      "accepts": [
        "application/json"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 52,
      "presetId": "minify-json"
    },
    {
      "id": "yaml-to-json",
      "operation": "yaml-json",
      "params": {
        "mode": "yaml-json"
      },
      "accepts": [
        "application/yaml"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 53,
      "presetId": "yaml-to-json"
    },
    {
      "id": "json-to-yaml",
      "operation": "json-yaml",
      "params": {
        "mode": "json-yaml"
      },
      "accepts": [
        "application/json"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 54,
      "presetId": "json-to-yaml"
    },
    {
      "id": "xml-formatter",
      "operation": "xml",
      "params": {
        "mode": "xml",
        "xmlMode": "format"
      },
      "accepts": [
        "application/xml"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 55,
      "presetId": "xml-formatter"
    },
    {
      "id": "xml-to-json",
      "operation": "xml-json",
      "params": {
        "mode": "xml-json"
      },
      "accepts": [
        "application/xml"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 56,
      "presetId": "xml-to-json"
    },
    {
      "id": "json-to-xml",
      "operation": "json-xml",
      "params": {
        "mode": "json-xml"
      },
      "accepts": [
        "application/json"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 57,
      "presetId": "json-to-xml"
    }
  ],
  "features": [],
  "freeLimits": {
    "jsonBytes": 20000000,
    "xmlBytes": 20000000,
    "subtitleBytes": 10000000,
    "encodingBytes": 50000000,
    "compareBytes": 5000000,
    "yamlBytes": 2000000
  },
  "requires": [],
  "assets": [],
  "network": "none",
  "samples": [],
  "presets": [
    ...textPresets,
    {
      "id": "json-formatter",
      "slug": "json-formatter",
      "params": {
        "mode": "json",
        "jsonMode": "format"
      },
      "content": {
        "en": {
          "title": "Format JSON",
          "h1": "Format JSON.",
          "tagline": "Keep data close.",
          "description": "Format JSON files on your device. Keep number literals and string escapes as written.",
          "answer": "JSON formatter adds readable indentation to strict JSON. Number literals, including large integers and original decimal spellings, and string escapes stay as written. Choose spaces or tabs, then download a JSON file. Duplicate keys produce a warning. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your JSON file.",
            "Choose indentation and format JSON.",
            "Download the formatted JSON."
          ],
          "faq": [
            {
              "q": "Will large numbers change?",
              "a": "Number literals and string escapes stay as written. Formatting only changes whitespace between tokens."
            },
            {
              "q": "Does it accept comments?",
              "a": "Comments and trailing commas are refused. Correct the reported line and column, then try again."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "json-validator",
      "slug": "json-validator",
      "params": {
        "mode": "json",
        "jsonMode": "validate"
      },
      "content": {
        "en": {
          "title": "Validate JSON",
          "h1": "Validate JSON.",
          "tagline": "Keep data close.",
          "description": "Check strict JSON on your device. See syntax errors with line and column, without downloading a file.",
          "answer": "JSON validator checks strict JSON on this device and shows whether it is valid. The first offending token is reported with its line and column, starting at one. Duplicate keys are counted separately as a warning. Validation creates no file or ZIP, does not repair input, and accepts a single scalar value.",
          "steps": [
            "Choose your JSON file.",
            "Run the JSON check.",
            "Read the result and error location."
          ],
          "faq": [
            {
              "q": "What does validation return?",
              "a": "The panel shows valid JSON or the first syntax error with its line and column. No file is created."
            },
            {
              "q": "Are duplicate keys valid?",
              "a": "They are allowed by this syntax check but counted in a warning. Review repeated keys before using the data."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "minify-json",
      "slug": "minify-json",
      "params": {
        "mode": "json",
        "jsonMode": "minify"
      },
      "content": {
        "en": {
          "title": "Minify JSON",
          "h1": "Minify JSON.",
          "tagline": "Keep data close.",
          "description": "Remove whitespace between JSON tokens on your device. Keep numeric literals and spaces within strings.",
          "answer": "Minify JSON removes whitespace between tokens on this device and downloads compact JSON. Spaces inside strings, string escapes, large integers and decimal spellings stay as written. The input must be strict JSON, with no comments or trailing commas. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your JSON file.",
            "Minify the JSON.",
            "Download the compact JSON."
          ],
          "faq": [
            {
              "q": "Does minifying change strings?",
              "a": "Spaces and escapes within strings stay as written. Only whitespace between tokens is removed."
            },
            {
              "q": "Will it fix broken JSON?",
              "a": "No repair is attempted. Correct the reported line and column, then try again."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "yaml-to-json",
      "slug": "yaml-to-json",
      "params": {
        "mode": "yaml-json"
      },
      "content": {
        "en": {
          "title": "YAML to JSON",
          "h1": "YAML to JSON.",
          "tagline": "Keep data close.",
          "description": "Convert YAML to JSON on your device. Choose YAML 1.2 or 1.1 and keep large integers.",
          "answer": "YAML to JSON converts configuration files using YAML 1.2 by default. Words such as NO remain strings unless you choose YAML 1.1. Large integers are preserved. Several documents become a JSON array, and unknown tags become plain values with warnings. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your YAML file.",
            "Choose the YAML version.",
            "Convert and download JSON."
          ],
          "faq": [
            {
              "q": "Will NO become a boolean?",
              "a": "YAML 1.2 keeps NO, yes and on as strings. Choose YAML 1.1 to read them as booleans."
            },
            {
              "q": "What happens to custom tags?",
              "a": "Unknown tags become plain values with a warning. No tagged code is executed."
            },
            {
              "q": "What are the YAML limits?",
              "a": "YAML input is limited to 2 MB and 200 levels. Excessive aliases and duplicate keys are refused."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "json-to-yaml",
      "slug": "json-to-yaml",
      "params": {
        "mode": "json-yaml"
      },
      "content": {
        "en": {
          "title": "JSON to YAML",
          "h1": "JSON to YAML.",
          "tagline": "Keep data close.",
          "description": "Convert strict JSON to readable YAML on your device. Keep large integers and quote ambiguous strings.",
          "answer": "JSON to YAML converts strict JSON, preserving integers beyond the safe JavaScript number range. Strings that could become booleans, numbers or null are quoted for YAML compatibility. Long lines are not folded. Choose indentation, then download YAML. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your JSON file.",
            "Choose the YAML indentation.",
            "Convert and download YAML."
          ],
          "faq": [
            {
              "q": "Will yes stay a string?",
              "a": "Strings that look like other types are quoted. This includes yes, no, on, null and numeric strings."
            },
            {
              "q": "Can I indent YAML with tabs?",
              "a": "YAML does not allow tabs for indentation. The tab choice uses two spaces for YAML output."
            },
            {
              "q": "Are decimal spellings preserved?",
              "a": "Large integers are kept exactly. Decimal values use YAML numeric formatting, so decimal formatting may change."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "xml-formatter",
      "slug": "xml-formatter",
      "params": {
        "mode": "xml",
        "xmlMode": "format"
      },
      "content": {
        "en": {
          "title": "Format XML",
          "h1": "Format XML.",
          "tagline": "Keep data close.",
          "description": "Format, minify or check XML on your device. Keep mixed content and preserved spaces.",
          "answer": "XML formatter checks documents before adding indentation or removing whitespace between elements. Mixed content, CDATA, processing instructions and preserved spaces keep their layout. Attributes use double quotes, and character references become characters with XML escaping where needed. Entity declarations and undefined entities are refused. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your XML file.",
            "Choose format, minify or validate.",
            "Download XML or read the check."
          ],
          "faq": [
            {
              "q": "Does formatting change mixed content?",
              "a": "Text alongside elements keeps its spacing and order. CDATA, processing instructions and preserved spaces retain their content."
            },
            {
              "q": "Can it read older encodings?",
              "a": "The encoding declared in XML is used when supported by this browser. Output is UTF-8 with an updated declaration."
            },
            {
              "q": "Are external entities fetched?",
              "a": "No external data is fetched. Entity declarations and undefined entities are refused."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "xml-to-json",
      "slug": "xml-to-json",
      "params": {
        "mode": "xml-json"
      },
      "content": {
        "en": {
          "title": "XML to JSON",
          "h1": "XML to JSON.",
          "tagline": "Keep data close.",
          "description": "Convert XML to JSON on your device. Choose simple objects or JsonML to retain content order.",
          "answer": "XML to JSON converts documents without guessing data types. Simple style keeps the root name, prefixes attributes with @, and groups repeated children into arrays. Text remains strings, including numeric identifiers. JsonML retains elements, attributes, text and their order. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your XML file.",
            "Choose simple objects or JsonML.",
            "Convert and download JSON."
          ],
          "faq": [
            {
              "q": "How are attributes represented?",
              "a": "Simple style prefixes attribute names with @. Text next to attributes or elements uses #text."
            },
            {
              "q": "What does simple style lose?",
              "a": "Comments and the order of mixed content are lost. Choose JsonML to retain the order of elements and text."
            },
            {
              "q": "Can every child be an array?",
              "a": "Choose Always for child arrays. Otherwise only repeated child names become arrays."
            },
            {
              "q": "Does JsonML keep everything?",
              "a": "JsonML retains elements, attributes, text and their order. Comments, processing instructions and CDATA markers are not retained."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    },
    {
      "id": "json-to-xml",
      "slug": "json-to-xml",
      "params": {
        "mode": "json-xml"
      },
      "content": {
        "en": {
          "title": "JSON to XML",
          "h1": "JSON to XML.",
          "tagline": "Keep data close.",
          "description": "Convert JSON to XML on your device. Read simple objects with @attributes or JsonML arrays.",
          "answer": "JSON to XML converts simple objects or JsonML arrays. Simple style reads @ prefixed attributes, repeated children from arrays and #text as text content. Several top level keys receive a root wrapper. JsonML preserves element and text order. Several files get separate results and a ZIP.",
          "steps": [
            "Choose your JSON file.",
            "Choose simple objects or JsonML.",
            "Convert and download XML."
          ],
          "faq": [
            {
              "q": "When is a root wrapper added?",
              "a": "A simple object with several outer keys is wrapped in a root element. A single key becomes the root name."
            },
            {
              "q": "What happens to invalid names?",
              "a": "Keys must be valid XML names. The error identifies the JSON path to rename before trying again."
            },
            {
              "q": "How do I include attributes?",
              "a": "In simple style, prefix attribute keys with @ and use #text for text. JsonML places an attribute object after the element name."
            },
            {
              "q": "Do files leave my device?",
              "a": "Files are processed on this device. No upload or account is needed."
            },
            {
              "q": "Can I choose several files?",
              "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
            }
          ]
        }
      }
    }
  ],
  "benchmarks": [],
  "dependencies": [
    { "name": "chardet", "spdx": "MIT", "url": "https://github.com/runk/node-chardet", "use": "runtime" },
    { "name": "diff", "spdx": "BSD-3-Clause", "url": "https://github.com/kpdecker/jsdiff", "use": "runtime" },
    {
      "name": "jsonc-parser",
      "spdx": "MIT",
      "url": "https://github.com/microsoft/node-jsonc-parser",
      "use": "runtime"
    },
    {
      "name": "yaml",
      "spdx": "ISC",
      "url": "https://github.com/eemeli/yaml",
      "use": "runtime"
    },
    {
      "name": "saxes",
      "spdx": "ISC",
      "url": "https://github.com/lddubeau/saxes",
      "use": "runtime"
    },
    {
      "name": "xmlchars",
      "spdx": "MIT",
      "url": "https://github.com/lddubeau/xmlchars",
      "use": "runtime"
    },
    {
      "name": "fflate",
      "spdx": "MIT",
      "url": "https://github.com/101arrowz/fflate",
      "use": "runtime"
    },
    {
      "name": "react",
      "spdx": "MIT",
      "url": "https://github.com/facebook/react",
      "use": "runtime"
    }
  ],
  "content": {
    "en": {
      "title": "Text tools",
      "h1": "Edit text files.",
      "tagline": "Keep data close.",
      "description": "Convert subtitles, fix text encoding, compare files and format structured data.",
      "answer": "Text tools convert subtitles, shift cue timing, convert text to UTF-8 and compare two files. They also format, check and convert JSON, YAML and XML. JSON formatting keeps number literals and string escapes as written. When you format several data files, download individual results or a ZIP.",
      "featureList": [
        "Files stay on this device",
        "Strict JSON checks",
        "YAML version choices",
        "XML and JSON conversion"
      ],
      "steps": [
        "Choose your text files.",
        "Choose an action and its options.",
        "Read the result or download files."
      ],
      "faq": [
        {
          "q": "Do files leave my device?",
          "a": "Files are processed on this device. No upload or account is needed."
        },
        {
          "q": "Can I choose several files?",
          "a": "Each file runs separately, and a failed file is skipped with its message. Download each result or one ZIP."
        },
        {
          "q": "What are the file limits?",
          "a": "JSON and XML inputs can be up to 20 MB each. YAML input is limited to 2 MB."
        }
      ],
      "paramLabels": {
        ...Object.fromEntries([...offeredEncodings, ...unsupportedEncodings].filter(label => label !== 'auto').map(label => [label, label])),
        "subtitles": "Subtitles",
        "encoding": "Text encoding",
        "compare": "Compare files",
        "subFormat": "Subtitle format",
        "vtt": "WebVTT",
        "srt": "SRT",
        "same": "Keep format",
        "shiftMs": "Shift in milliseconds",
        "fromCue": "Start at cue",
        "sourceEncoding": "Source encoding",
        "bom": "UTF-8 BOM",
        "lineEndings": "Line endings",
        "keep": "Keep line endings",
        "lf": "LF",
        "crlf": "CRLF",
        "ignoreWhitespace": "Ignore whitespace",
        "ignoreCase": "Ignore case",
        "ignoreLineEndings": "Ignore line endings",
        "context": "Context lines",
        "mode": "Action",
        "json": "JSON",
        "yaml-json": "YAML to JSON",
        "json-yaml": "JSON to YAML",
        "xml": "XML",
        "xml-json": "XML to JSON",
        "json-xml": "JSON to XML",
        "jsonMode": "JSON action",
        "xmlMode": "XML action",
        "format": "Format",
        "minify": "Minify",
        "validate": "Validate",
        "indent": "Indentation",
        "2": "Two spaces",
        "4": "Four spaces",
        "tab": "Tabs",
        "yamlVersion": "YAML version",
        "1.2": "YAML 1.2",
        "1.1": "YAML 1.1",
        "xmlStyle": "XML style",
        "simple": "Simple",
        "jsonml": "JsonML",
        "arrays": "Child arrays",
        "auto": "Automatic",
        "always": "Always",
        "keepComments": "Comments"
      },
      "ui": {
        ...textActionCopy,
        ...textFormatLabels,
        "dropHint.application/x-subrip": "SRT subtitles",
        "dropHint.text/vtt": "WebVTT subtitles",
        "dropHint.text/csv": "CSV files",
        "optionHelp.subFormat.vtt": "Save subtitles for a web video player.",
        "optionHelp.subFormat.srt": "Save numbered SRT cues.",
        "optionHelp.subFormat.same": "Keep the original subtitle format.",
        "optionHelp.lineEndings.keep": "Keep the original line breaks.",
        "optionHelp.lineEndings.lf": "Use LF line breaks.",
        "optionHelp.lineEndings.crlf": "Use CRLF line breaks.",
        "optionLabel.bom.true": "Add BOM",
        "optionLabel.bom.false": "Leave BOM out",
        "optionHelp.bom.true": "Mark this file as UTF-8 for Excel.",
        "optionHelp.bom.false": "Save UTF-8 text without a marker.",
        "optionLabel.ignoreWhitespace.true": "Ignore edge spaces",
        "optionLabel.ignoreWhitespace.false": "Compare spaces",
        "optionHelp.ignoreWhitespace.true": "Skip spaces at the start and end of lines.",
        "optionHelp.ignoreWhitespace.false": "Show changes to spaces.",
        "optionLabel.ignoreCase.true": "Ignore case",
        "optionLabel.ignoreCase.false": "Compare case",
        "optionHelp.ignoreCase.true": "Treat uppercase and lowercase letters alike.",
        "optionHelp.ignoreCase.false": "Show changes in letter case.",
        "optionLabel.ignoreLineEndings.true": "Ignore line endings",
        "optionLabel.ignoreLineEndings.false": "Compare line endings",
        "optionHelp.ignoreLineEndings.true": "Treat LF and CRLF alike.",
        "optionHelp.ignoreLineEndings.false": "Show changes between LF and CRLF.",
        "shiftHelp": "Use a negative number to move cues earlier.",
        "detectedEncoding": "Source encoding: {label} ({confidence})",
        "encodingAlternatives": "Other possible encodings: {labels}",
        "encodingReplacements": "Replacement characters: {count}",
        "encodingPreview": "Text preview",
        "compareOriginal": "Original",
        "compareRevised": "Revised",
        "compareSwap": "Swap order",
        "compareNeedsFiles": "Choose the original file and the revised file.",
        "compareIdentical": "The files match with these settings.",
        "downloadPatch": "Download patch",
        "downloadReport": "Download HTML",
        "warning.low-confidence": "The source encoding is uncertain. Check the text before you use it.",
        "warning.removed-cues": "Cues removed before the start: {count}.",
        "warning.dropped-tags": "Subtitle tags removed: {count}.",
        "warning.dropped-style": "Style blocks removed: {count}.",
        "warning.dropped-region": "Region blocks removed: {count}.",
        "warning.dropped-note": "Note blocks removed: {count}.",
        "warning.dropped-cue-settings": "Cues with settings removed: {count}.",
        "bubbleIdle": "Drop it in.",
        "menuLine": "Convert and compare text",
        "menuBadge": "TXT",
        "openGroup": "Open text tools",
        "workspace": "Text tools",
        "working": "Working\u2026",
        "ready": "Ready when you are.",
        "complete": "All yours.",
        "reset": "Start over",
        "download": "Download",
        "retry": "Try again",
        "done": "Done in {time}.",
        "files": "Files",
        "fileBadgeOther": "FILE",
        "fileCountOne": "1 file",
        "fileCount": "{n} files",
        "removeFile": "Remove {name}",
        "removeSymbol": "\u00d7",
        "addFiles": "Add files",
        "privacyLine": "No upload. No account.",
        "dropLabel": "Drop text files",
        "dropHint": "Text, subtitles or data files",
        "dropHint.application/json": "JSON files",
        "dropHint.application/yaml": "YAML files",
        "dropHint.application/xml": "XML files",
        "unsupportedNext": "Choose a supported text or subtitle file.",
        "valid": "Valid.",
        "invalid": "Needs a look.",
        "errorLocation": "Line {line}, column {col}.",
        "errorPath": "JSON path: {path}.",
        "validationResult": "Validation result",
        "validationHelp": "The check creates no download.",
        "validationReady": "Check the file for syntax errors.",
        "warning.duplicate-keys": "Duplicate keys found: {count}. Review repeated keys before using this data.",
        "warning.multiple-documents": "Several YAML documents became one JSON array.",
        "warning.unknown-tags": "Unknown YAML tags became plain values. Review them before using this data.",
        "optionHelp.indent.2": "Use two spaces for each level.",
        "optionHelp.indent.4": "Use four spaces for each level.",
        "optionHelp.indent.tab": "Use tabs; YAML uses two spaces.",
        "optionHelp.jsonMode.format": "Add indentation without changing tokens.",
        "optionHelp.jsonMode.minify": "Remove whitespace between tokens.",
        "optionHelp.jsonMode.validate": "Check syntax and show the result.",
        "optionHelp.xmlMode.format": "Indent elements while keeping text spacing.",
        "optionHelp.xmlMode.minify": "Remove whitespace between elements.",
        "optionHelp.xmlMode.validate": "Check syntax without creating a file.",
        "optionHelp.yamlVersion.1.2": "Keep NO, yes and on as strings.",
        "optionHelp.yamlVersion.1.1": "Read NO, yes and on as booleans.",
        "optionHelp.xmlStyle.simple": "Use named objects with @attributes.",
        "optionHelp.xmlStyle.jsonml": "Keep element and text order in arrays.",
        "optionHelp.arrays.auto": "Use arrays for repeated child names.",
        "optionHelp.arrays.always": "Put every child element in an array.",
        "optionHelp.keepComments.true": "Keep comments in the XML file.",
        "optionHelp.keepComments.false": "Remove comments from the XML file.",
        "optionLabel.keepComments.true": "Keep comments",
        "optionLabel.keepComments.false": "Remove comments",
        "yamlIndentNote": "YAML uses spaces for indentation, even when tabs are selected.",
        "action.json-formatter": "Format JSON",
        "actionHint.json-formatter": "Separate results and a ZIP for several files.",
        "button.json-formatter": "Format JSON",
        "outcome.json-formatter": "You will get a JSON file.",
        "action.json-validator": "Validate JSON",
        "actionHint.json-validator": "Check each file; no download or ZIP.",
        "button.json-validator": "Validate JSON",
        "outcome.json-validator": "The check creates no download.",
        "action.minify-json": "Minify JSON",
        "actionHint.minify-json": "Separate results and a ZIP for several files.",
        "button.minify-json": "Minify JSON",
        "outcome.minify-json": "You will get a JSON file.",
        "action.yaml-to-json": "YAML to JSON",
        "actionHint.yaml-to-json": "Separate results and a ZIP for several files.",
        "button.yaml-to-json": "YAML to JSON",
        "outcome.yaml-to-json": "You will get a JSON file.",
        "action.json-to-yaml": "JSON to YAML",
        "actionHint.json-to-yaml": "Separate results and a ZIP for several files.",
        "button.json-to-yaml": "JSON to YAML",
        "outcome.json-to-yaml": "You will get a YAML file.",
        "action.xml-formatter": "Format XML",
        "actionHint.xml-formatter": "Separate results and a ZIP for several files.",
        "button.xml-formatter": "Format XML",
        "outcome.xml-formatter": "You will get a XML file.",
        "action.xml-to-json": "XML to JSON",
        "actionHint.xml-to-json": "Separate results and a ZIP for several files.",
        "button.xml-to-json": "XML to JSON",
        "outcome.xml-to-json": "You will get a JSON file.",
        "action.json-to-xml": "JSON to XML",
        "actionHint.json-to-xml": "Separate results and a ZIP for several files.",
        "button.json-to-xml": "JSON to XML",
        "outcome.json-to-xml": "You will get a XML file."
      },
      "sampleLabels": {},
      "featureLabels": {},
      "limitLabels": {
        "jsonBytes": "Each JSON input: up to 20 MB",
        "xmlBytes": "Each XML input: up to 20 MB",
        "yamlBytes": "YAML input: up to 2 MB",
        "subtitleBytes": "Subtitles: up to 10 MB",
        "encodingBytes": "Text encoding: up to 50 MB",
        "compareBytes": "Each comparison input: up to 5 MB"
      },
      "errorMessages": {
        "invalid-json": "The JSON syntax could not be read. Correct the reported line and column, then try again.",
        "invalid-yaml": "The YAML has invalid syntax or duplicate keys. Correct the reported line and column, then try again.",
        "invalid-xml": "The XML is malformed. Correct the reported line and column, then try again.",
        "xml-entities": "The XML contains an entity declaration or undefined entity. Remove declarations and replace custom entities with text.",
        "xml-name": "A JSON key is not a valid XML name. Rename the key at the reported path, then try again.",
        "xml-shape": "The JSON structure cannot represent XML. Choose the matching style and use valid text and attributes.",
        "yaml-limit": "The YAML has too many alias expansions or a cycle. Replace aliases with plain values, then try again.",
        "too-deep": "The data is nested beyond the YAML limit. Reduce nesting to 200 levels, then try again.",
        "file-too-large": "The file exceeds this action’s size or line limit. Try a smaller file.",
        "intake-invalid": "The selection does not match this action. Check the file types and count, then try again.",
        "invalid-options": "These options are not supported for this action. Choose the options again, then retry.",
        "invalid-encoding": "The file encoding could not be read. Save it as UTF-8 or correct the XML encoding declaration.",
        "encoding-unsupported": "This encoding cannot be read here. Save the source as UTF-8 in a text editor.",
        "not-text": "The file contains a null character. Choose a plain text file or check its encoding.",
        "invalid-subtitles": "A subtitle cue could not be read. Correct the subtitle format and timestamps.",
        "too-different": "The comparison took too long. Try comparing smaller sections.",
        "cancelled": "The work was cancelled. Choose the file again when you are ready.",
        "internal-error": "The file could not be processed. Try again with a smaller file.",
        "export-failed": "The download could not be saved. Try downloading the result again."
      }
    }
  }
};
