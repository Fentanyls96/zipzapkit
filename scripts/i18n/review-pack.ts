// Writes one review sheet per language for a human native reviewer: review-pack/<locale>.csv (UTF-8 with BOM, opens
// in Excel, Numbers and Google Sheets). Columns: priority, page, id, English, translation, correction, note.
// The reviewer fills "correction" only where the translation should change. Priority 1 is what a visitor sees first
// (home page, headlines, titles, menu lines), 2 is the tool interface, 3 is long text (FAQ, guides, legal).
// Usage: node --import tsx scripts/i18n/review-pack.ts [locale ...]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flatten } from './stamp';

const root = join(import.meta.dirname, '../../i18n'), out = join(import.meta.dirname, '../../review-pack');
const fixedKey = /(^|[.\]])(slug|lastUpdated|id|href|tool|related|menuBadge|fileBadgeOther|selectionBadges)(\[|\.|$)/;
const headline = /(^|\.)(h1|tagline|title|description|menuLine|privacyLine|dropLabel|dropHint(\.[^.]+)?|bubbleIdle)$/;

export function priority(file: string, key: string): 1 | 2 | 3 {
  if (file === 'shell/legal.json' || file === 'shell/guides.json') return /(^|\.)(title|description)$/.test(key) ? 1 : 3;
  if (file.startsWith('shell/')) return 1;
  if (headline.test(key)) return 1;
  return /(^|\.)ui\./.test(key) ? 2 : 3;
}
const cell = (text: string) => `"${text.replace(/"/g, '""')}"`;

export function rows(locale: string): string[][] {
  const result: string[][] = [];
  for (const folder of ['shell', 'tools']) for (const file of readdirSync(join(root, 'en', folder)).sort()) {
    const name = `${folder}/${file}`;
    const en = flatten(JSON.parse(readFileSync(join(root, 'en', name), 'utf8')));
    const tr = flatten(JSON.parse(readFileSync(join(root, locale, name), 'utf8')));
    for (const [key, english] of Object.entries(en)) {
      if (fixedKey.test(key) || !english.trim() || tr[key] === undefined) continue;
      result.push([String(priority(name, key)), file.replace('.json', ''), `${name}:${key}`, english, tr[key]!, '', '']);
    }
  }
  return result.sort((a, b) => Number(a[0]) - Number(b[0]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const wanted = process.argv.slice(2), locales = wanted.length ? wanted : readdirSync(root).filter(name => name !== 'en' && !name.includes('.'));
  mkdirSync(out, { recursive: true });
  for (const locale of locales) {
    const all = rows(locale), header = ['priority', 'page', 'id', 'English', 'translation', 'correction', 'note'];
    writeFileSync(join(out, `${locale}.csv`), '﻿' + [header, ...all].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n');
    console.log(`${locale}: ${all.length} rows (${all.filter(row => row[0] === '1').length} priority 1) → review-pack/${locale}.csv`);
  }
}
