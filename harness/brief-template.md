# Task {{id}}: {{title}}

You are the Executor in this repository's Planner–Executor–Verifier loop. Read `AGENTS.md` first; its hard rules apply.

## Why
{{why}}

## What to do
{{scope}}

## Done means
{{acceptance}}

## Standing principles (every feature)
1. Use the best current approach: check that a library is maintained and permissively licensed before adding it; prefer no new dependency.
2. Convenience: one file, many files and mixed file types must all behave sensibly.
3. Every new action ships its own landing page content in the manifest (title, answer, steps, FAQ), so search engines and AI assistants can cite it.
4. Tests come with the change. Test inputs must not be produced by the code under test.

## How your work is checked
After you stop, a Verifier you do not control runs: `npm run typecheck`, `npm test`, `npm run build`, `npm run check:licenses`, the statement evaluation, **`npm run e2e` (a real browser against the built site with production response headers)**, and reviewer tests you cannot see. You can run the first four yourself; you cannot launch a browser.
- A new or changed user journey needs a case in `e2e/cases.mjs` (copy the shape of an existing one). Never remove or weaken a case or an existing test.
- Do not edit: `AGENTS.md`, `packages/core/src/contract.ts`, `harness/`, `scripts/harness/`, `e2e/run.mjs`, `e2e/server.mjs`, the build check scripts, `docs/design/`, or reviewed expected outputs. A change there fails the run.
- Do not commit, deploy, start servers or touch anything outside this repository.

## Mistakes that got past checks before (do not repeat)
{{pitfalls}}
{{feedback}}
## Report
End with the report format in `AGENTS.md` (Done / Not done / Decisions / Contract change requests).
