// Planner–Executor–Verifier loop.
//   node scripts/harness/loop.mjs status
//   node scripts/harness/loop.mjs brief <id>
//   node scripts/harness/loop.mjs run <id> [--rounds 3] [--executor codex|claude]
//   node scripts/harness/loop.mjs auto [--max 1]         run the next ready tasks by priority
//   node scripts/harness/loop.mjs accept <id>            merge a verified branch into main and mark the task done
//   node scripts/harness/loop.mjs preview                deploy the verified main build to the preview address
//   node scripts/harness/loop.mjs release --owner-confirmed   deploy the verified main build to production (the owner says so each time)
// The Planner writes harness/backlog.json. The Executor works on branch harness/<id>. The Verifier is scripts/harness/verify.mjs.
// Production is deployed only by `release`, and only when the owner has confirmed that release in words.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const [command, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => rest.includes(name) ? rest[rest.indexOf(name) + 1] : fallback;
const sh = (program, args, options = {}) => spawnSync(program, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
const git = (...args) => { const run = sh('git', args); if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr.trim()}`); return run.stdout.trim(); };
// A second working copy can run its own task at the same time: set HARNESS_BRANCH to the branch that copy is on.
const home = process.env.HARNESS_BRANCH ?? 'main';
const runsDir = 'harness/runs', statePath = join(runsDir, 'state.json');
const backlog = () => JSON.parse(readFileSync('harness/backlog.json', 'utf8'));
const state = () => existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const saveState = value => { mkdirSync(runsDir, { recursive: true }); writeFileSync(statePath, JSON.stringify(value, null, 1)); };
const task = id => { const found = backlog().tasks.find(item => item.id === id); if (!found) throw new Error(`No task ${id} in harness/backlog.json`); return found; };
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/** The usage-count endpoint (functions/) and its storage binding (apps/web/pages.wrangler.toml) are deployed beside the site. */
function withEndpoint(folder) {
  if (existsSync('functions')) cpSync('functions', join(folder, 'functions'), { recursive: true });
  if (existsSync('apps/web/pages.wrangler.toml')) cpSync('apps/web/pages.wrangler.toml', join(folder, 'wrangler.toml'));
}
function brief(item, feedback = '') {
  const pitfalls = JSON.parse(readFileSync('harness/escapes.json', 'utf8')).map(entry => `- ${entry.what}`).join('\n');
  const values = { id: item.id, title: item.title, why: item.why, scope: item.scope, acceptance: item.acceptance.map(line => `- ${line}`).join('\n'), pitfalls, feedback: feedback ? `\n## The Verifier rejected your previous round\nFix these and nothing unrelated. Output of the failing gates:\n\n${feedback}\n` : '' };
  return readFileSync('harness/brief-template.md', 'utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
}
const executors = {
  // The Codex CLI bundled with the ChatGPT desktop app; it writes code inside this repository only.
  codex: (briefPath, reportPath) => ['/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true', '--add-dir', join(homedir(), '.npm'), '--color', 'never', '-o', reportPath, '-'], briefPath],
  claude: (briefPath, reportPath) => ['claude', ['-p', '--permission-mode', 'acceptEdits', '--output-format', 'text'], briefPath, reportPath],
};
function execute(name, briefPath, reportPath, logPath, minutes) {
  const [program, args, stdin, stdoutTo] = executors[name](briefPath, reportPath);
  return new Promise(resolve => {
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'] }), log = createWriteStream(logPath), chunks = [];
    const timer = setTimeout(() => child.kill('SIGTERM'), minutes * 60_000);
    child.stdout.on('data', data => { log.write(data); if (stdoutTo) chunks.push(data); }); child.stderr.on('data', data => log.write(data));
    child.stdin.end(readFileSync(stdin));
    child.on('close', code => { clearTimeout(timer); log.end(); if (stdoutTo) writeFileSync(stdoutTo, Buffer.concat(chunks)); resolve(code); });
    child.on('error', error => { clearTimeout(timer); log.end(String(error)); resolve(-1); });
  });
}
function verify(base, out) {
  const run = sh('node', ['scripts/harness/verify.mjs', '--base', base, '--out', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  return { ok: run.status === 0, result: JSON.parse(readFileSync(out, 'utf8')) };
}

async function run(id) {
  const item = task(id), rounds = Number(flag('--rounds', 3)), executor = flag('--executor', 'codex'), branch = `harness/${id}`;
  if (git('status', '--porcelain')) throw new Error('Working tree is not clean. Commit or stash first.');
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== home) throw new Error(`Start from ${home}.`);
  let base = git('rev-parse', 'HEAD'); const dir = join(runsDir, `${id}-${stamp()}`); mkdirSync(dir, { recursive: true });
  if (sh('git', ['rev-parse', '--verify', branch]).status === 0) throw new Error(`Branch ${branch} exists. Accept it, or delete it to start over.`);
  git('switch', '-c', branch);
  // Acceptance tests written by the Planner join the task branch first. They are protected: the executor has to make them pass.
  const taskTests = join('harness/task-tests', id);
  if (existsSync(taskTests)) { for (const name of readdirSync(taskTests)) cpSync(join(taskTests, name), join('tests', `task-${name}`)); git('add', '-A'); git('commit', '-q', '-m', `harness(${id}): acceptance tests from the planner`); base = git('rev-parse', 'HEAD'); }
  const record = { id, branch, base, executor, startedAt: new Date().toISOString(), rounds: [], status: 'running', dir };
  const save = () => { const all = state(); all[id] = record; saveState(all); };
  let feedback = '';
  try {
    for (let round = 1; round <= rounds; round++) {
      const briefPath = join(dir, `brief-${round}.md`), reportPath = join(dir, `report-${round}.md`), verifyPath = join(dir, `verify-${round}.json`);
      writeFileSync(briefPath, brief(item, feedback));
      console.log(`\n[${id}] round ${round}/${rounds}: executor ${executor} is working`);
      const started = Date.now(), code = await execute(executor, briefPath, reportPath, join(dir, `executor-${round}.log`), Number(flag('--minutes', 45)));
      // Everything the executor left is committed on the task branch, so each round is reviewable.
      git('add', '-A'); if (git('status', '--porcelain')) git('commit', '-q', '-m', `harness(${id}): executor round ${round}\n\nCo-Authored-By: Codex <noreply@openai.com>`);
      console.log(`[${id}] executor finished (exit ${code}, ${Math.round((Date.now() - started) / 60000)} min); verifying`);
      const { ok, result } = verify(base, verifyPath), failed = result.gates.filter(gate => !gate.ok);
      record.rounds.push({ round, executorExit: code, minutes: Math.round((Date.now() - started) / 6000) / 10, ok, failed: failed.map(gate => gate.gate), review: result.gates.find(gate => gate.gate === 'guard')?.review ?? [] });
      if (git('status', '--porcelain')) { git('add', '-A'); git('stash', '-q'); git('stash', 'drop', '-q'); } // gates must not leave files behind
      if (ok) { record.status = 'verified'; record.commit = git('rev-parse', 'HEAD'); break; }
      feedback = failed.map(gate => `### ${gate.gate}\n\`\`\`\n${gate.output ?? ''}\n\`\`\``).join('\n\n');
      record.status = round === rounds ? 'blocked' : 'running'; save();
    }
  } finally { record.finishedAt = new Date().toISOString(); if (record.status === 'running') record.status = 'blocked'; save(); git('switch', '-q', home); }
  console.log(`\n[${id}] ${record.status.toUpperCase()} after ${record.rounds.length} round(s). Branch ${branch}. Logs: ${dir}`);
  return record;
}

if (command === 'status') {
  const local = state();
  for (const item of backlog().tasks.sort((a, b) => a.priority - b.priority)) { const run = local[item.id]; console.log(`${String(item.priority).padStart(2)}  ${(run && item.status !== 'done' ? run.status : item.status).padEnd(9)} ${item.id.padEnd(24)} ${item.title}${run ? `  [rounds: ${run.rounds.length}${run.rounds.at(-1)?.failed.length ? ', last failed: ' + run.rounds.at(-1).failed.join(',') : ''}]` : ''}`); }
} else if (command === 'brief') console.log(brief(task(rest[0])));
else if (command === 'run') { const record = await run(rest[0]); process.exit(record.status === 'verified' ? 0 : 1); }
else if (command === 'auto') {
  const max = Number(flag('--max', 1)), local = state(); let done = 0;
  for (const item of backlog().tasks.filter(item => item.status === 'ready' && !local[item.id]).sort((a, b) => a.priority - b.priority)) { if (done++ >= max) break; await run(item.id); }
  if (!done) console.log('Nothing ready: every ready task already has a run. Accept or clear them first.');
} else if (command === 'accept') {
  const id = rest[0], local = state(), record = local[id]; if (record?.status !== 'verified') throw new Error(`${id} has no verified run.`);
  if (git('status', '--porcelain')) throw new Error('Working tree is not clean.');
  git('merge', '--no-ff', '-q', record.branch, '-m', `Accept ${id}: ${task(id).title}\n\nVerified by the loop in ${record.rounds.length} round(s).\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`);
  const data = backlog(); data.tasks.find(item => item.id === id).status = 'done'; writeFileSync('harness/backlog.json', JSON.stringify(data, null, 2) + '\n');
  git('add', 'harness/backlog.json'); git('commit', '-q', '-m', `Backlog: ${id} done\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`); git('branch', '-q', '-d', record.branch);
  record.status = 'accepted'; saveState(local); console.log(`Merged ${record.branch} into main.`);
} else if (command === 'preview') {
  // Only a tree that the Verifier passed, at this exact commit, may be deployed, and only to the preview.
  if (git('status', '--porcelain')) throw new Error('Working tree is not clean.');
  const out = join(runsDir, 'verify-preview.json'), head = git('rev-parse', 'HEAD'), check = sh('node', ['scripts/harness/verify.mjs', '--out', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  const result = JSON.parse(readFileSync(out, 'utf8')); if (check.status !== 0 || !result.ok || result.commit !== head) throw new Error('Not deploying: verification did not pass for this commit.');
  const folder = join(tmpdir(), `zipzap-preview-${stamp()}`); mkdirSync(folder, { recursive: true }); cpSync('dist', join(folder, 'site'), { recursive: true }); withEndpoint(folder);
  const deploy = sh('npx', ['--yes', 'wrangler@4.162.0', 'pages', 'deploy', 'site', '--project-name', 'zipzap', '--branch', 'redesign', '--commit-dirty=true'], { cwd: folder, stdio: ['ignore', 'inherit', 'inherit'] });
  rmSync(folder, { recursive: true, force: true }); process.exit(deploy.status ?? 1);
} else if (command === 'release') {
  // Production. The owner confirms each release; the flag records that the person running this has that confirmation.
  if (!rest.includes('--owner-confirmed')) throw new Error('Production needs the owner\'s confirmation for this release. Pass --owner-confirmed only when you have it.');
  if (git('status', '--porcelain')) throw new Error('Working tree is not clean.');
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Error('Release from main.');
  const out = join(runsDir, 'verify-release.json'), head = git('rev-parse', 'HEAD'), check = sh('node', ['scripts/harness/verify.mjs', '--out', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  const result = JSON.parse(readFileSync(out, 'utf8')); if (check.status !== 0 || !result.ok || result.commit !== head || result.dirty) throw new Error('Not releasing: verification did not pass for this commit.');
  const folder = join(tmpdir(), `zipzap-release-${stamp()}`), site = join(folder, 'site'); mkdirSync(folder, { recursive: true }); cpSync('dist', site, { recursive: true }); withEndpoint(folder);
  // While the new version spreads, some visitors still get the previous pages. Those pages ask for the previous
  // hashed scripts, so the files of the last two releases ride along. Hashed names never collide with new ones.
  const archive = join(runsDir, 'released-assets'), kept = existsSync(archive) ? readdirSync(archive).sort().slice(-2) : []; let carried = 0;
  for (const release of kept) for (const name of readdirSync(join(archive, release))) { const target = join(site, '_astro', name); if (!existsSync(target)) { cpSync(join(archive, release, name), target); carried++; } }
  console.log(`Carrying ${carried} script and style files from the last ${kept.length} release(s).`);
  // A plain-text stamp tells which build an edge node is serving. Pages cannot be compared byte for byte, because
  // the host rewrites e-mail addresses in HTML on the way out.
  writeFileSync(join(site, 'build.txt'), head + '\n');
  const deploy = sh('npx', ['--yes', 'wrangler@4.162.0', 'pages', 'deploy', 'site', '--project-name', 'zipzap', '--branch', 'main', '--commit-dirty=true'], { cwd: folder, stdio: ['ignore', 'inherit', 'inherit'] });
  rmSync(folder, { recursive: true, force: true }); if (deploy.status !== 0) process.exit(deploy.status ?? 1);
  // Archive this release's own files for the next two releases, and drop older archives.
  const mine = join(archive, `${stamp()}-${head.slice(0, 7)}`); mkdirSync(mine, { recursive: true }); cpSync('dist/_astro', mine, { recursive: true });
  for (const old of readdirSync(archive).sort().slice(0, -2)) rmSync(join(archive, old), { recursive: true, force: true });
  // Wait until the live site reports this build on eight requests in a row, so checks are not run against a mix.
  const url = (process.env.RELEASE_URL ?? 'https://zipzapkit.com') + '/build.txt';
  let streak = 0; const started = Date.now();
  while (streak < 8 && Date.now() - started < 300_000) {
    const body = await fetch(`${url}?release=${Date.now()}`, { cache: 'no-store' }).then(response => response.text(), () => '');
    streak = body.trim() === head ? streak + 1 : 0;
    if (streak < 8) await new Promise(done => setTimeout(done, 3000));
  }
  git('tag', '-f', `production-${new Date().toISOString().slice(0, 10)}-${head.slice(0, 7)}`);
  console.log(streak >= 8 ? `Released ${head.slice(0, 7)}: the live site reports this build on 8 requests in a row (${Math.round((Date.now() - started) / 1000)} s).` : 'Deployed, but the live site had not fully switched after 5 minutes. Check before testing.');
  process.exit(streak >= 8 ? 0 : 2);
} else { console.log('Commands: status | brief <id> | run <id> | auto | accept <id> | preview | release --owner-confirmed'); process.exit(command ? 1 : 0); }
