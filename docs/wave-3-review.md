# Wave 3 review

**Done**

The Wave 1 action model and both earlier waves passed the five root checks before implementation. The new `zip-kit` and `doc-text` tools and all new image actions use `features: []` and `network: 'none'`. Their work runs in workers, with no processing uploads or remote file access. The frozen contract is unchanged.

- ZIP creation accepts 1–500 files, preserves dropped folder paths by default, offers compression levels and resolves duplicate names. ZIP inspection shows packed and expanded sizes with a paged list, individual downloads, selection and Download all. Unsafe paths, absolute paths, locked entries, excessive expansion and corrupt content produce actionable errors. Actual expansion and CRC32 are checked during extraction. Unknown home drops receive Zip it.
- The image tool adds crop shapes and custom ratios, rotation, flips and live previews; SVG to PNG at chosen dimensions; and a favicon ZIP with a directly written ICO container, six PNG sizes and an HTML snippet. Images to PDF remains supplied by pdf-kit and is tested in the home picker.
- DOCX exports text, Markdown or HTML, including structured headings, lists, tables, links and emphasis where the format supports them. Images are packaged alongside in a ZIP. Help explains the loss of page layout, headers, footers and fonts. Legacy `.doc` is rejected with the requested next step and receives no Word export action.
- Markdown exports cleaned HTML or prepares an explicit browser print action. The UI says that the browser makes the PDF. External images and executable HTML are excluded.
- The ten requested presets have individual titles, introductions, descriptions, steps and FAQ content. `docs/coverage.md` is generated from the registry, includes batch actions and the universal ZIP fallback, and contains the authored “Not yet, and why” section. `docs/size-report.md` was regenerated from the final build.

All commands used the repository's pinned Node 22.23.5 via PATH.

| Command | Result |
| --- | --- |
| `npm install --offline --no-audit --no-fund` | Passed after installing the new exact dependency versions |
| `npm run typecheck` | Passed, including the negative no-DOM check; Astro: zero errors, warnings or hints |
| `npm test` | Passed: 61 files, 1,188 tests |
| `npm run build` | Passed: 49 pages, discovery, copy, design, dependency isolation and existing gateway build checks |
| `npm run check:licenses` | Passed: 412 production package contexts |
| `npm run report:coverage` | Passed; also runs at the end of the root build |
| `npm run report:size` | Passed; final build inventory regenerated |

New tests use generated DOCX, Markdown, ZIP and SVG fixtures. Coverage includes ZIP slip, absolute and drive paths, compression bombs, locked flags, CRC corruption, false expanded sizes, the 2 GB guard without allocating a huge fixture, file count bounds, archive pagination, every new workspace action, popup refusal, directory batches, empty FileLists for folder drops, path preservation and image pixels/ICO entries. Actual Node worker tests exercise all three tools, chunked ZIP reads/writes, progress and cancellation cleanup. Existing conversion-intake tests isolate their original single action; new tests exercise the expanded picker.

Dependencies are pinned. Mammoth is BSD-2-Clause; marked and htmlparser2 are MIT; saxes is ISC; fflate is MIT. Their production closures are recorded in the manifests. Duck 0.1.12 declares only “BSD” in metadata: the audit accepts BSD-2-Clause solely for the pinned version whose installed LICENSE matches the recorded SHA-256. Other ambiguous or disallowed licences still fail. Document runtime notices ship at `/notices/doc-text.txt` and can be regenerated with `node scripts/build-document-notices.mjs`.

**Not done / known gaps**

No browser or desktop was controlled, no server was started, no git repository was initialised, no commit was made and nothing was deployed. Browser verification belongs to the reviewer: check desktop and phone controls, keyboard focus, directory drops, platform SVG decoding, live previews, offline use after readiness, popup/print behaviour, multiple downloads, storage pressure and cancellation.

ZIP support covers stored/deflated standard ZIPs with ASCII/UTF-8 names. ZIP64, split ZIPs, legacy filename encodings, symlinks and locked archives require another app. Creation and expanded extraction are capped at 2 GB; inspection at 10,000 entries and a 16 MB central directory. Chunked browser memory storage retains its existing 8 MB cap, so larger archives need local browser storage. A store without chunk methods has a separate 32 MB engine fallback cap. Empty dropped folders are omitted. A complete 2 GB browser run has not been performed.

DOCX reading uses Mammoth's in-memory document model: 50 MB input, 100 MB expanded content, 500 extracted images and 20 million output characters. Markdown inputs are UTF-8 and capped at 5 MB. Previews contain at most 20,000 characters. Linked images are not fetched; uncommon embedded image encodings are extracted as `.bin` and excluded from HTML rendering. Plain text cannot retain visual formatting. No Word to PDF action is offered.

SVG rendering uses a strict vector subset: scripts, styles, foreign content and external references are removed. Unsupported features can disappear; actual SVG decoding depends on the browser's platform codec. SVG input is capped at 2 MB and final images at the existing 40-million-pixel limit. The ICO contains PNG payloads at 16/32/48 and is intended for modern icon readers. Actual browser rendering, favicon consumers and print output remain unverified.

**Decisions**

- Share portable archive safety and chunked I/O helpers through `@repo/core/archive`, without extending the frozen contract. This supports ZIP extraction and DOCX preflight through the same checks.
- Page archive metadata in groups of 100 while retaining selection across pages, to bound UI work. File contents never enter the list summary.
- Retain folder names as relative path metadata through both home and tool imports, rather than relying on browser handling of slashes in a File name.
- Rebuild document HTML and SVG from allowlists. Content that would require external access is omitted; no hidden download is attempted.
- Fit favicons inside transparent squares, retaining proportions. The directly written ICO directory points to the generated PNG payloads.
- Require a separate print click after Markdown preparation. It opens local generated HTML and invokes the browser's print dialog; PDF generation stays with the browser.

**Contract change requests**

None. `packages/core/src/contract.ts` was not edited.
