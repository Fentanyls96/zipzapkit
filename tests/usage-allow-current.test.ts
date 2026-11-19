// The committed allow list must match what the build generates; otherwise usage of a new tool is silently dropped
// by the counting endpoint (escape found 2026-11-19: text-kit shipped without its ids).
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { toolCatalog } from '../apps/web/src/catalog';
import { guides } from '../apps/web/src/guides/en';
import { legalPages } from '../apps/web/src/messages/legal/en';
import { usageAllowList } from '../scripts/usage-allow';

it('functions/_allow.json is current', () => {
  const expected = usageAllowList(toolCatalog.map(entry => entry.manifest), guides, ['about', '404', ...Object.values(legalPages).map(page => page.slug)]);
  expect(JSON.parse(readFileSync('functions/_allow.json', 'utf8'))).toEqual(JSON.parse(JSON.stringify(expected)));
});
