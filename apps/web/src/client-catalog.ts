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

// Each manifest is loaded when opening that tool from a file selection.
const manifests = import.meta.glob<{ manifest: ToolManifest }>('../../../packages/tools/*/src/manifest.ts');
export async function loadToolManifest(id: string, locale: Locale): Promise<ToolManifest> {
  const load = manifests[`../../../packages/tools/${id}/src/manifest.ts`];
  if (!load) throw new Error(`Unknown tool: ${id}`);
  const { manifest } = await load();
  return (await localizeTools([manifest], locale))[0]!;
}
