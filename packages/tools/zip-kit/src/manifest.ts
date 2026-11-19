import type { ToolManifest } from '@repo/core/contract';
export const manifest: ToolManifest = {
  "id": "zip-kit",
  "version": "0.1.0",
  "category": "cad-data",
  "status": "beta",
  "related": [],
  "accepts": {
    "types": [
      "*",
      "application/zip"
    ],
    "extensions": [
      ".zip"
    ],
    "maxFiles": 500,
    "maxBytes": 2000000000
  },
  "operations": [
    {
      "id": "zip",
      "input": [
        "*",
        "application/zip"
      ],
      "output": [
        "application/zip"
      ],
      "params": {
        "mode": {
          "type": "enum",
          "values": [
            "zip",
            "unzip"
          ],
          "default": "zip"
        },
        "level": {
          "type": "enum",
          "values": [
            "0",
            "1",
            "6",
            "9"
          ],
          "default": "6"
        },
        "keepFolders": {
          "type": "boolean",
          "default": true
        }
      }
    },
    {
      "id": "inspect",
      "input": [
        "application/zip"
      ],
      "output": [],
      "params": {}
    },
    {
      "id": "extract",
      "input": [
        "application/zip"
      ],
      "output": [
        "application/octet-stream"
      ],
      "params": {
        "selected": {
          "type": "string",
          "maxLength": 60000,
          "default": "[]",
          "url": false
        }
      }
    }
  ],
  "actions": [
    {
      "id": "zip",
      "operation": "zip",
      "params": {
        "mode": "zip"
      },
      "accepts": [
        "*",
        "application/zip"
      ],
      "minFiles": 1,
      "maxFiles": 500,
      "rank": 100,
      "presetId": "zip-files"
    },
    {
      "id": "unzip",
      "operation": "inspect",
      "params": {
        "mode": "unzip"
      },
      "accepts": [
        "application/zip"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 10,
      "presetId": "unzip-files"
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
      "id": "zip-files",
      "slug": "zip-files",
      "params": {
        "mode": "zip"
      },
      "content": {
        "en": {
          "title": "Zip files",
          "h1": "Zip files.",
          "tagline": "Put your files in one ZIP.",
          "description": "Pack up to 500 files into a standard ZIP. Choose compression and keep dropped folder names, or flatten them into one folder.",
          "steps": [
            "Choose the files to pack.",
            "Set compression and folder names.",
            "Create and download your ZIP."
          ],
          "faq": [
            {
              "q": "What if names repeat?",
              "a": "Both files are kept with numbered names. Leave Keep folders on to retain their paths."
            }
          ]
        }
      }
    },
    {
      "id": "unzip-files",
      "slug": "unzip-files",
      "params": {
        "mode": "unzip"
      },
      "content": {
        "en": {
          "title": "Unzip files",
          "h1": "Unzip files.",
          "tagline": "Look inside. Take what you need.",
          "description": "List ZIP entries and their packed and expanded sizes. Download one file, a selection or every safe file. Unsafe entries are skipped and counted; size and compression limits still stop the archive.",
          "steps": [
            "Open a standard ZIP archive.",
            "Review safe file names, sizes and any skipped entry count.",
            "Download one, some or all files."
          ],
          "faq": [
            {
              "q": "Can I open a locked ZIP?",
              "a": "Locked ZIPs are not supported. Unlock the archive in another app first."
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
      "title": "ZIP files",
      "h1": "Zip your files.",
      "tagline": "Pack files together. Look inside a ZIP.",
      "description": "Create ZIP archives or inspect and extract their files on your device. Choose compression, keep folder paths and download selected entries.",
      "answer": "Create ZIP archives or extract selected files on your device without uploads. Choose compression and keep folders when packing. Unzipping skips unsafe paths, symbolic links and later duplicate names, and shows the skipped count. Expanded size and compression limits reject the whole archive. Locked archives, ZIP64 and other formats are not supported.",
      "featureList": [
        "All features free",
        "No file uploads"
      ],
      "steps": [
        "Choose files to pack, or open a ZIP.",
        "Choose compression or select files inside.",
        "Download the archive or the files you need."
      ],
      "faq": [
        {
          "q": "Which archives can I open?",
          "a": "Standard ZIP archives with stored or deflated files are supported. Locked ZIPs, ZIP64 and other archive formats need another app."
        },
        {
          "q": "Why was my ZIP stopped?",
          "a": "More than 2 GB expanded data or an entry over 200:1 stops the whole archive; recreate or split it in another app. Unsafe entries are skipped and counted so you can download the safe files."
        },
        {
          "q": "Can I keep folders?",
          "a": "Drop a folder and leave Keep folders on. Empty folders are not included."
        }
      ],
      "paramLabels": {
        "mode": "Action",
        "zip": "Zip files",
        "unzip": "Look inside",
        "level": "Compression",
        "0": "No compression",
        "1": "Light compression",
        "6": "Standard compression",
        "9": "More compression",
        "keepFolders": "Keep folders",
        "selected": "Selected entries"
      },
      "ui": {
        "fileBadgeOther": "FILE",
        "retry": "Try again",
        "question.zip": "How should the files be packed?",
        "help.zip": "Choose compression and whether to keep folders.",
        "buttonPlain.zip": "Zip files",
        "outcomePlain.zip": "You'll get **one ZIP**.",
        "done.zip": "Your file is ready.",
        "question.unzip": "Which files do you want?",
        "help.unzip": "Select files to download, or take them all.",
        "buttonPlain.unzip": "Download selected",
        "outcomePlain.unzip": "You'll get **the selected files**.",
        "done.unzip": "Your files are ready.",
        "button.zip": "Zip {n} files",
        "button.zipOne": "Zip {n} file",
        "button.unzip": "Download {n} files",
        "button.unzipOne": "Download {n} file",
        "outcome.zip": "You'll get **one ZIP** with {n} files.",
        "outcome.zipOne": "You'll get **one ZIP** with {n} file.",
        "outcome.unzip": "You'll get **{n} files** from this ZIP.",
        "outcome.unzipOne": "You'll get **{n} file** from this ZIP.",

        "workspace": "ZIP files",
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
        "menuLine": "Pack files, open ZIP archives.",
        "bubbleIdle": "Drop your files.",
        "dropHint": "Files or a ZIP archive",
        "openGroup": "ZIP files",
        "unsupportedNext": "Choose another file.",
        "menuBadge": "ZIP", "actionHint.zip": "Pack files into one archive", "action.zip": "Zip it",
        "actionHint.unzip": "See what's inside, take what you need", "action.unzip": "Look inside",
        "zip": "Zip files",
        "unzip": "Look inside",
        "selectAll": "Select all",
        "selectNone": "Clear selection",
        "downloadSelected": "Download selected",
        "downloadAll": "Download all",
        "downloadOne": "Download file",
        "name": "File",
        "size": "Expanded size",
        "compressed": "Packed size",
        "entries": "Files inside",
        "select": "Select {name}",
        "folder": "Folder",
        "empty": "This ZIP has no safe files.",
        "skippedEntries": "Skipped {n} unsafe entries. Only safe files are available to download.",
        "skippedEntriesOne": "Skipped {n} unsafe entry. Only safe files are available to download.",
        "helpText": "Only ZIP is supported. Unsafe paths, symbolic links and later duplicate names are skipped and counted. Locked entries, more than 2 GB expanded data or an entry over 200:1 stop the archive."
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
        "archive-size": "Expanded files exceed 2 GB. Split the archive first.",
        "archive-ratio": "A file exceeds the 200:1 expansion limit. Recreate the ZIP without compression.",
        "archive-limit": "This ZIP has too many entries. Split the archive first."
      }
    }
  }
};
export const engineErrorCodes = Object.keys(manifest.content.en.errorMessages);

// Installed production closure, checked by check:licenses.
for (const dependency of [{"name":"saxes","spdx":"ISC","url":"https://www.npmjs.com/package/saxes","use":"runtime"},{"name":"xmlchars","spdx":"MIT","url":"https://www.npmjs.com/package/xmlchars","use":"runtime"},{"name":"fflate","spdx":"MIT","url":"https://www.npmjs.com/package/fflate","use":"runtime"},{"name":"react","spdx":"MIT","url":"https://www.npmjs.com/package/react","use":"runtime"}] as const) if (!manifest.dependencies.some(item => item.name === dependency.name)) manifest.dependencies.push(dependency);

Object.assign(manifest.content.en.ui,{"*": "Any file", "application/zip": "ZIP", "application/octet-stream": "File"});

manifest.operations.find(operation=>operation.id==='inspect')!.params.page={type:'number',min:0,max:99,step:1,default:0,url:false};
manifest.content.en.paramLabels.page='File page';
Object.assign(manifest.content.en.ui,{previous:'Previous files',next:'Next files',page:'Files {start}–{end} of {total}'});

manifest.content.en.ui.legacyDoc='Legacy .doc is not supported. Save it as .docx first.';

manifest.dependencies.push({name:'@fontsource-variable/bricolage-grotesque',spdx:'OFL-1.1',url:'https://fontsource.org/fonts/bricolage-grotesque',use:'font'});

// Landing pages: each action page carries its own answer and questions (reviewer audit, 2026-11-17).
for (const [id, page] of Object.entries({"zip-files": {"answer": "ZIP files packs the files you choose into one standard ZIP archive on this device, without uploading them. Choose a compression level, and keep folder names from a dropped folder or flatten everything into one level. Repeated names are kept with numbers added. The archive opens with the built-in tools on Windows, macOS and Linux.", "faq": [{"q": "Can I zip a whole folder?", "a": "Drop the folder onto the page. Leave Keep folders on to store the same paths inside the ZIP."}, {"q": "Which compression should I choose?", "a": "Stronger compression takes longer and helps most with text and documents. Photos, video and existing archives barely shrink at any level."}]}, "unzip-files": {"answer": "Unzip files lists ZIP contents and extracts selected files on this device without uploads. Review packed and expanded sizes, then download safe files. Unsafe paths, symbolic links and later duplicate names are skipped and counted. Expanded size and compression limits still reject the whole archive before extraction. Locked archives and ZIP64 are not supported.", "faq": [{"q": "Can I take out only one file?", "a": "Yes. Tick the entries you want and download those; the rest of the archive is left alone."}, {"q": "Why are archives checked before extraction?", "a": "Unsafe paths, symbolic links and later duplicate names are skipped and counted, leaving safe files available to download. More than 2 GB expanded data or an entry over 200:1 rejects the whole archive before extraction."}]}} as Record<string,{answer?:string;steps?:string[];faq:{q:string;a:string}[]}>)) {
  const content = manifest.presets.find(preset => preset.id === id)!.content.en!;
  if (page.answer) content.answer = page.answer;
  if (page.steps) content.steps = page.steps;
  content.faq = [...(content.faq ?? []), ...page.faq];
}
