import { detectMediaType, mediaExtensions } from './media-formats.js';
import { acceptsType, actionAvailability } from './selection.js';
import { textFileType } from './text-formats.js';
import type { ToolManifest } from './contract.js';

const extensions: Record<string, string> = {
  ...mediaExtensions,
  ics: 'text/calendar', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', zip: 'application/zip',
  svg: 'image/svg+xml', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', md: 'text/markdown', markdown: 'text/markdown',
  heic: 'image/heic', heif: 'image/heif',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html', htm: 'text/html', epub: 'application/epub+zip', ipynb: 'application/x-ipynb+json',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', ndjson: 'application/x-ndjson', jsonl: 'application/x-ndjson',
};
/** A short local header is enough. A recognised signature always wins over the name. */
export function detectFileType(bytes: Uint8Array, name = '', reportedType = ''): string {
  const at = (offset: number, value: number[]) => value.every((byte, index) => bytes[offset + index] === byte);
  const text = (offset: number, value: string) => at(offset, [...value].map(char => char.charCodeAt(0)));
  if (text(0, '%PDF-')) return 'application/pdf';
  if (text(0, '{\\rtf')) return 'application/rtf';
  if (at(0, [137,80,78,71,13,10,26,10])) return 'image/png';
  if (at(0, [255,216,255])) return 'image/jpeg';
  if (text(0, 'RIFF') && text(8, 'WEBP')) return 'image/webp';
  if (text(0, 'GIF87a') || text(0, 'GIF89a')) return 'image/gif';
  if (at(0, [80,75,3,4]) || at(0, [80,75,5,6]) || at(0, [80,75,7,8])) { const extension = name.toLowerCase().split('.').pop() ?? ''; return ['xlsx','docx','pptx','epub','odt'].includes(extension) ? extensions[extension]! : 'application/zip'; }
  if (bytes.length >= 16 && text(4, 'ftyp')) {
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    // ISO BMFF: major brand, minor version, then compatible brands.
    const brands = [8];
    for (let offset = 16; offset + 4 <= Math.min(size, bytes.length); offset += 4) brands.push(offset);
    if (brands.some(offset => text(offset, 'avif') || text(offset, 'avis'))) return 'image/avif';
    if (brands.some(offset => ['heic','heix','hevc','hevx'].some(brand => text(offset, brand)))) return 'image/heic';
    if (brands.some(offset => text(offset, 'mif1'))) return 'image/heif';
    const hasBrand = (values: string[]) => brands.some(offset => values.some(brand => text(offset, brand)));
    if (text(8, 'qt  ')) return 'video/quicktime';
    if (hasBrand(['M4A ', 'M4B ', 'M4P ', 'F4A ', 'F4B '])) return 'audio/mp4';
    if (hasBrand(['qt  '])) return 'video/quicktime';
    if (hasBrand(['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'iso7', 'iso8', 'iso9', 'mp41', 'mp42',
      'avc1', 'hvc1', 'hev1', 'av01', 'M4V ', 'M4VH', 'M4VP', 'MSNV', 'dash', 'cmfc', 'cmfs'])) return 'video/mp4';
  }
  return detectMediaType(bytes, text) ?? extensions[name.toLowerCase().split('.').pop() ?? ''] ?? textFileType(name) ?? (/^text\/[a-z0-9.+_-]+$/i.test(reportedType) ? reportedType.toLowerCase() : 'application/octet-stream');
}

export interface RoutedFile<T> { file: T; type: string; }
export interface RouteGroup<T> { toolId: string; files: RoutedFile<T>[]; }
/** Pure routing over manifest data only; one file can be offered to several tools. */
export function routeFiles<T>(files: RoutedFile<T>[], manifests: readonly Pick<ToolManifest, 'id' | 'accepts'>[]): { groups: RouteGroup<T>[]; unsupported: RoutedFile<T>[]; choice: boolean } {
  const groups = new Map<string, RouteGroup<T>>();
  const unsupported: RoutedFile<T>[] = [];
  for (const file of files) {
    const matches = manifests.filter(manifest => acceptsType(manifest.accepts.types, file.type));
    if (!matches.length) unsupported.push(file);
    for (const manifest of matches) {
      if (!groups.has(manifest.id)) groups.set(manifest.id, { toolId: manifest.id, files: [] });
      groups.get(manifest.id)!.files.push(file);
    }
  }
  return { groups: [...groups.values()], unsupported, choice: groups.size > 1 || unsupported.length > 0 };
}

/** Offers only actions fitting the entire supplied selection; grouping is opt-in. */
export function matchingActions(files: readonly { type: string; bytes?: number }[], manifests: readonly (Pick<ToolManifest, 'id' | 'actions'> & Partial<Pick<ToolManifest, 'accepts'>>)[]) {
  return actionAvailability(files, manifests).filter(match=>!match.reasons.length).map(({toolId,action})=>({toolId,action}));
}
