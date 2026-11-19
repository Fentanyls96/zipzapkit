import type { ToolManifest } from '@repo/core/contract';
import { textFileExtensions, textFileTypes } from '@repo/core/text-formats';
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
      "tagline": "Documents to Markdown, text or HTML.",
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
        "menuLine": "Documents to Markdown or text.",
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
        "invalid-encoding": "This text encoding cannot be read. Save it as UTF-8 or UTF-16 with a byte order mark first."
      }
    }
  }
};
export const engineErrorCodes = Object.keys(manifest.content.en.errorMessages);

// Installed production closure, checked by check:licenses.
for (const dependency of [{"name":"saxes","spdx":"ISC","url":"https://www.npmjs.com/package/saxes","use":"runtime"},{"name":"xmlchars","spdx":"MIT","url":"https://www.npmjs.com/package/xmlchars","use":"runtime"},{"name":"fflate","spdx":"MIT","url":"https://www.npmjs.com/package/fflate","use":"runtime"},{"name":"mammoth","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/mammoth","use":"runtime"},{"name":"@xmldom/xmldom","spdx":"MIT","url":"https://www.npmjs.com/package/@xmldom/xmldom","use":"runtime"},{"name":"argparse","spdx":"MIT","url":"https://www.npmjs.com/package/argparse","use":"runtime"},{"name":"sprintf-js","spdx":"BSD-3-Clause","url":"https://www.npmjs.com/package/sprintf-js","use":"runtime"},{"name":"base64-js","spdx":"MIT","url":"https://www.npmjs.com/package/base64-js","use":"runtime"},{"name":"bluebird","spdx":"MIT","url":"https://www.npmjs.com/package/bluebird","use":"runtime"},{"name":"dingbat-to-unicode","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/dingbat-to-unicode","use":"runtime"},{"name":"jszip","spdx":"(MIT OR GPL-3.0-or-later)","url":"https://www.npmjs.com/package/jszip","use":"runtime"},{"name":"lie","spdx":"MIT","url":"https://www.npmjs.com/package/lie","use":"runtime"},{"name":"immediate","spdx":"MIT","url":"https://www.npmjs.com/package/immediate","use":"runtime"},{"name":"pako","spdx":"(MIT AND Zlib)","url":"https://www.npmjs.com/package/pako","use":"runtime"},{"name":"readable-stream","spdx":"MIT","url":"https://www.npmjs.com/package/readable-stream","use":"runtime"},{"name":"core-util-is","spdx":"MIT","url":"https://www.npmjs.com/package/core-util-is","use":"runtime"},{"name":"inherits","spdx":"ISC","url":"https://www.npmjs.com/package/inherits","use":"runtime"},{"name":"isarray","spdx":"MIT","url":"https://www.npmjs.com/package/isarray","use":"runtime"},{"name":"process-nextick-args","spdx":"MIT","url":"https://www.npmjs.com/package/process-nextick-args","use":"runtime"},{"name":"safe-buffer","spdx":"MIT","url":"https://www.npmjs.com/package/safe-buffer","use":"runtime"},{"name":"string_decoder","spdx":"MIT","url":"https://www.npmjs.com/package/string_decoder","use":"runtime"},{"name":"util-deprecate","spdx":"MIT","url":"https://www.npmjs.com/package/util-deprecate","use":"runtime"},{"name":"setimmediate","spdx":"MIT","url":"https://www.npmjs.com/package/setimmediate","use":"runtime"},{"name":"lop","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/lop","use":"runtime"},{"name":"duck","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/duck","use":"runtime"},{"name":"underscore","spdx":"MIT","url":"https://www.npmjs.com/package/underscore","use":"runtime"},{"name":"option","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/option","use":"runtime"},{"name":"path-is-absolute","spdx":"MIT","url":"https://www.npmjs.com/package/path-is-absolute","use":"runtime"},{"name":"xmlbuilder","spdx":"MIT","url":"https://www.npmjs.com/package/xmlbuilder","use":"runtime"},{"name":"marked","spdx":"MIT","url":"https://www.npmjs.com/package/marked","use":"runtime"},{"name":"htmlparser2","spdx":"MIT","url":"https://www.npmjs.com/package/htmlparser2","use":"runtime"},{"name":"domelementtype","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domelementtype","use":"runtime"},{"name":"domhandler","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domhandler","use":"runtime"},{"name":"domutils","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/domutils","use":"runtime"},{"name":"dom-serializer","spdx":"MIT","url":"https://www.npmjs.com/package/dom-serializer","use":"runtime"},{"name":"entities","spdx":"BSD-2-Clause","url":"https://www.npmjs.com/package/entities","use":"runtime"},{"name":"react","spdx":"MIT","url":"https://www.npmjs.com/package/react","use":"runtime"}] as const) if (!manifest.dependencies.some(item => item.name === dependency.name)) manifest.dependencies.push(dependency);

