# Project rules for coding agents

## What this is

A website of file tools that run in the user's browser: the file is processed on
the device and is not uploaded. One tool ships first (bank statement PDF to
Excel). The architecture must take a dozen more tools (images, audio/video, CAD)
and later native shells (Capacitor, Tauri) without rewrites.

The brand name is a placeholder. It lives in one place: `apps/web/src/site.config.ts`.

## Layout

```
packages/core/                 contract types, worker runtime, platform port implementations
packages/tools/<tool-id>/      one package per tool
  src/manifest.ts              pure data (ToolManifest)
  src/engine/                  operations; no DOM; runs in a Web Worker and in Node
  src/ui/                      React workspace component for this tool
  fixtures/                    test inputs and expected outputs
apps/web/                      Astro site: generic shell + build-time generators
workers/gateway/               Cloudflare Worker (payments, licenses). Not started yet.
scripts/                       repo checks (license audit, benchmarks)
```

## Hard rules

1. `packages/core/src/contract.ts` is read-only. If it blocks you, work within it
   and list the change you want under "Contract change requests" in your report.
2. Engine code (`packages/core` runtime that runs in the worker, and every
   `src/engine/`) is compiled without the DOM lib. It must run unchanged in a
   module Web Worker and in Node. No `window`, `document`, `localStorage`,
   `navigator` inside engines; anything platform-specific arrives through
   `EngineContext`.
3. Engines know features, never prices. Gate behaviour on
   `ctx.entitlements.has(featureId)` and on `manifest.freeLimits`.
4. No network requests during processing. A tool whose manifest says
   `network: 'none'` must work with the network disconnected after page load.
5. Telemetry never receives file names, file contents, or values derived from them.
6. Every runtime dependency, model, and font must be under MIT, Apache-2.0, BSD,
   ISC, MPL-2.0, Zlib, or a comparably permissive license. No GPL, LGPL, AGPL,
   SSPL, or non-commercial licenses. Record each one in the tool manifest's
   `dependencies`. `npm run check:licenses` must pass.
7. All user-facing text lives in `manifest.content` (or the shell's message
   catalog), keyed by locale. No hard-coded UI strings in components. Only `en`
   is written for now.
8. Never invent numbers. No benchmark, speed, accuracy, or user-count figure
   appears in content or pages unless a script measured it. `manifest.benchmarks`
   stays empty until then.
9. URL query params only pre-select options. They never trigger a purchase,
   fetch a remote file, or start processing.
10. Main thread stays responsive: parsing, encoding, and anything over a few
    milliseconds goes in the worker.
11. Each tool is lazy-loaded. No tool's engine or heavy dependency may land in
    the shared bundle or another tool's page.
12. Pin exact dependency versions. No secrets, API keys, or personal data in the repo.
13. Stay inside this repository. Do not start dev servers or other long-running
    processes, and do not drive a browser or the desktop (no computer-use or
    browser-automation tools against the user's applications). Browser
    verification is done by the reviewer.
14. Design and wording follow `docs/design/brief.md`. Do not change colours,
    type, layout or voice beyond it. The logo is the owner's artwork in
    `docs/design/logo-source-v2.webp`, used as drawn: never redraw or recolour it;
    regenerate its cut-outs with `node --import tsx scripts/build-logo.mjs`.
15. Fonts may also be under OFL-1.1.
16. This is a private product. Do not add a license file or mark packages as
    open source.

## Commands (run from the repo root)

```
npm install
npm run typecheck
npm test
npm run build
npm run check:licenses
```

All five must pass before you report a task as done. If one fails and you
cannot fix it, say so plainly and include the output.

## Verification loop

Feature work runs through a Planner–Executor–Verifier loop (`docs/自动迭代方案.md`). If your brief says you are the Executor:

- The Verifier runs after you stop: the five commands above, the statement evaluation, `npm run e2e` (a real browser against the built site with production response headers) and reviewer tests you cannot see. Rule 13 still applies to you: do not launch a browser yourself.
- A new or changed user journey needs a case in `e2e/cases.mjs`. Never remove or weaken a case or an existing test.
- Do not edit `AGENTS.md`, `packages/core/src/contract.ts`, `harness/`, `scripts/harness/`, `e2e/run.mjs`, `e2e/server.mjs`, the build check scripts, `docs/design/` or reviewed expected outputs. The run fails if you do.
- Do not commit. The loop commits your work on a task branch.

## Out of scope unless a task says otherwise

Payments, the gateway worker, ads, cloud processing, OCR, other languages,
native shells, browser extension, WeChat mini program, DRM or obfuscation.

## Report format

End every task with:

- **Done**: what now works, with the commands you ran and their results.
- **Not done / known gaps**: anything skipped, stubbed, or failing.
- **Decisions**: choices you made that the brief did not dictate, with the reason.
- **Contract change requests**: proposed edits to `contract.ts`, or "none".
