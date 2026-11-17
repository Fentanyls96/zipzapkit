# Wave 1 review

**Done**

The home box and tool boxes match actions against the entire drop, including file types and count bounds. No match shows “Can't open that one yet.” One match opens directly; several stay on the shipping label until selection. Actions are ranked, keyboard accessible, and hand off the same local files with their settings. Tools, the home directory, both llms files and JSON-LD are generated from the action data.

The free, offline `pdf-kit` provides merge, split, page organisation, PNG/JPG page exports, images to PDF, text extraction, removal and extraction. Structural operations copy pages without rasterising them. File ordering and page ordering have drag and keyboard controls. Page previews render on intersection, use a serial queue, and release their URLs and temporary artifacts. The main action changes to Download after success; Cancel uses the host's existing cancellation and reset path.

All eleven presets have individual titles, descriptions, introductions, steps and FAQ content: `merge-pdf`, `split-pdf`, `organize-pdf`, `rotate-pdf`, `delete-pdf-pages`, `extract-pdf-pages`, `pdf-to-jpg`, `pdf-to-png`, `jpg-to-pdf`, `png-to-pdf`, and `pdf-to-text`.

| Command | Result |
| --- | --- |
| `npm install` | Passed, using the repository's pinned Node and the npm cache |
| `npm run typecheck` | Passed; no DOM engine check passed; Astro reported no errors or warnings |
| `npm test` | Passed: 52 files, 1,073 tests |
| `npm run build` | Passed, including generated-page, discovery, bundle, copy and design checks |
| `npm run check:licenses` | Passed: 252 production package contexts |
| `npm run report:size` | Passed; `docs/size-report.md` regenerated from the final build |

Engine coverage includes every operation, range syntax, overlapping and reversed ranges, text after merge, sizes and rotations, encrypted PDFs, page/count/byte limits, output cleanup and cancellation. Actual Node worker tests exercise the optional page port and cancellation messages. Component tests cover selection, More, keyboard focus, local handoff, preset settings, each workspace operation, ordering and lazy preview cleanup. The browser raster adapter has canvas allocation, RGBA, cancellation and cleanup tests with a canvas double.

Fixtures are synthetic. Regenerate them with `node packages/tools/pdf-kit/fixtures/generate.mjs`. The locked fixture uses a real encryption dictionary and a known fixture password; production operations reject it without attempting decryption.

**Not done / known gaps**

No browser or desktop was driven, no server was started, and nothing was deployed or committed. The following checks belong to the reviewer and remain unverified in a real browser.

| Area | Real-browser check |
| --- | --- |
| Picker and scene | Check desktop and phone label fit, More, focus, Tab/Enter/Space and arrow navigation; confirm no second file selection is needed |
| Ordering | Drag files and pages; use movement buttons and Alt with arrow keys; rotate, duplicate, remove and inspect the saved order |
| Rendering | Open the mixed-size fixture and PDFs with embedded and standard fonts, images and rotated pages; inspect PNG/JPG exports and previews in Chromium, Firefox and Safari |
| Offline processing | Wait for the workspace to become ready, disconnect, then exercise every operation; inspect the network panel for processing requests |
| Large jobs and cancellation | Use documents approaching the declared byte/page limits; scroll previews, watch responsiveness and memory, and cancel during rendering and structural work |
| Downloads and lifecycle | Open downloaded PDFs, ZIPs and text files; check page markers, selectable text, reset, navigation and return from browser history |

The FileStore contract still reads and writes complete files. Encoded output/ZIP data therefore remains in memory or local storage as a whole; raster pages are processed individually. Available browser memory can impose a lower practical limit than the declared caps. Browser rendering and downloads have not been visually verified here.

**Decisions**

- A split range produces a piece; several pieces produce a ZIP. Extract combines the selected ranges into one PDF in the entered order. Overlapping, reversed and out-of-range page selections are rejected.
- The initial label shows at most six actions on desktop and four on phones, with the rest behind More. This leaves room for the box and its privacy tag.
- The byte cap is 200,000,000 bytes, matching decimal MB. Rendering also uses the existing image codec's 40-million-pixel surface bound; oversized renders ask for a smaller scale.
- Cancellation clears the workspace through the existing reset seam, which already cancels engine runs and removes temporary files.
- The PDF.js API is emitted once and shared by the two PDF workers. The PDF kit warms its standard font and character-map resources before enabling the box, so page processing reads those resources from worker memory.
- PDF.js's bundled Liberation font files are GPL licensed and are excluded from the build. Pinned Arimo under OFL-1.1 supplies the sans fallback; Foxit fonts and Adobe character maps use BSD-3-Clause. Notices ship in `public/notices/pdf-kit.txt`. Regenerate fallback fonts and notices with `node scripts/build-pdf-fonts.mjs`.

**Contract change requests**

None. Changes to `contract.ts` are limited to the authorised `ActionSpec`, required `ToolManifest.actions`, `rank`, and one optional DOM-free `EngineContext.pages` rasterisation port.
