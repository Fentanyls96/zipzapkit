// Real-browser functional tests against the built site, with production response headers.
// Usage: node e2e/run.mjs [--only <case-id or slug>] [--no-smoke]. Writes harness/runs/e2e-last.json.
import { chromium } from 'playwright-core';
import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from './server.mjs';
import { cases } from './cases.mjs';

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '', smoke = !process.argv.includes('--no-smoke') && !only;
const site = await serve(), browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [], toolPages = [];

async function open(path, viewport, init) {
  // Contexts browse in English unless a case says otherwise: the site follows the browser language on a first visit,
  // and this machine's system language must not change what the cases see (2026-11-20).
  const context = await browser.newContext({ acceptDownloads: true, locale: 'en-US', viewport: viewport ?? { width: 1280, height: 900 } }), page = await context.newPage(), problems = [];
  page.on('console', message => { if (message.type() === 'error') problems.push('console error: ' + message.text().slice(0, 300)); });
  page.on('pageerror', error => problems.push('page error: ' + String(error.message).slice(0, 300)));
  // Hard rule: no network beyond the site itself. Any other host is a failure.
  context.on('request', request => { const url = request.url(); if (!url.startsWith(site.url) && !/^(?:blob|data|about):/.test(url)) problems.push('external request: ' + url.slice(0, 200)); });
  if (init) await page.addInitScript(init); // a case's `init` runs before any page script, e.g. to set a privacy signal
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => console.error('CSP violation: ' + event.violatedDirective + ' ' + event.blockedURI)));
  const response = await page.goto(site.url + path, { waitUntil: 'load' });
  return { context, page, problems, status: response?.status() ?? 0 };
}
// Download controls start with the word; tool cards that merely mention downloading do not count.
const offered = page => page.locator('main button:not([disabled]), main a[download]').filter({ hasText: /^\s*Download/ });
const state = page => page.locator('[data-testid=tool-island]').getAttribute('data-state').catch(() => null);
async function waitFor(check, ms, label) { const end = Date.now() + ms; for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw new Error('Timed out: ' + label); await new Promise(done => setTimeout(done, 100)); } }

