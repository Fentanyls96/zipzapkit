import { expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { toolCatalog, toolRoutes } from '../apps/web/src/catalog';
import { guides } from '../apps/web/src/guides/en';
import { legalPages } from '../apps/web/src/messages/legal/en';
import { usageAllowList } from '../scripts/usage-allow';

it('generates deterministic, unique allow-lists for every tool, action, route and guide', async () => {
  const manifests = toolCatalog.map(entry => entry.manifest);
  const staticPages = ['about', '404', ...Object.values(legalPages).map(page => page.slug)];
  const allow = usageAllowList(manifests, guides, staticPages);
  for (const manifest of manifests) {
    expect(allow.tools).toContain(manifest.id);
    for (const action of manifest.actions) expect(allow.actions).toContain(action.id);
  }
  for (const route of toolRoutes) expect(allow.pages).toContain(route.slug);
  for (const guide of guides) { expect(allow.pages).toContain(guide.slug); expect(allow.pages).toContain(`guides/${guide.slug}`); }
  for (const slug of ['', 'guides', ...staticPages]) expect(allow.pages).toContain(slug);
  for (const values of Object.values(allow)) expect(values).toEqual([...new Set(values)].sort());
  expect(allow).toEqual(usageAllowList([...manifests].reverse(), [...guides].reverse(), staticPages));
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/generate-usage.mjs']);
  expect(JSON.parse(await readFile('functions/_allow.json', 'utf8'))).toEqual(allow);
});

it('includes newly added catalog entries and localized first path segments without a hard-coded list', () => {
  const manifest = structuredClone(toolCatalog[0]!.manifest);
  manifest.id = 'new-tool'; manifest.actions[0]!.id = 'new-action';
  manifest.content.es = manifest.content.en;
  const allow = usageAllowList([manifest], [{ slug: 'new-guide' }], ['new-static']);
  expect(allow.tools).toEqual(['', 'new-tool']); expect(allow.actions).toContain('new-action');
  for (const slug of ['es', 'es/new-tool', 'new-guide', 'guides/new-guide', 'new-static']) expect(allow.pages).toContain(slug);
  expect(allow.tools).not.toContain(toolCatalog[0]!.manifest.id);
});
