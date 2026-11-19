import type { Locale, ToolContent, ToolManifest } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
// One deferred chunk per file. No translated catalog enters the shared bundle.
const files = import.meta.glob<{ default: { content: Partial<ToolContent>; presets: Record<string, Partial<ToolContent>> } }>('../../../i18n/*/tools/*.json');
export async function localizeTools(manifests: ToolManifest[], locale: Locale): Promise<ToolManifest[]> {
  if (locale === 'en') return manifests;
  return Promise.all(manifests.map(async manifest => {
    const file = await files[`../../../i18n/${locale}/tools/${manifest.id}.json`]!();
    const translated = { ...manifest, content: { ...manifest.content, [locale]: file.default.content }, presets: manifest.presets.map(preset => ({ ...preset, content: { ...preset.content, [locale]: file.default.presets[preset.id] } })) };
    return { ...translated, content: { en: resolveContent(translated, locale), [locale]: resolveContent(translated, locale) }, presets: translated.presets.map(preset => ({ ...preset, content: { [locale]: resolveContent(translated, locale, preset) } })) };
  }));
}
