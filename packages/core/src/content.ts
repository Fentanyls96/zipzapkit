import type { Locale, PresetSpec, ToolContent, ToolManifest } from './contract.js';

/** Arrays replace; string catalogs merge by key so partial translations retain fallbacks. */
export function resolveContent(manifest: ToolManifest, locale: Locale, preset?: PresetSpec | null): ToolContent {
  const { en, ...translations } = manifest.content;
  let content = { ...en };
  for (const partial of [locale === 'en' ? undefined : translations[locale], preset?.content[locale]]) {
    if (!partial) continue;
    const previous = content;
    content = { ...content, ...partial };
    for (const key of ['paramLabels', 'ui', 'sampleLabels', 'featureLabels', 'limitLabels', 'errorMessages'] as const) {
      content[key] = { ...previous[key], ...partial[key] };
    }
  }
  return content;
}
