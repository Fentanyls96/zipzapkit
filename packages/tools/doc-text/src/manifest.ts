import type { ToolManifest } from '@repo/core/contract';
export const manifest: ToolManifest = {
  "id": "doc-text",
  "version": "0.1.0",
  "category": "documents",
  "status": "beta",
  "related": [],
  "accepts": {
    "types": [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/markdown",
      "application/msword"
    ],
    "extensions": [
      ".docx",
      ".md",
      ".markdown",
      ".doc"
    ],
    "maxFiles": 50,
    "maxBytes": 50000000
  },
  "operations": [
    {
      "id": "word",
      "input": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/msword"
      ],
      "output": [
        "text/plain",
        "text/markdown",
        "text/html",
        "application/zip"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": [
            "word",
            "markdown",
            "print"
          ],
          "default": "word"
        },
        "format": {
          "type": "enum",
          "values": [
            "text",
            "md",
            "html"
          ],
          "default": "text"
        }
      }
    },
    {
      "id": "markdown",
      "input": [
        "text/markdown"
      ],
      "output": [
        "text/html"
      ],
      "params": {}
    }
  ],
  "actions": [
    {
      "id": "text",
      "operation": "word",
      "params": {
        "mode": "word",
        "format": "text"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/msword"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 30,
      "presetId": "docx-to-text"
    },
    {
      "id": "md",
      "operation": "word",
      "params": {
        "mode": "word",
        "format": "md"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/msword"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 31,
      "presetId": "docx-to-markdown"
    },
    {
      "id": "html",
      "operation": "word",
      "params": {
        "mode": "word",
        "format": "html"
      },
      "accepts": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/msword"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 32,
      "presetId": "docx-to-html"
    },
    {
      "id": "markdown",
      "operation": "markdown",
      "params": {
        "mode": "markdown"
      },
      "accepts": [
        "text/markdown"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 30
    },
    {
      "id": "print",
      "operation": "markdown",
      "params": {
        "mode": "print"
      },
      "accepts": [
        "text/markdown"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 31,
      "presetId": "markdown-to-pdf"
    }
  ],
  "features": [],
  "freeLimits": {},
  "requires": [],
  "assets": [],
  "network": "none",
  "samples": [],
  "presets": [
    {
      "id": "docx-to-text",
      "slug": "docx-to-text",
      "params": {
        "mode": "word",
        "format": "text"
      },
      "content": {
        "en": {
          "answer": "Word to text reads DOCX documents on this device and exports their words as plain text. Several documents run separately, with individual downloads and one results ZIP. Embedded pictures are packaged beside each document result. Formatting and page layout are not preserved. A failed document does not stop the others; legacy DOC files cannot be read.",
          "title": "Word to text",
          "h1": "Word to text.",
          "tagline": "Keep the words. Choose text.",
          "description": "Read the words from a DOCX as plain text. Document images are extracted into a ZIP; page layout and fonts are left behind. Choose one file or several; get separate results and a ZIP.",
          "steps": [
            "Open your DOCX file.",
            "Export the document as plain text.",
            "Download text and any extracted images."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "Will the text match each page?",
              "a": "Page breaks and layout do not carry over. Text follows the document content order."
            }
          ]
        }
      }
    },
    {
      "id": "docx-to-markdown",
      "slug": "docx-to-markdown",
      "params": {
        "mode": "word",
        "format": "md"
      },
      "content": {
        "en": {
          "answer": "Word to Markdown reads DOCX documents on this device, preserving supported headings, lists, tables, links and emphasis as Markdown. Embedded pictures are packaged beside each result. Choose several documents for individual downloads and one results ZIP; failures are reported per file. Office page layout is not preserved, and legacy DOC files cannot be read.",
          "title": "Word to Markdown",
          "h1": "Word to Markdown.",
          "tagline": "Keep the words. Choose Markdown.",
          "description": "Convert DOCX content into Markdown with headings, emphasis, lists, links and tables. Extracted images sit beside the Markdown in a ZIP. Choose one file or several; get separate results and a ZIP.",
          "steps": [
            "Choose your DOCX document.",
            "Export content as Markdown.",
            "Unzip images beside the Markdown file."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "Are tables included?",
              "a": "Tables become Markdown tables. Page layout and fonts do not carry over."
            }
          ]
        }
      }
    },
    {
      "id": "docx-to-html",
      "slug": "docx-to-html",
      "params": {
        "mode": "word",
        "format": "html"
      },
      "content": {
        "en": {
          "answer": "Word to HTML converts supported DOCX content into sanitized HTML on this device. Headings, lists, tables, links and emphasis are retained; embedded pictures are packaged beside the HTML. Several documents run separately with individual downloads and one results ZIP. Failed files do not stop others. Office page layout and legacy DOC files are not supported.",
          "title": "Word to HTML",
          "h1": "Word to HTML.",
          "tagline": "Keep the words. Choose HTML.",
          "description": "Export DOCX as a clean HTML document. Headings, lists, tables, links and emphasis remain; extracted images are packaged beside it. Choose one file or several; get separate results and a ZIP.",
          "steps": [
            "Choose a DOCX file.",
            "Export it as HTML.",
            "Open the HTML with its images beside it."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "Can the HTML run document scripts?",
              "a": "Scripts and external images are removed. Links remain available when you choose to open them."
            }
          ]
        }
      }
    },
    {
      "id": "markdown-to-pdf",
      "slug": "markdown-to-pdf",
      "params": {
        "mode": "print"
      },
      "content": {
        "en": {
          "title": "Markdown to PDF",
          "h1": "Markdown to PDF.",
          "tagline": "Print the words. Keep a PDF.",
          "description": "Turn Markdown into clean HTML with a print stylesheet. Open your browser’s print dialog and choose Save as PDF; the browser makes the PDF.",
          "steps": [
            "Choose a Markdown file.",
            "Prepare the print view.",
            "Choose Save as PDF in your browser."
          ],
          "faq": [
            {
              "q": "Does this tool write the PDF?",
              "a": "Your browser makes the PDF through printing. Paper size and margins are chosen in its print dialog."
            }
          ]
        }
      }
    }
  ],
  "benchmarks": [],
  "dependencies": [],
  "content": {
    "en": {
      "title": "Document text",
      "h1": "Get the words.",
      "tagline": "Word to text. Markdown to HTML or print.",
      "description": "Export DOCX as text, Markdown or HTML with extracted images. Turn Markdown into clean HTML, or let your browser print it to PDF.",
      "answer": "This tool reads DOCX documents into text, Markdown or HTML on your device. Headings, lists, tables, links and emphasis carry into structured exports, with images saved alongside in a ZIP. Page layout, headers, footers and fonts do not carry over. Markdown becomes HTML; your browser makes the PDF through printing.",
      "featureList": [
        "All features free",
        "No file uploads"
      ],
      "steps": [
        "Choose a DOCX or Markdown file.",
        "Pick the text or HTML output you need.",
        "Download it, or print Markdown through your browser."
      ],
      "faq": [
        {
          "q": "Does Word page layout carry over?",
          "a": "Page layout, headers, footers and fonts do not carry over. This tool exports content, not a matching Word page."
        },
        {
          "q": "Can I use an older .doc file?",
          "a": "Legacy .doc files are not supported. Save it as .docx first."
        },
        {
          "q": "Who makes the Markdown PDF?",
          "a": "Your browser makes the PDF through its print dialog. Choose Save as PDF there."
        },
        {
          "q": "Where do document images go?",
          "a": "Images are extracted alongside the document in a ZIP. Plain text does not include image pixels."
        }
      ],
      "paramLabels": {
        "mode": "Action",
        "word": "Word to text",
        "markdown": "Markdown to HTML",
        "print": "Markdown to PDF",
        "format": "Output format",
        "text": "Text",
        "md": "Markdown",
        "html": "HTML"
      },
      "ui": {
        "question.text": "Want the words from this document?",
        "help.text": "The text is being prepared. Download it when ready.",
        "buttonPlain.text": "Make text",
        "outcomePlain.text": "You'll get **one text file**. Images, if present, come in a ZIP.",
        "done.text": "Your text is ready.",
        "question.md": "Want a Markdown copy?",
        "help.md": "Headings, lists and tables are being prepared for Markdown.",
        "buttonPlain.md": "Make Markdown",
        "outcomePlain.md": "You'll get **one Markdown file**. Images, if present, come in a ZIP.",
        "done.md": "Your file is ready.",
        "question.html": "Want an HTML copy?",
        "help.html": "A web page is being prepared from your document.",
        "buttonPlain.html": "Make HTML",
        "outcomePlain.html": "You'll get **one HTML file**. Images, if present, come in a ZIP.",
        "done.html": "Your file is ready.",
        "question.markdown": "Want an HTML copy?",
        "help.markdown": "A web page is being prepared from your Markdown.",
        "buttonPlain.markdown": "Make HTML",
        "outcomePlain.markdown": "You'll get **one HTML file**.",
        "done.markdown": "Your file is ready.",
        "question.print": "Ready to make a PDF?",
        "help.print": "Prepare the page, then choose Save as PDF when printing.",
        "buttonPlain.print": "Prepare PDF",
        "outcomePlain.print": "You'll get **a printable page** to save as PDF.",
        "done.print": "Your file is ready.",

        "workspace": "Document text",
        "controls": "File controls",
        "help": "Open help",
        "helpSymbol": "?",
        "reset": "Start over",
        "working": "Zapping…",
        "download": "Download",
        "done": "Done in {time}",
        "ready": "Ready",
        "complete": "All yours.",
        "cancel": "Cancel",
        "accountRequirement": "No account needed.",
        "browserStorage": "Temporary files use browser storage. Start over clears this session.",
        "menuLine": "Keep words, export readable documents.",
        "bubbleIdle": "Drop your document.",
        "dropHint": "DOCX or Markdown",
        "openGroup": "Document text",
        "unsupportedNext": "Choose another file.",
        "menuBadge": "DOC", "actionHint.text": "One result per file, plus a ZIP", "action.text": "Word to text",
        "actionHint.md": "One result per file, plus a ZIP", "action.md": "Word to Markdown",
        "actionHint.html": "One result per file, plus a ZIP", "action.html": "Word to HTML",
        "actionHint.markdown": "A clean web page", "action.markdown": "Markdown to HTML",
        "actionHint.print": "Print-ready pages", "action.print": "Markdown to PDF",
        "run": "Export document",
        "print": "Print PDF",
        "printNote": "Your browser makes the PDF. Choose Save as PDF.",
        "helpText": "Page layout, headers, footers and fonts do not carry over. Legacy .doc is not supported; save it as .docx first. Images come in a ZIP alongside the text.",
        "preview": "Document preview",
        "previewEmpty": "Export to see the text.",
        "htmlNote": "The downloaded file is HTML.",
        "printFailed": "The print window was blocked. Allow popups and try again."
      },
      "sampleLabels": {},
      "featureLabels": {},
      "limitLabels": {},
      "errorMessages": {
        "cancelled": "Processing stopped. Start over when ready.",
        "intake-invalid": "Can’t open these files. Choose fewer or smaller files.",
        "file-too-large": "This file exceeds the size limit. Choose a smaller file.",
        "too-many-files": "Too many files were chosen. Choose fewer files.",
        "file-unavailable": "The local file is unavailable. Choose it again.",
        "file-not-found": "The local file was removed. Choose it again.",
        "internal-error": "Couldn’t process the file. Try another file.",
        "unknown-operation": "That action is unavailable. Start over.",
        "export-failed": "Couldn’t save the download. Try downloading again.",
        "invalid-options": "Those settings are invalid. Check your choices.",
        "storage-required": "This result needs browser storage. Use a browser with local storage enabled.",
        "archive-invalid": "Couldn’t read this ZIP. Choose another archive.",
        "archive-locked": "This ZIP is locked. Unlock it in another app first.",
        "archive-unsupported": "This ZIP uses an unsupported format. Save a standard ZIP first.",
        "unsafe-path": "This ZIP has unsafe file paths. Recreate it with relative paths.",
        "archive-size": "Expanded files exceed the size limit. Split the archive first.",
        "archive-ratio": "A file exceeds the 200:1 expansion limit. Recreate the ZIP without compression.",
        "archive-limit": "This ZIP has too many entries. Split the archive first.",
        "legacy-doc": "Legacy .doc is not supported. Save it as .docx first.",
        "document-invalid": "Couldn’t read this document. Save a new DOCX and try again.",
        "document-limit": "This document exceeds the content limit. Split it first.",
        "invalid-encoding": "This Markdown is not UTF-8. Save it as UTF-8 first."
      }
    }
  }
};
export const engineErrorCodes = Object.keys(manifest.content.en.errorMessages);

