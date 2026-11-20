// Planner's acceptance test for choosing the page language from the browser's preferences.
import { describe, expect, it } from 'vitest';
import { pickLocale, redirectTarget } from '../apps/web/src/locale-detect';

const supported = ['en', 'es', 'ja', 'zh-CN', 'fr', 'de', 'pt', 'it'] as const;

describe('pickLocale', () => {
  it.each([
    [['es-MX', 'en'], 'es'], [['en-US', 'es'], 'en'], [['ja-JP'], 'ja'], [['zh-CN'], 'zh-CN'], [['zh'], 'zh-CN'],
    [['zh-Hans-CN'], 'zh-CN'], [['zh-SG'], 'zh-CN'], [['pt-BR'], 'pt'], [['pt-PT'], 'pt'], [['de-AT', 'en'], 'de'],
    [['fr-CA'], 'fr'], [['it-CH'], 'it'], [['FR-fr'], 'fr'],
  ] as [string[], string][])('%j → %s', (languages, expected) => {
    expect(pickLocale(languages, supported)).toBe(expected);
  });
  it('takes the first supported preference in order', () => {
    expect(pickLocale(['nl-NL', 'de-DE', 'fr'], supported)).toBe('de');
    expect(pickLocale(['nl-NL', 'pl'], supported)).toBeNull();
  });
  it('does not map Traditional Chinese to Simplified', () => {
    for (const tag of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-TW']) expect(pickLocale([tag], supported)).toBeNull();
    expect(pickLocale(['zh-TW', 'ja'], supported)).toBe('ja');
  });
  it('only returns locales that are switched on', () => {
    expect(pickLocale(['it-IT'], ['en', 'es'] as const)).toBeNull();
    expect(pickLocale([], supported)).toBeNull();
  });
});

describe('redirectTarget', () => {
  const base = { supported };
  it('sends a first visit to an English page to the browser language', () => {
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['es-ES'], stored: null })).toBe('/es/merge-pdf/');
    expect(redirectTarget({ ...base, path: '/', search: '', hash: '', languages: ['zh-CN'], stored: null })).toBe('/zh-CN/');
  });
  it('keeps the query and the hash', () => {
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '?pages=1', hash: '#faq', languages: ['fr'], stored: null })).toBe('/fr/merge-pdf/?pages=1#faq');
  });
  it('never redirects when the browser prefers English or an unsupported language', () => {
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['en-GB', 'fr'], stored: null })).toBeNull();
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['nl'], stored: null })).toBeNull();
  });
  it('a remembered choice wins, including English', () => {
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['es'], stored: 'en' })).toBeNull();
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['es'], stored: 'ja' })).toBe('/ja/merge-pdf/');
    expect(redirectTarget({ ...base, path: '/merge-pdf/', search: '', hash: '', languages: ['es'], stored: 'xx' })).toBe('/es/merge-pdf/');
  });
  it('never moves a page that already has a language in its path', () => {
    for (const path of ['/ja/merge-pdf/', '/es/', '/zh-CN/privacy/', '/fr/'])
      expect(redirectTarget({ ...base, path, search: '', hash: '', languages: ['de'], stored: null })).toBeNull();
  });
  it('leaves files and non-page paths alone', () => {
    for (const path of ['/sitemap.xml', '/llms.txt', '/sw.js', '/samples/statement.pdf', '/offline/'])
      expect(redirectTarget({ ...base, path, search: '', hash: '', languages: ['de'], stored: null })).toBeNull();
  });
});
