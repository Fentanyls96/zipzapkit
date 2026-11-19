// Records, for every translated string of a locale, a short hash of the English it was translated from
// (i18n/<locale>/_stamps.json). check.ts then reports strings whose English changed since translation.
// Run after accepting a translation: node --import tsx scripts/i18n/stamp.ts <locale>
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const root = join(import.meta.dirname, '../../i18n');
export const englishHash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
export function flatten(value: unknown, path = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof value === 'string') out[path] = value;
  // Items that carry an id or slug are keyed by it, so inserting a section does not mark every later one stale.
  else if (Array.isArray(value)) value.forEach((item, i) => {
    const named = item && typeof item === 'object' && !Array.isArray(item) ? ((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).slug) : undefined;
    flatten(item, typeof named === 'string' ? `${path}[${named}]` : `${path}[${i}]`, out);
  });
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) flatten(item, path ? `${path}.${key}` : key, out);
  return out;
}
export function stamps(locale: string, dir = root): Record<string, string> {
  const result: Record<string, string> = {};
  for (const folder of ['tools', 'shell']) for (const file of readdirSync(join(root, 'en', folder))) {
    const target = join(dir, locale, folder, file);
    if (!existsSync(target)) continue;
    const en = flatten(JSON.parse(readFileSync(join(root, 'en', folder, file), 'utf8')));
    const tr = flatten(JSON.parse(readFileSync(target, 'utf8')));
    for (const [key, value] of Object.entries(tr)) if (key in en && !value.startsWith('⟦')) result[`${folder}/${file}:${key}`] = englishHash(en[key]!);
  }
  return result;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const locale = process.argv[2];
  if (!locale || locale === 'en') { console.error('Usage: stamp.ts <locale>'); process.exit(2); }
  const all = stamps(locale);
  writeFileSync(join(root, locale, '_stamps.json'), JSON.stringify(Object.fromEntries(Object.entries(all).sort()), null, 1) + '\n');
  console.log(`${locale}: ${Object.keys(all).length} strings stamped`);
}