async function runCase(item) {
  site.events.length = 0;
  const started = Date.now(), { context, page, problems, status } = await open(item.path ?? `/${item.slug}/`, item.viewport, item.init);
  try {
    if (status !== 200) throw new Error(`Page status ${status}`);
    const input = page.locator('[data-testid=file-input]');
    await waitFor(async () => !(await input.isDisabled().catch(() => true)), 20000, 'tool ready for files');
    if (item.files?.length) await input.setInputFiles(item.files);
    if (item.before) await item.before(page);
    // The file is taken in; then either the tool runs by itself or a primary button starts it.
    const primary = page.locator('main button.primary:not([disabled])').first();
    let clicked = false;
    // A case may name its own finish line (for pages that end in a choice, not a download).
    if (item.until) await waitFor(() => item.until(page), item.timeout ?? 30000, 'case condition');
    else await waitFor(async () => {
      const now = await state(page);
      if (now === 'error') { if (item.expectError) return true; throw new Error('Tool reported an error: ' + (await page.locator('[role=alert]').allTextContents()).join(' | ').slice(0, 300)); }
      const label = (await primary.textContent().catch(() => '')) ?? '', download = /^(?:Download|Print)/.test(label.trim());
      if (now !== 'working' && (download || (now === 'done' && (clicked || await offered(page).count())))) return true;
      if (!clicked && label && !download && now !== 'working' && item.run !== false) { await primary.click(); clicked = true; }
      return false;
    }, item.timeout ?? 30000, 'tool finished');
    const downloads = [];
    if (item.downloads !== false && !item.expectError) {
      const buttons = offered(page), count = Math.min(await buttons.count(), item.maxDownloads ?? 6);
      for (let index = 0; index < count; index++) {
        const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), buttons.nth(index).click()]);
        downloads.push({ name: download.suggestedFilename(), bytes: await readFile(await download.path()) });
      }
      if (!downloads.length) throw new Error('No download was offered');
    }
    const text = await page.locator('main').innerText();
    // Usage events must never carry a file name, whatever the case does.
    await page.waitForTimeout(150);
    const sent = JSON.stringify(site.events);
    for (const file of item.files ?? []) { const name = (typeof file === 'string' ? file.split('/').pop() : file.name) ?? ''; if (name && sent.includes(name)) problems.push(`usage event carries a file name: ${name}`); if (name && sent.includes(name.replace(/\.[^.]+$/, '')) && name.replace(/\.[^.]+$/, '').length > 5) problems.push(`usage event carries part of a file name: ${name}`); }
    if (item.check) await item.check({ downloads, text, page, events: [...site.events] });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 1) throw new Error(`Page scrolls sideways by ${overflow}px`);
    if (problems.length) throw new Error(problems.join('\n'));
    results.push({ id: item.id, slug: item.slug, ok: true, ms: Date.now() - started });
  } catch (error) { results.push({ id: item.id, slug: item.slug, ok: false, ms: Date.now() - started, error: String(error?.message ?? error).slice(0, 1500), problems }); }
  finally { await context.close(); }
}
async function smokeCase(slug) {
  const { context, page, problems, status } = await open(slug ? `/${slug}/` : '/');
  try {
    if (status !== 200) throw new Error(`Page status ${status}`);
    const input = page.locator('[data-testid=file-input]');
    if (await input.count()) toolPages.push(slug);
    if (await input.count()) await waitFor(async () => !(await input.isDisabled().catch(() => true)), 20000, 'tool ready for files');
    else await page.waitForTimeout(300);
    if (!(await page.locator('h1').count())) throw new Error('No heading');
    if (problems.length) throw new Error(problems.join('\n'));
    results.push({ id: 'smoke:' + (slug || 'home'), slug, ok: true });
  } catch (error) { results.push({ id: 'smoke:' + (slug || 'home'), slug, ok: false, error: String(error?.message ?? error).slice(0, 800) }); }
  finally { await context.close(); }
}

try {
  for (const item of cases) if (!only || item.id === only || item.slug === only) await runCase(item);
  if (smoke) { const slugs = ['']; for (const name of await readdir('dist')) if (!name.startsWith('_') && await stat(join('dist', name, 'index.html')).then(() => true, () => false)) slugs.push(name); for (const slug of slugs) await smokeCase(slug); }
  // A removed page must answer 404.
  if (!only) { const { context, status } = await open('/design/scene/'); results.push({ id: 'gone:design-scene', ok: status === 404, error: status === 404 ? undefined : `status ${status}` }); await context.close(); }
} finally { await browser.close(); await site.close(); }

// Coverage ratchet: tool pages without a functional case may only go down (harness/e2e-coverage.json).
const covered = new Set(cases.map(item => item.slug)), uncovered = toolPages.filter(slug => slug && !covered.has(slug)).sort();
if (smoke) { const allowed = JSON.parse(await readFile('harness/e2e-coverage.json', 'utf8')).allowedUncovered; results.push({ id: 'coverage', ok: uncovered.length <= allowed, error: uncovered.length <= allowed ? undefined : `${uncovered.length} tool pages have no functional case (allowed ${allowed}): ${uncovered.join(', ')}` }); }
const failed = results.filter(item => !item.ok);
await mkdir('harness/runs', { recursive: true });
await writeFile('harness/runs/e2e-last.json', JSON.stringify({ at: new Date().toISOString(), total: results.length, failed: failed.length, uncovered, results }, null, 1));
for (const item of failed) console.log(`FAIL ${item.id}\n  ${String(item.error).replace(/\n/g, '\n  ')}`);
if (smoke) console.log(`Tool pages without a functional case: ${uncovered.length}`);
console.log(`Browser tests: ${results.length - failed.length} passed, ${failed.length} failed (${results.filter(item => !item.id.startsWith('smoke:') && !item.id.startsWith('gone:')).length} functional, ${results.filter(item => item.id.startsWith('smoke:')).length} page checks)`);
process.exit(failed.length ? 1 : 0);
