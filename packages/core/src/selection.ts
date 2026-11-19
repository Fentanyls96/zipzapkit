import type { ActionSpec, ToolManifest } from './contract.js';
import { subtitleAndDiffTypes, textFileTypes } from './text-formats.js';

export type SelectionKind = 'pdf' | 'images' | 'tables' | 'text' | 'archives' | 'media' | 'other';
export interface SelectionFile { type: string; bytes?: number }
export type RoutingManifest = Pick<ToolManifest, 'id' | 'actions' | 'accepts'>;
export interface OfferedAction { toolId: string; action: ActionSpec }
export type UnavailableReason = { code: 'type' } | { code: 'minFiles' | 'maxFiles' | 'maxBytes'; limit: number; actual: number; excess: number };
export interface ActionAvailability extends OfferedAction { reasons: UnavailableReason[] }
export function acceptsType(types: readonly string[], type: string): boolean {
  return types.includes(type) || types.includes('*') || type.startsWith('text/') && types.includes('text/*');
}
export function selectionKind(type: string): SelectionKind {
  if (type === 'application/pdf') return 'pdf';
  if (['image/jpeg','image/png','image/webp','image/avif','image/gif','image/svg+xml'].includes(type)) return 'images';
  if (['text/csv','text/tab-separated-values','application/json','application/x-ndjson','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(type)) return 'tables';
  if (type.startsWith('text/') || ['application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/epub+zip','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.oasis.opendocument.text','application/x-ipynb+json','application/rtf'].includes(type)) return 'text';
  if (type.startsWith('audio/') || type.startsWith('video/')) return 'media';
  if (type === 'application/zip') return 'archives';
  if (textFileTypes.includes(type) || subtitleAndDiffTypes.includes(type)) return 'text';
  return 'other';
}
/** Detected types, never extensions. First appearance determines chip order. */
export function groupSelection<T extends SelectionFile>(files: readonly T[]) {
  const groups = new Map<SelectionKind, { id: SelectionKind; files: T[] }>();
  for (const file of files) {
    const id = selectionKind(file.type);
    if (!groups.has(id)) groups.set(id, { id, files: [] });
    groups.get(id)!.files.push(file);
  }
  return [...groups.values()];
}
const independent: Record<string, Record<string,string>> = {
  'text-kit': {'json-formatter':'application/json','json-validator':'application/json','minify-json':'application/json','yaml-to-json':'application/json','json-to-yaml':'application/yaml','xml-formatter':'application/xml','xml-to-json':'application/json','json-to-xml':'application/xml'},
  'doc-text': {text:'text/plain',md:'text/markdown',html:'text/html','html-md':'text/markdown','epub-md':'text/markdown','pptx-md':'text/markdown','odt-md':'text/markdown','ipynb-md':'text/markdown','sheet-md':'text/markdown','rtf-md':'text/markdown','text-md':'text/markdown','mixed-md':'text/markdown'}, 'pdf-kit': {text:'text/plain',markdown:'text/markdown'},
  'sheet-kit': {'xlsx-csv':'text/csv','table-csv':'text/csv','json-csv':'text/csv','csv-json':'application/json'}, 'image-convert': {svg:'image/png'},
};
/** These existing actions consume one input at a time, even when offered to many. */
export function isIndependentAction(toolId: string, actionId: string) { return !!independentFormat(toolId,actionId); }
export function independentFormat(toolId:string,actionId:string) { return Object.hasOwn(independent,toolId)&&Object.hasOwn(independent[toolId]!,actionId)?independent[toolId]![actionId]:undefined; }
export function actionAvailability(files: readonly SelectionFile[], manifests: readonly (Pick<ToolManifest,'id'|'actions'> & Partial<Pick<ToolManifest,'accepts'>>)[]): ActionAvailability[] {
  return manifests.flatMap(manifest => manifest.actions.map(action => {
    const reasons: UnavailableReason[] = [];
    if (files.some(file => !acceptsType(action.accepts, file.type))) reasons.push({code:'type'});
    const maxFiles = Math.min(action.maxFiles, manifest.accepts?.maxFiles ?? action.maxFiles);
    if (files.length < action.minFiles) reasons.push({code:'minFiles',limit:action.minFiles,actual:files.length,excess:action.minFiles-files.length});
    if (files.length > maxFiles) reasons.push({code:'maxFiles',limit:maxFiles,actual:files.length,excess:files.length-maxFiles});
    const largest = files.reduce((max,file)=>Math.max(max,file.bytes??0),0);
    if (manifest.accepts && largest > manifest.accepts.maxBytes) reasons.push({code:'maxBytes',limit:manifest.accepts.maxBytes,actual:largest,excess:largest-manifest.accepts.maxBytes});
    return {toolId:manifest.id,action,reasons};
  })).sort((a,b) => a.action.rank-b.action.rank || a.toolId.localeCompare(b.toolId) || a.action.id.localeCompare(b.action.id));
}
/** Wildcard packaging can keep any bytes, but does not mean a format can be opened. */
export function matchSelection<T extends SelectionFile>(files: readonly T[], manifests: readonly RoutingManifest[]) {
  const usable: T[] = [], skipped: T[] = [];
  for (const file of files) (manifests.some(tool => tool.actions.some(action => (!action.accepts.includes('*') || tool.id === 'file-hash') && acceptsType(action.accepts, file.type))) ? usable : skipped).push(file);
  function match<K extends SelectionKind | 'all'>(id: K, selection: T[]) {
    const availability = actionAvailability(selection, manifests).filter(({ action }) => action.maxFiles > 0);
    return {id,files:selection,offered:availability.filter(item=>!item.reasons.length),unavailable:availability.filter(item=>item.reasons.length)};
  }
  return {all:match('all',usable),groups:groupSelection(usable).map(group=>match(group.id,group.files)),skipped};
}
/** Stable append; no file contents are read to identify duplicates. */
export function addSelection<T extends {name:string;size:number;lastModified:number}>(existing: readonly T[], incoming: readonly T[]): T[] {
  const keys = new Set(existing.map(file=>JSON.stringify([file.name,file.size,file.lastModified]))), result = [...existing];
  for (const file of incoming) { const key=JSON.stringify([file.name,file.size,file.lastModified]); if (!keys.has(key)) { keys.add(key); result.push(file); } }
  return result;
}