// Installed production closure, checked by check:licenses.
for (const dependency of [{"name":"fflate","spdx":"MIT","url":"https://www.npmjs.com/package/fflate","use":"runtime"},{"name":"mammoth","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/mammoth","use":"runtime"},{"name":"@xmldom/xmldom","spdx":"MIT","url":"https://www.npmjs.com/package/@xmldom/xmldom","use":"runtime"},{"name":"argparse","spdx":"MIT","url":"https://www.npmjs.com/package/argparse","use":"runtime"},{"name":"sprintf-js","spdx":"BSD-3-Clause","url":"https://www.npmjs.com/package/sprintf-js","use":"runtime"},{"name":"base64-js","spdx":"MIT","url":"https://www.npmjs.com/package/base64-js","use":"runtime"},{"name":"bluebird","spdx":"MIT","url":"https://www.npmjs.com/package/bluebird","use":"runtime"},{"name":"dingbat-to-unicode","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/dingbat-to-unicode","use":"runtime"},{"name":"jszip","spdx":"(MIT OR GPL-3.0-or-later)","url":"https://www.npmjs.com/package/jszip","use":"runtime"},{"name":"lie","spdx":"MIT","url":"https://www.npmjs.com/package/lie","use":"runtime"},{"name":"immediate","spdx":"MIT","url":"https://www.npmjs.com/package/immediate","use":"runtime"},{"name":"pako","spdx":"(MIT AND Zlib)","url":"https://www.npmjs.com/package/pako","use":"runtime"},{"name":"readable-stream","spdx":"MIT","url":"https://www.npmjs.com/package/readable-stream","use":"runtime"},{"name":"core-util-is","spdx":"MIT","url":"https://www.npmjs.com/package/core-util-is","use":"runtime"},{"name":"inherits","spdx":"ISC","url":"https://www.npmjs.com/package/inherits","use":"runtime"},{"name":"isarray","spdx":"MIT","url":"https://www.npmjs.com/package/isarray","use":"runtime"},{"name":"process-nextick-args","spdx":"MIT","url":"https://www.npmjs.com/package/process-nextick-args","use":"runtime"},{"name":"safe-buffer","spdx":"MIT","url":"https://www.npmjs.com/package/safe-buffer","use":"runtime"},{"name":"string_decoder","spdx":"MIT","url":"https://www.npmjs.com/package/string_decoder","use":"runtime"},{"name":"util-deprecate","spdx":"MIT","url":"https://www.npmjs.com/package/util-deprecate","use":"runtime"},{"name":"setimmediate","spdx":"MIT","url":"https://www.npmjs.com/package/setimmediate","use":"runtime"},{"name":"lop","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/lop","use":"runtime"},{"name":"duck","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/duck","use":"runtime"},{"name":"underscore","spdx":"MIT","url":"https://www.npmjs.com/package/underscore","use":"runtime"},{"name":"option","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/option","use":"runtime"},{"name":"path-is-absolute","spdx":"MIT","url":"https://www.npmjs.com/package/path-is-absolute","use":"runtime"},{"name":"xmlbuilder","spdx":"MIT","url":"https://www.npmjs.com/package/xmlbuilder","use":"runtime"},{"name":"marked","spdx":"MIT","url":"https://www.npmjs.com/package/marked","use":"runtime"},{"name":"htmlparser2","spdx":"MIT","url":"https://www.npmjs.com/package/htmlparser2","use":"runtime"},{"name":"domelementtype","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domelementtype","use":"runtime"},{"name":"domhandler","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domhandler","use":"runtime"},{"name":"domutils","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domutils","use":"runtime"},{"name":"dom-serializer","spdx":"MIT","url":"https://www.npmjs.com/package/dom-serializer","use":"runtime"},{"name":"entities","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/entities","use":"runtime"},{"name":"react","spdx":"MIT","url":"https://www.npmjs.com/package/react","use":"runtime"}] as const) if (!manifest.dependencies.some(item => item.name === dependency.name)) manifest.dependencies.push(dependency);

