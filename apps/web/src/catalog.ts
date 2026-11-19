import { toolCatalog as englishCatalog, routesFor } from './catalog-base';
import { locales, toolTranslation } from './i18n';
export { routesFor } from './catalog-base';
export const toolCatalog = englishCatalog.map(entry => {
  const manifest = structuredClone(entry.manifest);
  for (const locale of locales) {
    if (locale === 'en') continue;
    const file = toolTranslation(locale, manifest.id);
    manifest.content[locale] = file.content;
    for (const preset of manifest.presets) if (file.presets[preset.id]) preset.content[locale] = file.presets[preset.id]!;
  }
  return { ...entry, manifest };
});
export const toolRoutes = routesFor(toolCatalog.map(entry => entry.manifest));
export type ToolRoute = (typeof toolRoutes)[number];
