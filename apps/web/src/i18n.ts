// Build-time catalog. Client components receive only their page's copy as props.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Locale, ToolContent, ToolManifest, PresetSpec } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { messages } from './messages/en';
import { discovery } from './messages/discovery/en';
import { legalPages } from './messages/legal/en';
import { guides } from './guides/en';
export { locales, localePath } from './locale-path';
const translationRoot = existsSync('i18n/en') ? resolve('i18n') : resolve('../../i18n');
const english = { messages, discovery, legal: legalPages, guides };
function read(locale: Locale, name: string): unknown {
  return JSON.parse(readFileSync(resolve(translationRoot, locale, `${name}.json`), 'utf8'));
}
const cache = new Map<Locale, typeof english>();
export function translations(locale: Locale): typeof english {
  if (locale === 'en') return english;
  if (!cache.has(locale)) cache.set(locale, Object.fromEntries(Object.keys(english).map(key => [key, read(locale, `shell/${key}`)])) as typeof english);
  return cache.get(locale)!;
}
export function toolTranslation(locale: Locale, id: string) {
  return read(locale, `tools/${id}`) as { content: Partial<ToolContent>; presets: Record<string, Partial<ToolContent>> };
}
/** The required English slot is a resolved copy of this locale, never another language. */
export function pageManifest(manifest: ToolManifest, locale: Locale): ToolManifest {
  const content = resolveContent(manifest, locale);
  return { ...manifest, content: { en: content, ...(locale === 'en' ? {} : { [locale]: {} }) }, presets: manifest.presets.map(preset => pagePreset(manifest, locale, preset)!) };
}
export function pagePreset(_manifest: ToolManifest, locale: Locale, preset?: PresetSpec | null): PresetSpec | null {
  if (!preset) return null;
  return { ...preset, content: { [locale]: preset.content[locale] ?? {} } };
}

export type { LegalPage } from './messages/legal/en';
export type { Guide } from './guides/en';
