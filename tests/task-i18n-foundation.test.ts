// Planner's acceptance test for the locale machinery. Translations come from i18n/<locale>/ (JSON mirroring
// i18n/en/). Until real translations land, es and ja hold pseudo-translations (prefix ⟦es⟧ / ⟦ja⟧).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { toolCatalog, toolRoutes } from '../apps/web/src/catalog';
import { locales, localePath, translations } from '../apps/web/src/i18n';
import { snapshot } from '../scripts/i18n/extract';
import { checkLocale } from '../scripts/i18n/check';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const others = locales.filter(locale => locale !== 'en');

describe('locales', () => {
  it('English first, then the enabled locales', () => {
    expect(locales[0]).toBe('en');
    expect([...locales].sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'ja', 'pt', 'zh-CN']);
  });
  it('the English snapshot in i18n/en is current', () => {
    for (const [name, value] of Object.entries(snapshot())) expect(readFileSync(join('i18n/en', name), 'utf8'), name).toBe(JSON.stringify(value, null, 2) + '\n');
  });
  it.each(['es', 'ja'])('%s: every file mirrors English key for key', locale => {
    expect(checkLocale(locale)).toEqual([]);
  });
  it('paths', () => {
    expect(localePath('en', '/pdf-kit/')).toBe('/pdf-kit/');
    expect(localePath('es', '/pdf-kit/')).toBe('/es/pdf-kit/');
    expect(localePath('ja', '/')).toBe('/ja/');
    expect(localePath('es', '/guides/bank-statement-pdf-to-excel/')).toBe('/es/guides/bank-statement-pdf-to-excel/');
  });
});

describe('tool content comes from the locale files', () => {
  for (const { manifest } of toolCatalog) for (const locale of ['es', 'ja'] as const) {
    it(`${manifest.id} ${locale}`, () => {
      const file = json(`i18n/${locale}/tools/${manifest.id}.json`);
      expect(manifest.content[locale]).toEqual(file.content);
      for (const preset of manifest.presets.filter(preset => preset.content.en)) expect(preset.content[locale], preset.id).toEqual(file.presets[preset.id]);
      const slugs = new Set(toolRoutes.map(route => route.slug));
      expect(slugs.has(`${locale}/${manifest.id}`)).toBe(true);
      for (const preset of manifest.presets.filter(preset => preset.content.en)) expect(slugs.has(`${locale}/${preset.slug}`), preset.slug).toBe(true);
    });
  }
});

describe('shell copy comes from the locale files', () => {
  it.each(['es', 'ja'] as const)('%s', locale => {
    const t = translations(locale);
    expect(t.messages).toEqual(json(`i18n/${locale}/shell/messages.json`));
    expect(t.discovery).toEqual(json(`i18n/${locale}/shell/discovery.json`));
    expect(t.legal).toEqual(json(`i18n/${locale}/shell/legal.json`));
    expect(t.guides).toEqual(json(`i18n/${locale}/shell/guides.json`));
  });
  it('English is unchanged', () => {
    const t = translations('en');
    expect(t.messages).toEqual(json('i18n/en/shell/messages.json'));
    expect(t.guides).toEqual(json('i18n/en/shell/guides.json'));
  });
});

describe('no component reads English directly', () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.(tsx?|astro)$/.test(name)) files.push(path); } };
  walk('apps/web/src/components'); walk('apps/web/src/layouts'); walk('apps/web/src/pages');
  for (const tool of readdirSync('packages/tools')) { try { walk(join('packages/tools', tool, 'src/ui')); } catch { /* tool without ui */ } }
  const allowed = /(llms[^/]*|robots\.txt|sitemap\.xml)\.ts$/;
  it.each(files.filter(file => !allowed.test(file)))('%s', file => {
    const source = readFileSync(file, 'utf8');
    expect(source, 'reads manifest.content.en; resolve the page locale instead').not.toMatch(/content\.en\b/);
    expect(source, 'imports English messages; take them from the page locale').not.toMatch(/from\s+['"][^'"]*messages\/(discovery\/|legal\/)?en['"]/);
    expect(source, 'imports English guides; take them from the page locale').not.toMatch(/from\s+['"][^'"]*guides\/en['"]/);
  });
});
