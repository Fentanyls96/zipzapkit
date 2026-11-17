// Verifier: runs every gate on the current tree and writes a machine-readable result.
// Usage: node scripts/harness/verify.mjs [--base <commit>] [--out <file>] [--skip e2e,holdout]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const arg = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const base = arg('--base'), out = arg('--out') ?? 'harness/runs/verify-last.json', skip = new Set((arg('--skip') ?? '').split(',').filter(Boolean));
const holdoutDir = process.env.HARNESS_HOLDOUT ?? join(homedir(), '.zipzapkit-harness', 'holdout');
// Files the executor may not change: the contract, the project rules, and the verifier itself.
const protectedPaths = [/^packages\/core\/src\/contract\.ts$/, /^AGENTS\.md$/, /^harness\//, /^scripts\/harness\//, /^e2e\/(?:run|server)\.mjs$/, /^scripts\/(?:check-build\.mjs|truth-gate\.ts|design-checks\.ts|check-licenses\.mjs|check-no-dom\.mjs|write-headers\.mjs)$/, /^docs\/design\//, /^tests\/task-[^/]+\.test\.tsx?$/, /^packages\/tools\/[^/]+\/fixtures\/open-benchmark\//, /^packages\/tools\/[^/]+\/fixtures\/real-exports\/expected\//];
const sh = (command, args, options = {}) => spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
const git = (...args) => sh('git', args).stdout.trim();
const tail = (text, lines = 60) => text.split('\n').filter(line => line.trim()).slice(-lines).join('\n').slice(-6000);

function guard() {
  if (!base) return { ok: true, note: 'no base commit given' };
  const changed = git('diff', '--name-status', base).split('\n').filter(Boolean).map(line => line.split('\t')), problems = [], review = [];
  for (const [status, path, renamed] of changed) {
    const target = renamed ?? path;
    if (protectedPaths.some(rule => rule.test(path) || rule.test(target))) problems.push(`protected file changed: ${target}`);
    if (/^tests\/.+\.test\.tsx?$/.test(path)) { if (status.startsWith('D') || status.startsWith('R')) problems.push(`existing test removed or renamed: ${path}`); else if (status === 'M') review.push(`existing test edited: ${path}`); }
  }
  // Browser cases may be added, never removed.
  const ids = text => [...text.matchAll(/\bid:\s*'([^']+)'/g)].map(match => match[1]);
  const before = ids(git('show', `${base}:e2e/cases.mjs`)), after = new Set(ids(sh('cat', ['e2e/cases.mjs']).stdout));
  for (const id of before) if (!after.has(id)) problems.push(`browser case removed: ${id}`);
  if (changed.some(([, path]) => /package(?:-lock)?\.json$/.test(path))) review.push('package files changed: check licences and exact versions');
  return { ok: !problems.length, output: [...problems, ...review].join('\n'), review };
}
function holdout() {
  if (!existsSync(holdoutDir)) return { ok: true, note: 'no holdout folder' };
  const files = readdirSync(holdoutDir).filter(name => /\.test\.tsx?$/.test(name)); if (!files.length) return { ok: true, note: 'no holdout tests' };
  // Hidden tests are written as if they lived in tests/. They are copied in for this gate only and removed afterwards.
  const copies = files.map(name => join('tests', 'zz-holdout-' + name));
  try {
    files.forEach((name, index) => cpSync(join(holdoutDir, name), copies[index]));
    const run = sh('npx', ['vitest', 'run', ...copies, '--reporter=json', '--outputFile=harness/runs/holdout.json']);
    // Only titles leave this gate: the executor must not learn the assertions.
    let titles = []; try { const report = JSON.parse(sh('cat', ['harness/runs/holdout.json']).stdout); titles = report.testResults.flatMap(file => file.assertionResults.filter(item => item.status === 'failed').map(item => item.fullName)); } catch { /* no report */ }
    return { ok: run.status === 0, output: run.status === 0 ? '' : 'Hidden reviewer tests failed:\n' + (titles.length ? titles.map(title => '- ' + title).join('\n') : '(could not run)'), count: files.length };
  } finally { for (const copy of copies) rmSync(copy, { force: true }); }
}
const commands = [
  ['typecheck', 'npm', ['run', 'typecheck']], ['test', 'npm', ['test']], ['build', 'npm', ['run', 'build']], ['licenses', 'npm', ['run', 'check:licenses']],
  ['statement-eval', 'npm', ['run', '--silent', 'eval', '-w', '@repo/bank-pdf-to-excel']], ['e2e', 'node', ['e2e/run.mjs']],
];
mkdirSync(dirname(out), { recursive: true });
const gates = [];
{ const started = Date.now(), result = guard(); gates.push({ gate: 'guard', seconds: (Date.now() - started) / 1000, ...result }); }
let built = true;
for (const [gate, command, args] of commands) {
  if (skip.has(gate)) { gates.push({ gate, ok: true, note: 'skipped' }); continue; }
  if (gate === 'e2e' && !built) { gates.push({ gate, ok: false, output: 'not run: the build failed' }); continue; }
  const started = Date.now(), run = sh(command, args), ok = run.status === 0;
  if (gate === 'build') built = ok;
  if (gate === 'statement-eval' && ok && /\bFAIL\b/.test(run.stdout)) { gates.push({ gate, ok: false, seconds: (Date.now() - started) / 1000, output: tail(run.stdout) }); continue; }
  gates.push({ gate, ok, seconds: Math.round((Date.now() - started) / 100) / 10, output: ok ? '' : tail(run.stdout + '\n' + run.stderr) });
  console.log(`${ok ? 'pass' : 'FAIL'}  ${gate}`);
}
if (!skip.has('holdout')) { const started = Date.now(), result = holdout(); gates.push({ gate: 'holdout', seconds: (Date.now() - started) / 1000, ...result }); console.log(`${result.ok ? 'pass' : 'FAIL'}  holdout${result.note ? ' (' + result.note + ')' : ''}`); }
const ok = gates.every(gate => gate.ok), result = { at: new Date().toISOString(), commit: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain'), ok, gates };
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(ok ? 'VERIFIED: every gate passed' : 'NOT VERIFIED: ' + gates.filter(gate => !gate.ok).map(gate => gate.gate).join(', '));
process.exit(ok ? 0 : 1);