Object.assign(manifest.content.en.ui,{"application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX", "application/msword": "Legacy DOC (save as DOCX first)", "text/markdown": "Markdown", "text/plain": "Text", "text/html": "HTML", "application/zip": "ZIP"});

for(const action of manifest.actions) action.accepts=action.accepts.filter(type=>type!=='application/msword');

manifest.dependencies.push({name:'@fontsource-variable/bricolage-grotesque',spdx:'OFL-1.1',url:'https://fontsource.org/fonts/bricolage-grotesque',use:'font'});

manifest.content.en.ui.helpText+=' Linked images are left out.';

// Documents to Markdown (owner request, 2026-11-17): web pages, e-books, slides, OpenDocument text, notebooks and tables.
const markdownTypes = ["text/html", "application/epub+zip", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/vnd.oasis.opendocument.text", "application/x-ipynb+json", "text/csv", "text/tab-separated-values", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
(manifest.accepts.types as string[]).push(...markdownTypes.filter(type => !manifest.accepts.types.includes(type)));
(manifest.accepts.extensions as string[]).push('.html', '.htm', '.epub', '.pptx', '.odt', '.ipynb', '.csv', '.tsv', '.xlsx');
const wordMode = manifest.operations[0]!.params.mode!; if (wordMode.type === 'enum') (wordMode.values as string[]).push('tomd');
manifest.operations.push({ id: 'tomd', input: markdownTypes, output: ['text/markdown'], params: { mode: wordMode, source: { type: 'enum', values: ['html', 'epub', 'pptx', 'odt', 'ipynb', 'sheet'], default: 'html' } } });
manifest.actions.push(...([{"id": "html-md", "operation": "tomd", "params": {"mode": "tomd", "source": "html"}, "accepts": ["text/html"], "minFiles": 1, "maxFiles": 50, "rank": 33, "presetId": "html-to-markdown"}, {"id": "epub-md", "operation": "tomd", "params": {"mode": "tomd", "source": "epub"}, "accepts": ["application/epub+zip"], "minFiles": 1, "maxFiles": 50, "rank": 34, "presetId": "epub-to-markdown"}, {"id": "pptx-md", "operation": "tomd", "params": {"mode": "tomd", "source": "pptx"}, "accepts": ["application/vnd.openxmlformats-officedocument.presentationml.presentation"], "minFiles": 1, "maxFiles": 50, "rank": 35, "presetId": "pptx-to-markdown"}, {"id": "odt-md", "operation": "tomd", "params": {"mode": "tomd", "source": "odt"}, "accepts": ["application/vnd.oasis.opendocument.text"], "minFiles": 1, "maxFiles": 50, "rank": 36, "presetId": "odt-to-markdown"}, {"id": "ipynb-md", "operation": "tomd", "params": {"mode": "tomd", "source": "ipynb"}, "accepts": ["application/x-ipynb+json"], "minFiles": 1, "maxFiles": 50, "rank": 37, "presetId": "ipynb-to-markdown"}, {"id": "sheet-md", "operation": "tomd", "params": {"mode": "tomd", "source": "sheet"}, "accepts": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv", "text/tab-separated-values"], "minFiles": 1, "maxFiles": 50, "rank": 38, "presetId": "excel-to-markdown"}] as typeof manifest.actions));
manifest.presets.push(...([{"id": "html-to-markdown", "slug": "html-to-markdown", "params": {"mode": "tomd", "source": "html"}, "content": {"en": {"title": "HTML to Markdown", "h1": "HTML to Markdown.", "tagline": "Keep the article. Leave the markup.", "description": "Convert a saved web page or HTML file to Markdown on your device. Headings, links, lists, tables, quotes and code blocks are kept; scripts, styles, navigation, forms and pictures are left out.", "answer": "HTML to Markdown converts a saved web page or HTML file into Markdown on this device, without uploading it. Headings, emphasis, links, lists, tables, quotes and code blocks are kept. Scripts, styles, navigation, footers, forms and pictures are left out, and only web and mail links remain. Several files convert separately, with individual downloads and one ZIP.", "steps": ["Choose saved web pages or HTML files.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "What is left out of the page?", "a": "Scripts, styles, navigation, footers, forms and pictures are removed. The text, headings, links, lists, tables and code stay."}, {"q": "Can I paste a web address?", "a": "No. This tool never fetches a page; save the page from your browser first, then choose the saved file."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "epub-to-markdown", "slug": "epub-to-markdown", "params": {"mode": "tomd", "source": "epub"}, "content": {"en": {"title": "EPUB to Markdown", "h1": "EPUB to Markdown.", "tagline": "A whole book in one text file.", "description": "Convert an EPUB e-book to one Markdown file on your device. Chapters follow the reading order set by the book, with headings, emphasis, lists, tables and links kept. Pictures and styling are left out.", "answer": "EPUB to Markdown converts an e-book into one Markdown file on this device, without uploading it. Chapters follow its reading order, starting with the title. Headings, emphasis, lists, tables and web links are kept; pictures, styling and the contents page are left out. Books with copy protection cannot be read. Several books give separate files and one ZIP.", "steps": ["Choose EPUB files.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "Does it work with protected e-books?", "a": "No. Books with copy protection store their chapters encrypted, so they cannot be read here."}, {"q": "Are pictures included?", "a": "No. The Markdown holds the text only; cover and inline pictures are left out."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "pptx-to-markdown", "slug": "pptx-to-markdown", "params": {"mode": "tomd", "source": "pptx"}, "content": {"en": {"title": "PowerPoint to Markdown", "h1": "PowerPoint to Markdown.", "tagline": "Slides as an outline you can edit.", "description": "Convert a PowerPoint PPTX to Markdown on your device. Each slide becomes a section headed by its title, with bullets by level, tables and speaker notes. Pictures, charts and layout are left out.", "answer": "PowerPoint to Markdown converts a PPTX presentation into one Markdown file on this device, without uploading it. Each slide becomes a section headed by its title, in presentation order. Bullet levels, bold and italic text, tables and speaker notes are kept. Pictures, charts and layout are left out. Several files give separate results and one ZIP.", "steps": ["Choose PPTX presentations.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "Are speaker notes included?", "a": "Yes. Notes appear under their slide as a quoted block."}, {"q": "Can I use an older .ppt file?", "a": "No. Save it as .pptx in your presentation app first, then choose that file."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "odt-to-markdown", "slug": "odt-to-markdown", "params": {"mode": "tomd", "source": "odt"}, "content": {"en": {"title": "ODT to Markdown", "h1": "ODT to Markdown.", "tagline": "Your document as plain, tidy text.", "description": "Convert an OpenDocument Text file from LibreOffice or OpenOffice to Markdown on your device. Headings, bold and italic text, lists, tables and web links are kept. Pictures, comments and page layout are left out.", "answer": "ODT to Markdown converts an OpenDocument Text file, as saved by LibreOffice or OpenOffice, into Markdown on this device, without uploading it. Heading levels, bold and italic text, nested lists, tables and web links are kept. Pictures, comments, footnotes, tracked changes and page layout are left out. Numbered lists become bullet lists. Several documents give separate files and one ZIP.", "steps": ["Choose ODT documents.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "Do numbered lists stay numbered?", "a": "No. Numbered and bulleted lists both become bullet lists, with nesting kept."}, {"q": "What happens to footnotes and comments?", "a": "They are left out, along with tracked changes. The main text is kept as written."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "ipynb-to-markdown", "slug": "ipynb-to-markdown", "params": {"mode": "tomd", "source": "ipynb"}, "content": {"en": {"title": "Jupyter notebook to Markdown", "h1": "Notebook to Markdown.", "tagline": "Prose, code and results in one file.", "description": "Convert a Jupyter notebook to Markdown on your device. Markdown cells stay as written, code cells become fenced code blocks in the notebook language, and text output follows each cell. Nothing is run.", "answer": "Notebook to Markdown converts a Jupyter .ipynb file into one Markdown file on this device, without uploading it. Markdown cells stay as written. Code cells become fenced code blocks labelled with the notebook language, followed by their saved text output and errors. Pictures are left out and nothing is run. Several notebooks give separate files and one ZIP.", "steps": ["Choose notebook files.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "Is the code run?", "a": "No. The tool reads what the notebook already holds, including saved output, and runs nothing."}, {"q": "Are charts and pictures kept?", "a": "No. Only text output and error messages follow each code cell."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "excel-to-markdown", "slug": "excel-to-markdown", "params": {"mode": "tomd", "source": "sheet"}, "content": {"en": {"title": "Excel to Markdown", "h1": "Excel to Markdown.", "tagline": "Sheets as tables you can paste anywhere.", "description": "Convert an Excel workbook to Markdown tables on your device. Each visible sheet becomes a section with its own table. Dates are written as dates, and stored formula results are used.", "answer": "Excel to Markdown converts an XLSX workbook into Markdown tables on this device, without uploading it. Each visible sheet becomes a section named after the sheet, with the first row as its header. Dates are written as dates and formulas show their stored results. Hidden sheets, formatting and charts are left out. Several workbooks give separate files and one ZIP.", "steps": ["Choose Excel workbooks.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "What happens to formulas?", "a": "The table shows the result saved in the workbook. Formulas are not recalculated."}, {"q": "Are hidden sheets included?", "a": "No. Only visible sheets are converted, in workbook order."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}, {"id": "csv-to-markdown", "slug": "csv-to-markdown", "params": {"mode": "tomd", "source": "sheet"}, "content": {"en": {"title": "CSV to Markdown", "h1": "CSV to Markdown.", "tagline": "Rows and columns, ready to paste.", "description": "Convert a CSV or TSV file to a Markdown table on your device. The first row becomes the header. Quoted commas and line breaks stay inside their cells, and the delimiter is detected.", "answer": "CSV to Markdown converts a CSV or TSV file into a Markdown table on this device, without uploading it. The first row becomes the table header. Commas, quotes and line breaks inside quoted cells stay in their cells, and comma, semicolon, tab or pipe delimiters are detected. Values are kept as text, exactly as typed.", "steps": ["Choose CSV or TSV files.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "Which delimiters are read?", "a": "Comma, semicolon, tab and pipe are detected from the first row. TSV files are always read as tab separated."}, {"q": "Are numbers or dates changed?", "a": "No. Every value is kept as text, exactly as it appears in the file."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}}] as typeof manifest.presets));
Object.assign(manifest.content.en.ui, {"action.html-md": "HTML to Markdown", "actionHint.html-md": "One Markdown file per page, plus a ZIP", "question.html-md": "Want this page as Markdown?", "help.html-md": "Text, links, lists, tables and code are kept. Check the preview, then download.", "buttonPlain.html-md": "Make Markdown", "outcomePlain.html-md": "You'll get **one Markdown file**.", "done.html-md": "Your Markdown is ready.", "action.epub-md": "EPUB to Markdown", "actionHint.epub-md": "One Markdown file per book, plus a ZIP", "question.epub-md": "Want this book as Markdown?", "help.epub-md": "Chapters follow the book's reading order. Check the preview, then download.", "buttonPlain.epub-md": "Make Markdown", "outcomePlain.epub-md": "You'll get **one Markdown file**.", "done.epub-md": "Your Markdown is ready.", "action.pptx-md": "PowerPoint to Markdown", "actionHint.pptx-md": "A section per slide with notes, plus a ZIP", "question.pptx-md": "Want these slides as Markdown?", "help.pptx-md": "Each slide becomes a section with its notes. Check the preview, then download.", "buttonPlain.pptx-md": "Make Markdown", "outcomePlain.pptx-md": "You'll get **one Markdown file**.", "done.pptx-md": "Your Markdown is ready.", "action.odt-md": "OpenDocument to Markdown", "actionHint.odt-md": "One Markdown file per document, plus a ZIP", "question.odt-md": "Want this document as Markdown?", "help.odt-md": "Headings, lists and tables are kept. Check the preview, then download.", "buttonPlain.odt-md": "Make Markdown", "outcomePlain.odt-md": "You'll get **one Markdown file**.", "done.odt-md": "Your Markdown is ready.", "action.ipynb-md": "Notebook to Markdown", "actionHint.ipynb-md": "Code and output in blocks, plus a ZIP", "question.ipynb-md": "Want this notebook as Markdown?", "help.ipynb-md": "Code and saved output go into code blocks. Check the preview, then download.", "buttonPlain.ipynb-md": "Make Markdown", "outcomePlain.ipynb-md": "You'll get **one Markdown file**.", "done.ipynb-md": "Your Markdown is ready.", "action.sheet-md": "Table to Markdown", "actionHint.sheet-md": "A Markdown table per sheet, plus a ZIP", "question.sheet-md": "Want this table as Markdown?", "help.sheet-md": "The first row becomes the table header. Check the preview, then download.", "buttonPlain.sheet-md": "Make Markdown", "outcomePlain.sheet-md": "You'll get **one Markdown file**.", "done.sheet-md": "Your Markdown is ready.", "slideHeading": "Slide {n}", "notesHeading": "Notes", "text/html": "HTML", "application/epub+zip": "EPUB", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint", "application/vnd.oasis.opendocument.text": "OpenDocument text", "application/x-ipynb+json": "Jupyter notebook", "text/csv": "CSV", "text/tab-separated-values": "TSV", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel"});
Object.assign(manifest.content.en.paramLabels, { tomd: 'To Markdown', source: 'Source', epub: 'EPUB', pptx: 'PowerPoint', odt: 'OpenDocument text', ipynb: 'Jupyter notebook', sheet: 'Table' });

// One action for a mixed pile of documents: each file goes to the reader for its own kind.
{ const operation = manifest.operations.find(operation => operation.id === 'tomd')!; operation.input = [...operation.input, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]; const source = operation.params.source!; if (source.type === 'enum') (source.values as string[]).push('mixed'); }
manifest.actions.push({ id: 'mixed-md', operation: 'tomd', params: { mode: 'tomd', source: 'mixed' }, accepts: [...markdownTypes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], minFiles: 2, maxFiles: 50, rank: 29, presetId: 'convert-to-markdown' });
manifest.presets.push({"id": "convert-to-markdown", "slug": "convert-to-markdown", "params": {"mode": "tomd", "source": "mixed"}, "content": {"en": {"title": "Convert to Markdown", "h1": "Convert to Markdown.", "tagline": "Mixed documents in. Markdown out.", "description": "Convert Word, PowerPoint, Excel, CSV, EPUB, OpenDocument, HTML and Jupyter notebook files to Markdown on your device. Drop different kinds together and get one Markdown file for each, plus a ZIP.", "answer": "Convert to Markdown turns Word, PowerPoint, Excel, CSV, EPUB, OpenDocument, HTML and Jupyter notebook files into Markdown on this device, without uploading them. Drop different kinds together; each file is converted by its own reader and saved as its own Markdown file, with one ZIP for the set. Pictures and layout are left out. Use PDF to Markdown for PDFs.", "steps": ["Choose documents of any supported kind.", "Wait while each file is converted.", "Download the Markdown files or the ZIP."], "faq": [{"q": "Which files can I convert?", "a": "Word DOCX, PowerPoint PPTX, Excel XLSX, CSV, TSV, EPUB, ODT, HTML and Jupyter notebooks. PDFs have their own PDF to Markdown page."}, {"q": "Can I mix different kinds of files?", "a": "Yes. Each file is read by the converter for its own kind and saved as a separate Markdown file."}, {"q": "What if one file cannot be read?", "a": "That file gets its own error. The other files continue."}, {"q": "Are my files uploaded?", "a": "No. Every file is read and converted in your browser, and nothing is sent to a server."}, {"q": "Why convert documents to Markdown?", "a": "Markdown is plain text that note apps, wikis and AI assistants read well. It keeps headings, lists, tables and links without a heavy file format."}]}}});
Object.assign(manifest.content.en.paramLabels, { mixed: 'Mixed documents' });
Object.assign(manifest.content.en.ui, { 'action.mixed-md': 'Convert to Markdown', 'actionHint.mixed-md': 'Any mix of documents, plus a ZIP', 'question.mixed-md': 'Want these documents as Markdown?', 'help.mixed-md': 'Each file is converted by the reader for its own kind. Check the preview, then download.', 'buttonPlain.mixed-md': 'Make Markdown', 'outcomePlain.mixed-md': "You'll get **one Markdown file**.", 'done.mixed-md': 'Your Markdown is ready.' });

// Rich Text Format joins the Markdown sources (gap closed 2026-11-17).
{ const operation = manifest.operations.find(operation => operation.id === 'tomd')!; operation.input = [...operation.input, 'application/rtf']; const source = operation.params.source!; if (source.type === 'enum') (source.values as string[]).push('rtf');
  (manifest.accepts.types as string[]).push('application/rtf'); (manifest.accepts.extensions as string[]).push('.rtf');
  const mixed = manifest.actions.find(action => action.id === 'mixed-md')!; mixed.accepts = [...mixed.accepts, 'application/rtf']; }
manifest.actions.push({ id: 'rtf-md', operation: 'tomd', params: { mode: 'tomd', source: 'rtf' }, accepts: ['application/rtf'], minFiles: 1, maxFiles: 50, rank: 39, presetId: 'rtf-to-markdown' });
manifest.presets.push({"id": "rtf-to-markdown", "slug": "rtf-to-markdown", "params": {"mode": "tomd", "source": "rtf"}, "content": {"en": {"title": "RTF to Markdown", "h1": "RTF to Markdown.", "tagline": "Rich text in. Plain Markdown out.", "description": "Convert a Rich Text Format file from Word, WordPad or TextEdit to Markdown on your device. Headings, bold and italic text, lists, tables and web links are kept. Pictures, headers, footers and page layout are left out.", "answer": "RTF to Markdown converts a Rich Text Format file, as saved by Word, WordPad or TextEdit, into Markdown on this device, without uploading it. Heading styles, bold and italic text, lists, tables and web links are kept. Pictures, headers, footers, footnotes and page layout are left out. Several documents convert separately, with individual downloads and one ZIP.", "steps": ["Choose RTF documents.", "Check the Markdown preview.", "Download the Markdown file."], "faq": [{"q": "How are headings found?", "a": "Word heading styles and outline levels become headings. In files without them, short lines in clearly larger type become headings."}, {"q": "Do numbered lists stay numbered?", "a": "Yes, when the file stores the number text for each item. Otherwise the items become a bullet list."}, {"q": "Are non-English characters kept?", "a": "Yes. Unicode text and the common Western, Cyrillic, Greek, Chinese, Japanese and Korean code pages are read."}, {"q": "Can I convert several files at once?", "a": "Each file is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}, {"q": "Is my file uploaded?", "a": "No. The file is read and converted in your browser, and nothing is sent to a server."}]}}});
Object.assign(manifest.content.en.paramLabels, { rtf: 'Rich Text Format' });
Object.assign(manifest.content.en.ui, { 'application/rtf': 'RTF' });
Object.assign(manifest.content.en.ui, {"action.rtf-md": "RTF to Markdown", "actionHint.rtf-md": "One Markdown file per document, plus a ZIP", "question.rtf-md": "Want this document as Markdown?", "help.rtf-md": "Headings, lists and tables are kept. Check the preview, then download.", "buttonPlain.rtf-md": "Make Markdown", "outcomePlain.rtf-md": "You'll get **one Markdown file**.", "done.rtf-md": "Your Markdown is ready."});
{ const hub = manifest.presets.find(preset => preset.id === 'convert-to-markdown')!.content.en!; Object.assign(hub, {"description": "Convert Word, PowerPoint, Excel, CSV, EPUB, OpenDocument, RTF, HTML and Jupyter notebook files to Markdown on your device. Drop different kinds together and get one Markdown file for each, plus a ZIP.", "answer": "Convert to Markdown turns Word, PowerPoint, Excel, CSV, EPUB, OpenDocument, RTF, HTML and Jupyter notebook files into Markdown on this device, without uploading them. Drop different kinds together; each file is converted by its own reader and saved as its own Markdown file, with one ZIP for the set. Pictures are left out. Use PDF to Markdown for PDFs."}); hub.faq = hub.faq!.map(item => item.q === 'Which files can I convert?' ? { q: item.q, a: 'Word DOCX, PowerPoint PPTX, Excel XLSX, CSV, TSV, EPUB, ODT, RTF, HTML and Jupyter notebooks. PDFs have their own PDF to Markdown page.' } : item); }

// Landing pages: each action page carries its own answer and questions (reviewer audit, 2026-11-17).
for (const [id, page] of Object.entries({"markdown-to-pdf": {"answer": "Markdown to PDF turns a Markdown file into clean HTML with a print stylesheet, on this device and without uploads. Open your browser's print dialog and choose Save as PDF; the browser writes the PDF, so paper size, margins and page numbers come from that dialog. Raw HTML in the Markdown is sanitised first.", "faq": [{"q": "How do I set paper size and margins?", "a": "Choose them in your browser's print dialog before saving. The print stylesheet adapts the text to the paper you pick."}, {"q": "Are links and code blocks kept?", "a": "Headings, lists, tables, links and code blocks are laid out for print. Raw HTML is sanitised before the page is shown."}]}} as Record<string,{answer?:string;steps?:string[];faq:{q:string;a:string}[]}>)) {
  const content = manifest.presets.find(preset => preset.id === id)!.content.en!;
  if (page.answer) content.answer = page.answer;
  if (page.steps) content.steps = page.steps;
  content.faq = [...(content.faq ?? []), ...page.faq];
}

// Plain files join the same per-file Markdown operation and mixed document action.
{
  const operation = manifest.operations.find(operation => operation.id === 'tomd')!;
  operation.input = [...operation.input, ...textFileTypes];
  const source = operation.params.source!;
  if (source.type === 'enum') (source.values as string[]).push('text');
  (manifest.accepts.types as string[]).push(...textFileTypes.filter(type => !manifest.accepts.types.includes(type)));
  (manifest.accepts.extensions as string[]).push(...textFileExtensions);
  const mixed = manifest.actions.find(action => action.id === 'mixed-md')!;
  mixed.accepts = [...mixed.accepts, ...textFileTypes];
}
manifest.actions.push({ id: 'text-md', operation: 'tomd', params: { mode: 'tomd', source: 'text' }, accepts: [...textFileTypes], minFiles: 1, maxFiles: 50, rank: 40, presetId: 'text-to-markdown' });
manifest.presets.push({
  id: 'text-to-markdown', slug: 'text-to-markdown', params: { mode: 'tomd', source: 'text' },
  content: { en: {
    title: 'Text to Markdown', h1: 'Text to Markdown.', tagline: 'Notes and code, ready to paste.',
    description: 'Convert plain text, JSON, YAML and source files to Markdown. Keep paragraphs in text and put code in labelled blocks, with a separate result for each file.',
    answer: 'Text to Markdown converts plain text, JSON, YAML and source files on your device. Plain text keeps paragraphs, blank lines and indentation. JSON, YAML and code become labelled blocks with fences longer than any backtick run inside. Nothing is run or uploaded. Choose one file or a mixed set for separate Markdown files and a ZIP.',
    steps: ['Choose text, JSON, YAML or source files.', 'Check the Markdown preview.', 'Download the Markdown files or the ZIP.'],
    faq: [
      { q: 'Will my text keep its paragraphs?', a: 'Yes. Plain text passes through with blank lines, indentation and Markdown characters kept; line endings become LF.' },
      { q: 'Which source files can I use?', a: 'JavaScript, TypeScript, Python, Ruby, shell scripts, C, C++, C#, Java, Go, Rust, PHP, Swift, Kotlin, R, SQL, CSS, SCSS, XML and TOML are supported. JSON, JSONL, YAML and plain text files work too.' },
      { q: 'What if my code contains backticks?', a: 'The surrounding fence is longer than every run of backticks inside the file. Code stays together as one block.' },
      { q: 'Is code run or JSON reformatted?', a: 'No. The file stays as written inside its code block, with line endings changed to LF.' },
      { q: 'How large can a text file be?', a: 'Files beyond the text content limit are rejected. Split larger files into smaller parts before choosing them.' },
      { q: 'Which text encodings can I use?', a: 'UTF-8 and UTF-16 with a byte order mark are supported. The Markdown result is saved as UTF-8.' },
      { q: 'Can I mix text with other documents?', a: 'Yes. Use Convert to Markdown for a mix that also includes Word, spreadsheets, web pages or other supported documents.' },
      { q: 'Are my files uploaded?', a: 'No. Every file is read and converted in your browser, and nothing is sent to a server.' },
    ],
  } },
});
Object.assign(manifest.content.en.paramLabels, { source: 'Source', text: 'Text' });
Object.assign(manifest.content.en.ui, {
  'action.text-md': 'Text to Markdown', 'actionHint.text-md': 'Keep paragraphs or wrap code, plus a ZIP',
  'question.text-md': 'Want this text as Markdown?', 'help.text-md': 'Paragraphs stay as written. Code goes in labelled blocks. Check the preview, then download.',
  'buttonPlain.text-md': 'Make Markdown', 'outcomePlain.text-md': "You'll get **one Markdown file**.", 'done.text-md': 'Your Markdown is ready.',
});
for (const type of textFileTypes) {
  manifest.content.en.ui[type] ??= type === 'application/json' ? 'JSON' : type === 'application/x-ndjson' ? 'JSONL'
    : type.includes('yaml') ? 'YAML' : type.includes('xml') ? 'XML' : type.includes('sql') ? 'SQL' : type.includes('toml') ? 'TOML' : 'Source code';
}
{
  const hub = manifest.presets.find(preset => preset.id === 'convert-to-markdown')!.content.en!;
  hub.description = 'Convert documents, plain text, JSON, YAML and source files to Markdown. Drop different kinds together and get one Markdown file for each, plus a ZIP.';
  hub.answer = 'Convert to Markdown turns Word, RTF, spreadsheets, web pages, books, slides, notebooks, text, JSON, YAML and source files into Markdown on your device. Each file gets a Markdown result, plus a ZIP for the set. Text keeps paragraphs; code becomes labelled blocks. Nothing is uploaded or run, and pictures are left out. PDFs have their own PDF to Markdown page.';
  hub.faq = hub.faq!.map(item => item.q === 'Which files can I convert?' ? { q: item.q, a: 'Word DOCX, PowerPoint PPTX, Excel XLSX, CSV, TSV, EPUB, ODT, RTF, HTML, Jupyter notebooks, plain text, JSON, YAML and common source files. PDFs have their own PDF to Markdown page.' } : item);
}
