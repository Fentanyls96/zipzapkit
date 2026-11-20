// Every published language passes the strict translation check (keys, numbers, placeholders, no ⟦…⟧ left, every
// string stamped against the English it was written from), and display lines end without a full stop in English too
// (owner, 2026-11-20).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { locales } from '../apps/web/src/i18n';
import { checkLocale, displayProblems } from '../scripts/i18n/check';

describe('translations', () => {
  it.each(locales.filter(locale => locale !== 'en'))('%s passes the strict check', locale => {
    expect(checkLocale(locale, undefined, false, true)).toEqual([]);
  });
  it('English display lines end without a full stop', () => {
    const problems: string[] = [];
    for (const folder of ['tools', 'shell']) for (const file of readdirSync(join('i18n/en', folder))) {
      displayProblems(`${folder}/${file}`, JSON.parse(readFileSync(join('i18n/en', folder, file), 'utf8')), [], problems);
    }
    expect(problems).toEqual([]);
  });
});
