// Writes a pseudo-translation of i18n/en/ to i18n/<locale>/: every translatable string gets the prefix "⟦<locale>⟧ ".
// Used only to build and test the locale machinery before real translations exist. Pages built from pseudo text must
// never be published: `check.ts <locale> --strict` fails while any "⟦" marker is left.
// Usage: node --import tsx scripts/i18n/pseudo.ts <locale>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Type badges (PDF, IMG, XLS, DOC, ZIP, FILE) stay English everywhere: they pick icons and fit a fixed-width box.
const badgeKeys = ['menuBadge', 'fileBadgeOther', 'selectionBadges'];
const fixed: Record<string, string[]> = { 'shell/legal.json': ['slug', 'lastUpdated', 'id', 'href'], 'shell/guides.json': ['slug', 'tool', 'related'] };
const root = join(import.meta.dirname, '../../i18n');
const locale = process.argv[2];
if (!locale || locale === 'en') { console.error('Usage: pseudo.ts <locale>'); process.exit(2); }

function mark(name: string, value: unknown, path: string[]): unknown {
  if (typeof value === 'string') return (fixed[name] && path.some(part => fixed[name].includes(part))) || path.some(part => badgeKeys.includes(part)) ? value : value.trim() ? `⟦${locale}⟧ ${value}` : value;
  if (Array.isArray(value)) return value.map((item, i) => mark(name, item, [...path, String(i)]));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mark(name, item, [...path, key])]));
  return value;
}
for (const folder of ['tools', 'shell']) {
  mkdirSync(join(root, locale, folder), { recursive: true });
  for (const file of readdirSync(join(root, 'en', folder))) {
    const name = `${folder}/${file}`;
    writeFileSync(join(root, locale, name), JSON.stringify(mark(name, JSON.parse(readFileSync(join(root, 'en', name), 'utf8')), []), null, 2) + '\n');
  }
}
console.log(`Wrote pseudo-translation for ${locale}`);
