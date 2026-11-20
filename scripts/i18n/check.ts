// Checks translated files against the English snapshot in i18n/en/.
// Usage: node --import tsx scripts/i18n/check.ts <locale> [--dir <folder holding <locale>/>] [--partial] [--strict]
//   --dir      where the locale folder lives (default: i18n/)
//   --partial  only check the files that exist (for work in progress)
//   --strict   also fail on strings still marked ⟦…⟧ (pseudo-translations and new keys awaiting a translator);
//              required before a locale is published
// Rules checked: same files, same keys and array lengths, fixed fields unchanged, placeholders and **bold** markers
// kept, every number in the English kept, no exclamation marks, no new numbers, non-empty values, valid JSON.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { englishHash, flatten } from './stamp';

// Type badges (PDF, IMG, XLS, DOC, ZIP, FILE) stay English everywhere: they pick icons and fit a fixed-width box.
const badgeKeys = ['menuBadge', 'fileBadgeOther', 'selectionBadges'];
const fixed: Record<string, string[]> = { 'shell/legal.json': ['slug', 'lastUpdated', 'id', 'href'], 'shell/guides.json': ['slug', 'tool', 'related'] };
const root = join(import.meta.dirname, '../../i18n');

const placeholders = (text: string) => (text.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g) ?? []).sort();
// Numbers as written, ignoring thousands separators and the decimal mark the locale may use.
const numbers = (text: string) => (text.replace(/\{[^}]*\}/g, '').match(/\d+(?:[.,]\d+)*/g) ?? []).map(n => n.replace(/[.,]/g, '')).sort();
const bold = (text: string) => (text.match(/\*\*/g) ?? []).length;

// Display lines (headlines, the line under them, menu lines, the box, the lock line, home-page lines) end without a
// full stop in every language (owner, 2026-11-20).
const displayShell = new Set(['brandTagline', 'homeTitle', 'homeDescription', 'homeHint', 'dropLimitMany', 'dropLimitOne', 'homeChoiceBody', 'homeUnsupported', 'footer', 'privacyTag', 'bubbleIdle', 'notFoundTitle', 'offlineTitle']);
const displayUi = new Set(['menuLine', 'bubbleIdle', 'dropLabel', 'dropHint', 'privacy', 'privacyLine', 'extra.lock']);
export function isDisplayKey(name: string, path: string[]): boolean {
  const key = path.at(-1) ?? '';
  if (name === 'shell/messages.json') return path.length === 1 && displayShell.has(key);
  if (!name.startsWith('tools/')) return false;
  if (key === 'h1' || key === 'tagline') return true;
  return path.at(-2) === 'ui' && (displayUi.has(key) || key.startsWith('dropHint.'));
}
export function displayProblems(name: string, value: unknown, path: string[] = [], problems: string[] = []): string[] {
  if (typeof value === 'string') { if (isDisplayKey(name, path) && /[.。．]$/.test(value.trim())) problems.push(`${name}:${path.join('.')}: display line ends with a full stop`); }
  else if (Array.isArray(value)) value.forEach((item, i) => displayProblems(name, item, [...path, String(i)], problems));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) displayProblems(name, item, [...path, key], problems);
  return problems;
}

