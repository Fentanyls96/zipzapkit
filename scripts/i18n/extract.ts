// Writes every English source string to i18n/en/ as JSON, in the shape translators fill in for other locales.
// Usage: node --import tsx scripts/i18n/extract.ts          rewrite i18n/en/
//        node --import tsx scripts/i18n/extract.ts --check  fail if i18n/en/ is out of date
// The English sources stay where they are (manifests, apps/web/src/messages, guides). i18n/en/ is a generated
// snapshot; i18n/<locale>/ files mirror it key for key. Fields listed in `fixed` are identifiers and are never
// translated.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
// English-only catalog: the snapshot must not depend on the translations it feeds.
import { toolCatalog } from '../../apps/web/src/catalog-base';
import { messages } from '../../apps/web/src/messages/en';
import { discovery } from '../../apps/web/src/messages/discovery/en';
import { legalPages } from '../../apps/web/src/messages/legal/en';
import { guides } from '../../apps/web/src/guides/en';

export const fixed = {
  'shell/legal.json': ['slug', 'lastUpdated', 'id', 'href'],
  'shell/guides.json': ['slug', 'tool', 'related'],
} as Record<string, string[]>;

export function snapshot(): Record<string, unknown> {
  const files: Record<string, unknown> = {};
  for (const { manifest } of toolCatalog) {
    files[`tools/${manifest.id}.json`] = {
      content: manifest.content.en,
      presets: Object.fromEntries(manifest.presets.filter(preset => preset.content.en).map(preset => [preset.id, preset.content.en])),
    };
  }
  files['shell/messages.json'] = messages;
  files['shell/discovery.json'] = discovery;
  files['shell/legal.json'] = legalPages;
  files['shell/guides.json'] = guides;
  return files;
}

const root = join(import.meta.dirname, '../../i18n/en');
const text = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = snapshot(), check = process.argv.includes('--check'), stale: string[] = [];
  for (const [name, value] of Object.entries(files)) {
    const path = join(root, name);
    if (check) { if (!existsSync(path) || readFileSync(path, 'utf8') !== text(value)) stale.push(name); continue; }
    mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text(value));
  }
  if (!check) {
    for (const folder of ['tools', 'shell']) for (const name of existsSync(join(root, folder)) ? readdirSync(join(root, folder)) : [])
      if (!(`${folder}/${name}` in files)) rmSync(join(root, folder, name));
    console.log(`Wrote ${Object.keys(files).length} files to i18n/en/`);
  } else if (stale.length) { console.error(`i18n/en/ is out of date: ${stale.join(', ')}. Run: node --import tsx scripts/i18n/extract.ts`); process.exit(1); }
  else console.log('i18n/en/ is current');
}
