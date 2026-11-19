import { manifest as codeManifest, engineErrorCodes as codeErrorCodes } from '@repo/qr-code/manifest';
import { manifest as mediaManifest, engineErrorCodes as mediaErrorCodes } from '@repo/media-kit/manifest';
import { manifest as zipManifest, engineErrorCodes as zipErrorCodes } from '@repo/zip-kit/manifest';
import { manifest as docManifest, engineErrorCodes as docErrorCodes } from '@repo/doc-text/manifest';
import { manifest, engineErrorCodes } from '@repo/bank-pdf-to-excel/manifest';
import { manifest as imageManifest, engineErrorCodes as imageErrorCodes } from '@repo/image-convert/manifest';
import { manifest as pdfManifest, engineErrorCodes as pdfErrorCodes } from '@repo/pdf-kit/manifest';
import { manifest as sheetManifest, engineErrorCodes as sheetErrorCodes } from '@repo/sheet-kit/manifest';
import {manifest as hashManifest,engineErrorCodes as hashErrorCodes} from '@repo/file-hash/manifest';
import { manifest as textManifest, engineErrorCodes as textErrorCodes } from '@repo/text-kit/manifest';
import { validateManifest } from '@repo/core';
import type { Locale, ToolManifest } from '@repo/core/contract';

/** Build-time data only: no workers, engines or workspace imports. */
export const toolCatalog = [
  { manifest, errorCodes: engineErrorCodes },
  { manifest: imageManifest, errorCodes: imageErrorCodes },
  { manifest: mediaManifest, errorCodes: mediaErrorCodes },
  { manifest: pdfManifest, errorCodes: pdfErrorCodes },
  { manifest: sheetManifest, errorCodes: sheetErrorCodes },
  { manifest: textManifest, errorCodes: textErrorCodes },
  { manifest: zipManifest, errorCodes: zipErrorCodes },
  { manifest: docManifest, errorCodes: docErrorCodes },
  {manifest:hashManifest,errorCodes:hashErrorCodes},
  { manifest: codeManifest, errorCodes: codeErrorCodes },
];
const ids: string[] = [];
for (const entry of toolCatalog) {
  const problems = validateManifest(entry.manifest, entry.errorCodes, ids, toolCatalog.map(entry => entry.manifest.id));
  if (problems.length) throw new Error(problems.join('\n'));
  ids.push(entry.manifest.id);
}

export function routesFor(manifests: readonly ToolManifest[]) {
  return manifests.flatMap(manifest => [
    ...(Object.keys(manifest.content) as Locale[]).filter(locale => manifest.content[locale]).map(locale => ({
      slug: `${locale === 'en' ? '' : `${locale}/`}${manifest.id}`, manifest, locale, preset: null,
    })),
    ...manifest.presets.flatMap(preset => (Object.keys(preset.content) as Locale[]).filter(locale => preset.content[locale]).map(locale => ({
      slug: `${locale === 'en' ? '' : `${locale}/`}${preset.slug}`, manifest, locale, preset,
    }))),
  ]);
}
export const toolRoutes = routesFor(toolCatalog.map(entry => entry.manifest));
export type ToolRoute = (typeof toolRoutes)[number];
const slugs = new Set<string>();
for (const { slug } of toolRoutes) {
  if (slugs.has(slug)) throw new Error(`Duplicate route: ${slug}`);
  slugs.add(slug);
}