Object.assign(manifest.content.en.ui,{"application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX", "application/msword": "Legacy DOC (save as DOCX first)", "text/markdown": "Markdown", "text/plain": "Text", "text/html": "HTML", "application/zip": "ZIP"});

for(const action of manifest.actions) action.accepts=action.accepts.filter(type=>type!=='application/msword');

manifest.dependencies.push({name:'@fontsource-variable/bricolage-grotesque',spdx:'OFL-1.1',url:'https://fontsource.org/fonts/bricolage-grotesque',use:'font'});

manifest.content.en.ui.helpText+=' Linked images are left out.';

// Landing pages: each action page carries its own answer and questions (reviewer audit, 2026-11-17).
for (const [id, page] of Object.entries({"markdown-to-pdf": {"answer": "Markdown to PDF turns a Markdown file into clean HTML with a print stylesheet, on this device and without uploads. Open your browser's print dialog and choose Save as PDF; the browser writes the PDF, so paper size, margins and page numbers come from that dialog. Raw HTML in the Markdown is sanitised first.", "faq": [{"q": "How do I set paper size and margins?", "a": "Choose them in your browser's print dialog before saving. The print stylesheet adapts the text to the paper you pick."}, {"q": "Are links and code blocks kept?", "a": "Headings, lists, tables, links and code blocks are laid out for print. Raw HTML is sanitised before the page is shown."}]}} as Record<string,{answer?:string;steps?:string[];faq:{q:string;a:string}[]}>)) {
  const content = manifest.presets.find(preset => preset.id === id)!.content.en!;
  if (page.answer) content.answer = page.answer;
  if (page.steps) content.steps = page.steps;
  content.faq = [...(content.faq ?? []), ...page.faq];
}
