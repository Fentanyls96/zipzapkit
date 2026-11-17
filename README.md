# Local file tools

A static Astro site with React workspaces and portable worker engines. The placeholder brand and canonical URL are configured in `apps/web/src/site.config.ts` (`PUBLIC_SITE_URL` overrides the URL).

## Run

Use Node 22.23.5 (`.nvmrc`). `npm install` also installs this exact Node version locally so npm scripts use it. An older system Node 22 can emit engine warnings during installation; the scripts use the local runtime.

```sh
npm install
npm run typecheck
npm test
npm run build
npm run check:licenses
npm run dev
```

Open <http://127.0.0.1:4321/bank-pdf-to-excel/> and choose the sample after the workspace is ready. It extracts two pages of positioned text. The JSON download is available; statement table parsing and spreadsheet exports are intentionally unavailable.

`npm run build` writes to the root `dist/` and verifies the output. `npm run fixture` regenerates the synthetic PDF and its identical public sample. The fixture contains only fictional identities and transactions.

After building, run `npm run report:size` to print per-route raw and gzip HTML, CSS and JavaScript bytes before interaction, plus the chunks deferred until a tool is selected on home. It also writes [docs/size-report.md](docs/size-report.md). The report includes workspace startup downloads and worker byte caches, including ExcelJS; it uses the emitted build graph without running a browser.

## Boundaries

- `packages/core/src/contract.ts` is unchanged. The engine configuration compiles without DOM or Node typings. `check-no-dom.mjs` verifies that browser-only globals cause type errors.
- RPC uses the structural MessagePort subset supported by browsers and Node. Engine tasks carry progress, structured errors and cooperative cancellation. `EngineTask.cancel()` rejects immediately while signalling the engine to release resources.
- The shell owns the FileStore. The worker accesses it over a second RPC channel, so references work in both directions even when OPFS falls back to memory. OPFS data is removed on reset and island unmount; closing a tab abruptly can leave files in the browser's local storage.
- Tool UI and workers load on a tool page, never on the index. The browser adapter warms PDF.js's own worker before enabling intake. This avoids mixing the PDF.js protocol with our RPC and permits processing offline after the workspace is ready. Keep that page open.
- PDF processing receives bytes, never a remote URL. No engine network access, OCR or login is implemented. The separate license gateway uses a fake payment provider. The web unlock flow is disabled until all three public payment settings are supplied; there is no real payment adapter.
- Development telemetry logs event names only. Production telemetry is a no-op. The development unlock simulation is not emitted in production builds.
- Runtime dependency licenses, installed transitive dependencies, optional dependencies and runtime peers are audited. Astro, its integration and compiler are build tools, so they live in `devDependencies`; their optional image pipeline is not shipped in the static site's browser runtime. Bricolage Grotesque is self-hosted under OFL-1.1.

## Add a tool

Create a package under `packages/tools/` with a pure manifest, a portable engine and a workspace, then add its manifest and lazy UI/worker factories to `apps/web/src/registry.ts`. Routes, category navigation, metadata and discovery files use that registry. Only locales with content receive routes. The license audit discovers tool packages automatically.

The v0 contract has no declared list of engine error codes or workspace string catalog. Tool UI labels are stored in `content.en.paramLabels`; the bank package exports `engineErrorCodes` for manifest validation. This keeps the contract read-only.

## License gateway

`workers/gateway` contains the provider-independent Worker, D1 migration and fake provider. `packages/license` provides WebCrypto token signing/verification. The web port verifies locally stored access, renews it before expiry, and synchronizes tool workers. The header and unlock panel support code redemption and a human check before checkout. See [web configuration and storage](apps/web/PAYMENTS.md) and [gateway setup, bindings, secrets and API](workers/gateway/README.md). Payment remains unconfigured, and FakeProvider cannot take money.

The five root checks include both new workspaces. `npm run build` also creates `workers/gateway/dist/worker.mjs`, separate from the static site's `dist/`. It does not deploy or require Wrangler. `npm run license:dev-key` creates an ignored local dev key file; it refuses to replace an existing file.
