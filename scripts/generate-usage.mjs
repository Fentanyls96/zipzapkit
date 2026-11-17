import { writeFile } from 'node:fs/promises';
import { toolCatalog } from '../apps/web/src/catalog.ts';
import { guides } from '../apps/web/src/guides/en.ts';
import { legalPages } from '../apps/web/src/messages/legal/en.ts';
import { usageAllowList } from './usage-allow.ts';

const allow = usageAllowList(toolCatalog.map(entry => entry.manifest), guides, ['about', '404', ...Object.values(legalPages).map(page => page.slug)]);
await writeFile(new URL('../functions/_allow.json', import.meta.url), JSON.stringify(allow, null, 2) + '\n');