export function compare(name: string, en: unknown, tr: unknown, path: string[] = [], problems: string[] = []): string[] {
  const at = `${name}:${path.join('.') || '(root)'}`;
  if (typeof en === 'string') {
    if (typeof tr !== 'string') { problems.push(`${at}: expected a string`); return problems; }
    const key = path.at(-1) ?? '';
    if (fixed[name]?.includes(key) || (fixed[name] && path.some(part => fixed[name]!.includes(part))) || path.some(part => badgeKeys.includes(part))) { if (tr !== en) problems.push(`${at}: fixed field changed`); return problems; }
    if (en.trim() && !tr.trim()) problems.push(`${at}: empty`);
    if (placeholders(en).join() !== placeholders(tr).join()) problems.push(`${at}: placeholders ${placeholders(en).join(' ')} → ${placeholders(tr).join(' ')}`);
    const a = numbers(en), b = numbers(tr);
    for (const n of a) { const i = b.indexOf(n); if (i < 0) problems.push(`${at}: number ${n} missing`); else b.splice(i, 1); }
    for (const n of b) problems.push(`${at}: number ${n} added`);
    if (bold(en) !== bold(tr)) problems.push(`${at}: **bold** markers differ`);
    if (/[!！]/.test(tr) && !/[!！]/.test(en)) problems.push(`${at}: exclamation mark`);
    return problems;
  }
  if (Array.isArray(en)) {
    if (!Array.isArray(tr)) { problems.push(`${at}: expected an array`); return problems; }
    if (en.length !== tr.length) problems.push(`${at}: ${en.length} items in English, ${tr.length} here`);
    en.forEach((item, i) => compare(name, item, tr[i], [...path, String(i)], problems));
    return problems;
  }
  if (en && typeof en === 'object') {
    if (!tr || typeof tr !== 'object' || Array.isArray(tr)) { problems.push(`${at}: expected an object`); return problems; }
    for (const key of Object.keys(en)) { if (!(key in (tr as object))) problems.push(`${at}.${key}: missing`); else compare(name, (en as any)[key], (tr as any)[key], [...path, key], problems); }
    for (const key of Object.keys(tr)) if (!(key in en)) problems.push(`${at}.${key}: not in English`);
    return problems;
  }
  if (en !== tr) problems.push(`${at}: value changed`);
  return problems;
}

export function checkLocale(locale: string, dir = root, partial = false, strict = false): string[] {
  const problems: string[] = [];
  if (strict) for (const folder of ['tools', 'shell']) for (const file of existsSync(join(dir, locale, folder)) ? readdirSync(join(dir, locale, folder)) : []) {
    const text = readFileSync(join(dir, locale, folder, file), 'utf8'), count = (text.match(/⟦/g) ?? []).length;
    if (count) problems.push(`${folder}/${file}: ${count} untranslated string(s) still marked ⟦…⟧`);
  }
  for (const folder of ['tools', 'shell']) for (const file of readdirSync(join(root, 'en', folder))) {
    const name = `${folder}/${file}`, target = join(dir, locale, name);
    if (!existsSync(target)) { if (!partial) problems.push(`${name}: missing file`); continue; }
    let tr: unknown; try { tr = JSON.parse(readFileSync(target, 'utf8')); } catch (error) { problems.push(`${name}: invalid JSON (${(error as Error).message})`); continue; }
    compare(name, JSON.parse(readFileSync(join(root, 'en', name), 'utf8')), tr, [], problems);
    displayProblems(name, tr, [], problems);
  }
  // Stale translations: English changed after the string was translated (see stamp.ts).
  const stampFile = join(dir, locale, '_stamps.json');
  if (existsSync(stampFile)) {
    const recorded = JSON.parse(readFileSync(stampFile, 'utf8')) as Record<string, string>;
    for (const folder of ['tools', 'shell']) for (const file of readdirSync(join(root, 'en', folder))) {
      const target = join(dir, locale, folder, file);
      if (!existsSync(target)) continue;
      const en = flatten(JSON.parse(readFileSync(join(root, 'en', folder, file), 'utf8')));
      const tr = flatten(JSON.parse(readFileSync(target, 'utf8')));
      for (const [key, value] of Object.entries(tr)) {
        const id = `${folder}/${file}:${key}`;
        if (!(key in en) || value.startsWith('⟦')) continue;
        if (recorded[id] && recorded[id] !== englishHash(en[key]!)) problems.push(`${id}: English changed since this was translated; replace it with ⟦todo⟧ + the new English`);
        else if (!recorded[id] && strict) problems.push(`${id}: translated but not stamped; run scripts/i18n/stamp.ts ${locale}`);
      }
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const locale = process.argv[2], at = process.argv.indexOf('--dir');
  if (!locale) { console.error('Usage: check.ts <locale> [--dir <folder>] [--partial]'); process.exit(2); }
  const problems = checkLocale(locale, at > 0 ? process.argv[at + 1] : root, process.argv.includes('--partial'), process.argv.includes('--strict'));
  if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s) in ${locale}`); process.exit(1); }
  console.log(`${locale}: no problems`);
}
