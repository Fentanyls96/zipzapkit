import { parseDocument } from 'htmlparser2';
import type { AnyNode, Element } from 'domhandler';
import type { ArtifactRef, EngineContext } from '@repo/core/contract';
import { check, entryChunks, inspectArchive, pause, type ZipEntry } from '@repo/core/archive';
import { cleanHtml, mdEscape, toText } from './text.js';
import { manifest } from '../manifest.js';
import { rtfToMarkdown } from './rtf.js';
import { textFileTypes } from '@repo/core/text-formats';
import { plainToMarkdown } from './plain.js';

/** Sources this operation reads. Each one becomes Markdown text; nothing is rendered or executed. */
export const HTML = 'text/html', EPUB = 'application/epub+zip', PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const ODT = 'application/vnd.oasis.opendocument.text', IPYNB = 'application/x-ipynb+json';
export const CSV = 'text/csv', TSV = 'text/tab-separated-values', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const RTF = 'application/rtf';
export const markdownSources = [HTML, EPUB, PPTX, ODT, IPYNB, CSV, TSV, XLSX, RTF, ...textFileTypes];

const LIMIT = 20_000_000, ENTRY_LIMIT = 60_000_000, ROW_LIMIT = 20_000, CELL_LIMIT = 2_000_000;
const invalid = (): never => { throw { code: 'document-invalid' }; };
const tooLarge = (): never => { throw { code: 'document-limit' }; };
const ui = () => manifest.content.en.ui;

function decode(bytes: Uint8Array, label = 'utf-8') {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try { return new TextDecoder(label, { fatal: true }).decode(body); } catch { throw { code: 'invalid-encoding' }; }
}
/** A page may name its own encoding in the first bytes; anything unknown is read as UTF-8. */
function decodeHtml(bytes: Uint8Array) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048)), named = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  if (named && named !== 'utf-8' && named !== 'utf8') { try { return new TextDecoder(named).decode(bytes); } catch { /* unknown label */ } }
  if (bytes[0] === 0xff || bytes[0] === 0xfe) return decode(bytes);
  return new TextDecoder('utf-8').decode(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes);
}

const isElement = (node: AnyNode): node is Element => 'attribs' in node;
const kids = (node: AnyNode | undefined, name?: string) => node && 'children' in node ? node.children.filter((child): child is Element => isElement(child) && (!name || child.name === name)) : [];
function find(node: AnyNode | undefined, name: string, depth = 0): Element | undefined {
  if (!node || depth > 200) return;
  for (const child of kids(node)) { if (child.name === name) return child; const inner = find(child, name, depth + 1); if (inner) return inner; }
  return;
}
function all(node: AnyNode | undefined, name: string, out: Element[] = [], depth = 0): Element[] {
  if (!node || depth > 200) return out;
  for (const child of kids(node)) { if (child.name === name) out.push(child); else all(child, name, out, depth + 1); }
  return out;
}
function plain(node: AnyNode | undefined, depth = 0): string {
  if (!node || depth > 200) return '';
  if (node.type === 'text') return node.data;
  return 'children' in node ? node.children.map(child => plain(child, depth + 1)).join('') : '';
}
const xml = (bytes: Uint8Array) => parseDocument(decode(bytes), { xmlMode: true, decodeEntities: true });
const cell = (value: string) => { if (value.length > CELL_LIMIT) tooLarge(); return mdEscape(value.trim()).replace(/\r?\n/g, '<br>'); };
export function table(rows: string[][]) {
  const width = Math.max(0, ...rows.map(row => row.length)); if (!width || !rows.length) return '';
  const line = (row: string[]) => '| ' + Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ') + ' |';
  return [line(rows[0]!), line(Array<string>(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
}
const tidy = (text: string) => text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

/** ZIP containers are opened through the shared reader, which checks paths, sizes and ratios first. */
async function container(ctx: EngineContext, ref: ArtifactRef) {
  const entries = await inspectArchive(ctx, ref, 400_000_000), byName = new Map(entries.map(entry => [entry.name, entry]));
  return {
    names: entries.filter(entry => !entry.directory).map(entry => entry.name),
    has: (name: string) => byName.has(name),
    async read(name: string): Promise<Uint8Array> {
      const entry: ZipEntry | undefined = byName.get(name); if (!entry || entry.directory) return invalid(); if (entry.size > ENTRY_LIMIT) tooLarge();
      const out = new Uint8Array(entry.size); let at = 0;
      for await (const part of entryChunks(ctx, ref, entry)) { check(ctx); if (at + part.length > out.length) invalid(); out.set(part, at); at += part.length; }
      return out.subarray(0, at);
    },
  };
}
/** Resolve a relationship target against the part that owns it, without leaving the package. */
function resolve(base: string, target: string) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return '';
  const parts = target.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const part of target.split('#')[0]!.split('/')) { if (part === '..') { if (!parts.length) return ''; parts.pop(); } else if (part && part !== '.') parts.push(part); }
  let path = parts.join('/'); try { path = decodeURIComponent(path); } catch { /* keep as written */ }
  return path;
}
async function relations(pack: Awaited<ReturnType<typeof container>>, part: string) {
  const at = part.lastIndexOf('/'), rels = `${part.slice(0, at + 1)}_rels/${part.slice(at + 1)}.rels`, map = new Map<string, { target: string; type: string }>();
  if (!pack.has(rels)) return map;
  for (const rel of all(xml(await pack.read(rels)), 'Relationship')) map.set(rel.attribs.Id ?? '', { target: resolve(part, rel.attribs.Target ?? ''), type: rel.attribs.Type ?? '' });
  return map;
}

type Emphasis = (classes: string) => { bold: boolean; italic: boolean };
function html(source: string, emphasis?: Emphasis) { return toText(cleanHtml(source, new Set(), ['nav', 'aside', 'footer', 'noscript', 'head'], emphasis), true); }
/** Text already written as Markdown, placed in a table cell. */
const filled = (markdown: string) => markdown.trim().replace(/\r?\n+/g, '<br>');
/** Simple class rules in a book's style sheets: which classes mean bold, which italic. */
function classEmphasis(sheets: string[]): Emphasis | undefined {
  const bold = new Set<string>(), italic = new Set<string>();
  for (const sheet of sheets) for (const rule of sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const isBold = /font-weight\s*:\s*(?:bold|[6-9]00)/i.test(rule[2]!), isItalic = /font-style\s*:\s*(?:italic|oblique)/i.test(rule[2]!); if (!isBold && !isItalic) continue;
    for (const selector of rule[1]!.split(',')) { const name = /^\s*[a-z0-9]*\.([\w-]+)\s*$/i.exec(selector)?.[1]; if (!name) continue; if (isBold) bold.add(name); if (isItalic) italic.add(name); }
  }
  if (!bold.size && !italic.size) return;
  return classes => { const names = classes.split(/\s+/); return { bold: names.some(name => bold.has(name)), italic: names.some(name => italic.has(name)) }; };
}

async function epub(ctx: EngineContext, ref: ArtifactRef) {
  const pack = await container(ctx, ref); if (!pack.has('META-INF/container.xml')) invalid();
  const root = find(xml(await pack.read('META-INF/container.xml')), 'rootfile')?.attribs['full-path']; if (!root || !pack.has(root)) invalid();
  const opf = xml(await pack.read(root!)), items = new Map(all(opf, 'item').map(item => [item.attribs.id ?? '', item]));
  const title = plain(find(opf, 'dc:title')).trim(), parts: string[] = title ? ['# ' + mdEscape(title)] : [];
  let size = 0, sheetBytes = 0; const sheets: string[] = [];
  for (const item of items.values()) {
    if (item.attribs['media-type'] !== 'text/css') continue;
    const path = resolve(root!, item.attribs.href ?? ''); if (!path || !pack.has(path)) continue;
    const bytes = await pack.read(path); sheetBytes += bytes.length; if (sheetBytes > 2_000_000) break; sheets.push(new TextDecoder().decode(bytes));
  }
  const emphasis = classEmphasis(sheets);
  for (const itemref of all(find(opf, 'spine'), 'itemref')) {
    const item = items.get(itemref.attribs.idref ?? ''); if (!item || /\bnav\b/.test(item.attribs.properties ?? '')) continue;
    if (!/x?html/i.test(item.attribs['media-type'] ?? '')) continue;
    const path = resolve(root!, item.attribs.href ?? ''); if (!path || !pack.has(path)) continue;
    await pause(ctx); const text = html(decodeHtml(await pack.read(path)), emphasis).trim(); if (!text) continue;
    size += text.length; if (size > LIMIT) tooLarge(); parts.push(text);
  }
  if (!parts.length) invalid();
  return parts.join('\n\n');
}

/** DrawingML paragraphs: runs keep bold and italic, body placeholders become bullets by level. */
function drawingParagraphs(body: Element | undefined, bullets: boolean) {
  const lines: { item: boolean; text: string }[] = [];
  for (const paragraph of kids(body, 'a:p')) {
    let text = '';
    for (const run of kids(paragraph)) {
      if (run.name === 'a:br') text += '\n';
      if (run.name !== 'a:r' && run.name !== 'a:fld') continue;
      const value = mdEscape(plain(kids(run, 'a:t')[0])), style = kids(run, 'a:rPr')[0]?.attribs ?? {};
      if (!value.trim()) { text += value; continue; }
      const mark = style.b === '1' ? '**' : style.i === '1' ? '*' : '';
      text += mark ? value.replace(/^(\s*)(.*?)(\s*)$/s, `$1${mark}$2${mark}$3`) : value;
    }
    text = text.trim(); if (!text) continue;
    const properties = kids(paragraph, 'a:pPr')[0], level = Math.min(8, Math.max(0, Number(properties?.attribs.lvl ?? 0) || 0));
    // A paragraph is a list item when its text box is a body placeholder or it carries its own bullet or number.
    const numbered = kids(properties, 'a:buAutoNum').length > 0, marked = numbered || kids(properties, 'a:buChar').length > 0, item = kids(properties, 'a:buNone').length ? false : bullets || marked;
    lines.push({ item, text: item ? '  '.repeat(level) + (numbered ? '1. ' : '- ') + text.replace(/\n+/g, ' ') : text.replace(/\n/g, '\\\n') });
  }
  return lines.map((line, index) => (index ? (line.item && lines[index - 1]!.item ? '\n' : '\n\n') : '') + line.text).join('');
}
function slideContent(doc: AnyNode) {
  let title = ''; const blocks: string[] = [];
  const visit = (node: Element, depth = 0) => {
    if (depth > 50) return;
    for (const shape of kids(node)) {
      if (shape.name === 'p:grpSp') visit(shape, depth + 1);
      else if (shape.name === 'p:graphicFrame') {
        for (const grid of all(shape, 'a:tbl')) {
          const rows = kids(grid, 'a:tr').map(row => kids(row, 'a:tc').map(tc => filled(drawingParagraphs(kids(tc, 'a:txBody')[0], false))));
          const text = table(rows); if (text) blocks.push(text);
        }
      } else if (shape.name === 'p:sp') {
        const placeholder = find(kids(shape, 'p:nvSpPr')[0], 'p:ph'), kind = placeholder?.attribs.type ?? (placeholder ? 'body' : ''), body = kids(shape, 'p:txBody')[0];
        if (['dt', 'ftr', 'sldNum', 'hdr'].includes(kind)) continue;
        if (kind === 'title' || kind === 'ctrTitle') { title ||= drawingParagraphs(body, false).replace(/\s+/g, ' ').trim(); continue; }
        const text = drawingParagraphs(body, kind === 'body' || kind === 'obj'); if (text) blocks.push(text);
      }
    }
  };
  const tree = find(doc, 'p:spTree'); if (tree) visit(tree);
  return { title, blocks };
}
async function pptx(ctx: EngineContext, ref: ArtifactRef) {
  const pack = await container(ctx, ref), main = 'ppt/presentation.xml'; if (!pack.has(main)) invalid();
  const rels = await relations(pack, main), order = all(xml(await pack.read(main)), 'p:sldId').map(id => rels.get(id.attribs['r:id'] ?? '')?.target ?? '').filter(path => path && pack.has(path));
  if (!order.length || order.length > 5000) invalid();
  const parts: string[] = []; let size = 0;
  for (let index = 0; index < order.length; index++) {
    await pause(ctx); const path = order[index]!, { title, blocks } = slideContent(xml(await pack.read(path)));
    const section = ['## ' + (title || ui().slideHeading!.replace('{n}', String(index + 1))), ...blocks];
    const notes = [...(await relations(pack, path)).values()].find(rel => rel.type.endsWith('/notesSlide'))?.target;
    if (notes && pack.has(notes)) {
      // The notes text is the body placeholder; a file without placeholders keeps every text box except slide furniture.
      const shapes = all(find(xml(await pack.read(notes)), 'p:spTree'), 'p:sp'), kindOf = (shape: Element) => find(kids(shape, 'p:nvSpPr')[0], 'p:ph')?.attribs.type;
      const text = (shapes.some(shape => kindOf(shape) === 'body') ? shapes.filter(shape => kindOf(shape) === 'body') : shapes.filter(shape => !['sldImg', 'sldNum', 'dt', 'hdr', 'ftr'].includes(kindOf(shape) ?? ''))).map(shape => drawingParagraphs(kids(shape, 'p:txBody')[0], false)).filter(Boolean).join('\n\n');
      if (text) section.push('**' + ui().notesHeading + '**', text.split('\n').map(line => '> ' + line).join('\n'));
    }
    const text = section.join('\n\n'); size += text.length; if (size > LIMIT) tooLarge(); parts.push(text);
  }
  return parts.join('\n\n');
}

async function odt(ctx: EngineContext, ref: ArtifactRef) {
  const pack = await container(ctx, ref); if (!pack.has('content.xml')) invalid();
  const doc = xml(await pack.read('content.xml')), body = find(find(doc, 'office:body'), 'office:text'); if (!body) invalid();
  const styles = new Map<string, { bold: boolean; italic: boolean }>();
  for (const style of all(doc, 'style:style')) { const props = kids(style, 'style:text-properties')[0]?.attribs ?? {}; styles.set(style.attribs['style:name'] ?? '', { bold: props['fo:font-weight'] === 'bold', italic: props['fo:font-style'] === 'italic' }); }
  let budget = 0;
  const inline = (node: AnyNode, depth = 0): string => {
    if (depth > 100 || ++budget > 5_000_000) return tooLarge();
    if (node.type === 'text') return mdEscape(node.data);
    if (!isElement(node)) return '';
    if (node.name === 'text:s') return ' '.repeat(Math.min(64, Number(node.attribs['text:c'] ?? 1) || 1));
    if (node.name === 'text:tab') return ' ';
    if (node.name === 'text:line-break') return '  \n';
    if (['text:note', 'office:annotation', 'text:tracked-changes', 'draw:frame'].includes(node.name)) return '';
    const inner = node.children.map(child => inline(child, depth + 1)).join('');
    if (node.name === 'text:a') { const href = node.attribs['xlink:href'] ?? ''; return /^(?:https?:\/\/|mailto:)/i.test(href) && inner.trim() ? `[${inner}](${href.replace(/[()\s<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())})` : inner; }
    if (node.name === 'text:span' && inner.trim()) { const style = styles.get(node.attribs['text:style-name'] ?? ''), mark = style?.bold ? '**' : style?.italic ? '*' : ''; return mark ? inner.replace(/^(\s*)(.*?)(\s*)$/s, `$1${mark}$2${mark}$3`) : inner; }
    return inner;
  };
  const block = (node: Element, depth: number, listDepth: number): string => {
    if (depth > 100) return tooLarge();
    if (node.name === 'text:h') { const level = Math.min(6, Math.max(1, Number(node.attribs['text:outline-level'] ?? 1) || 1)), text = inline(node).replace(/\s+/g, ' ').trim(); return text ? '#'.repeat(level) + ' ' + text : ''; }
    if (node.name === 'text:p') return inline(node).trim();
    if (node.name === 'text:list') return kids(node, 'text:list-item').map(item => {
      const inner = kids(item).map(child => child.name === 'text:list' ? '\n' + block(child, depth + 1, listDepth + 1) : block(child, depth + 1, listDepth)).filter(Boolean);
      return '  '.repeat(listDepth) + '- ' + inner.join(' ').replace(/ ?\n/g, '\n').trim();
    }).filter(line => line.trim() !== '-').join('\n');
    if (node.name === 'table:table') return table(all(node, 'table:table-row').map(row => kids(row, 'table:table-cell').map(tc => filled(kids(tc).map(child => block(child, depth + 1, 0)).filter(Boolean).join('\n')))));
    if (['text:section', 'text:index-body', 'text:table-of-content'].includes(node.name)) return kids(node).map(child => block(child, depth + 1, listDepth)).filter(Boolean).join('\n\n');
    return '';
  };
  const text = kids(body).map(node => block(node, 0, 0)).filter(Boolean).join('\n\n'); if (text.length > LIMIT) tooLarge();
  return text;
}

function notebook(bytes: Uint8Array) {
  let book: unknown; try { book = JSON.parse(decode(bytes)); } catch (error) { if ((error as { code?: string })?.code) throw error; return invalid(); }
  const root = book as { cells?: unknown; metadata?: { kernelspec?: { language?: unknown }; language_info?: { name?: unknown } }; worksheets?: { cells?: unknown }[] };
  const cells = Array.isArray(root?.cells) ? root.cells : Array.isArray(root?.worksheets?.[0]?.cells) ? root.worksheets![0]!.cells as unknown[] : invalid();
  const named = root.metadata?.language_info?.name ?? root.metadata?.kernelspec?.language, language = typeof named === 'string' && /^[\w+#.-]{1,24}$/.test(named) ? named.toLowerCase() : '';
  const source = (value: unknown) => Array.isArray(value) ? value.filter(line => typeof line === 'string').join('') : typeof value === 'string' ? value : '';
  const fence = (text: string, info: string) => { const ticks = '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map(run => run.length + 1))); return `${ticks}${info}\n${text.replace(/\n+$/, '')}\n${ticks}`; };
  const parts: string[] = [];
  for (const item of cells as { cell_type?: unknown; source?: unknown; input?: unknown; outputs?: unknown }[]) {
    if (!item || typeof item !== 'object') continue;
    const text = source(item.source ?? item.input);
    if (item.cell_type === 'markdown') { if (text.trim()) parts.push(text.trim()); }
    else if (item.cell_type === 'raw') { if (text.trim()) parts.push(fence(text, '')); }
    else if (item.cell_type === 'code') {
      if (text.trim()) parts.push(fence(text, language));
      for (const output of Array.isArray(item.outputs) ? item.outputs as { output_type?: unknown; text?: unknown; data?: Record<string, unknown>; ename?: unknown; evalue?: unknown }[] : []) {
        if (!output || typeof output !== 'object') continue;
        const shown = output.output_type === 'stream' ? source(output.text) : output.output_type === 'error' ? `${typeof output.ename === 'string' ? output.ename : ''}: ${typeof output.evalue === 'string' ? output.evalue : ''}` : source(output.data?.['text/plain'] ?? output.text);
        if (shown.trim()) parts.push(fence(shown.length > 20_000 ? shown.slice(0, 20_000) + '\n…' : shown, 'text'));
      }
    }
  }
  const text = parts.join('\n\n'); if (text.length > LIMIT) tooLarge();
  return text;
}

/** RFC 4180 fields: quoted cells may hold delimiters, quotes and line breaks. */
export function delimited(text: string, delimiter?: string) {
  const first = text.slice(0, text.search(/\r?\n|$/) || text.length);
  const mark = delimiter ?? ([',', '\t', ';', '|'].map(d => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0]);
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false, started = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) { if (char === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += char; continue; }
    if (char === '"' && !field) { quoted = true; started = true; }
    else if (char === mark) { row.push(field); field = ''; started = true; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && text[i + 1] === '\n') i++; if (started || field) { row.push(field); rows.push(row); if (rows.length > ROW_LIMIT) tooLarge(); } row = []; field = ''; started = false; }
    else { field += char; started = true; }
  }
  if (quoted) invalid();
  if (started || field) { row.push(field); rows.push(row); }
  return rows;
}

const dateFormats = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
function serialDate(serial: number, system1904: boolean, timeOnly: boolean) {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2_958_465) return String(serial);
  const ms = Math.round((serial - (system1904 ? -1462 : 0) - 25569) * 86_400_000), iso = new Date(ms).toISOString();
  if (timeOnly) return iso.slice(11, 19);
  return iso.slice(11, 19) === '00:00:00' ? iso.slice(0, 10) : iso.slice(0, 10) + ' ' + iso.slice(11, 19);
}
async function workbook(ctx: EngineContext, ref: ArtifactRef) {
  const pack = await container(ctx, ref), main = 'xl/workbook.xml'; if (!pack.has(main)) invalid();
  const book = xml(await pack.read(main)), rels = await relations(pack, main), system1904 = ['1', 'true'].includes(find(book, 'workbookPr')?.attribs.date1904 ?? '');
  const shared = pack.has('xl/sharedStrings.xml') ? all(xml(await pack.read('xl/sharedStrings.xml')), 'si').map(si => all(si, 't').filter(t => (t.parent as Element | null)?.name !== 'rPh').map(t => plain(t)).join('')) : [];
  const dateStyle: ('date' | 'time' | '')[] = [];
  if (pack.has('xl/styles.xml')) {
    const styles = xml(await pack.read('xl/styles.xml')), custom = new Map(all(find(styles, 'numFmts'), 'numFmt').map(f => [Number(f.attribs.numFmtId), f.attribs.formatCode ?? '']));
    for (const xf of kids(find(styles, 'cellXfs'), 'xf')) {
      const id = Number(xf.attribs.numFmtId ?? 0), code = (custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      const day = /[dy]/i.test(code) || (dateFormats.has(id) && ![18, 19, 20, 21, 45, 46, 47].includes(id)), time = /[hs]/i.test(code) || [18, 19, 20, 21, 45, 46, 47].includes(id);
      dateStyle.push(custom.has(id) ? (day || /m/i.test(code) && !time && !/[0#]/.test(code) ? 'date' : time ? 'time' : '') : dateFormats.has(id) ? (day ? 'date' : 'time') : '');
    }
  }
  const column = (reference: string) => { let n = 0; for (const char of reference) { const code = char.charCodeAt(0); if (code < 65 || code > 90) break; n = n * 26 + code - 64; } return n - 1; };
  const parts: string[] = []; let size = 0;
  for (const sheet of all(find(book, 'sheets'), 'sheet')) {
    const path = rels.get(sheet.attribs['r:id'] ?? '')?.target; if (!path || !pack.has(path) || sheet.attribs.state === 'hidden' || sheet.attribs.state === 'veryHidden') continue;
    await pause(ctx); const rows: string[][] = [];
    for (const row of all(find(xml(await pack.read(path)), 'sheetData'), 'row')) {
      const cells: string[] = []; let next = 0;
      for (const c of kids(row, 'c')) {
        const at = c.attribs.r ? column(c.attribs.r) : next; if (at < 0 || at > 16_383) invalid(); next = at + 1;
        const kind = c.attribs.t ?? 'n', raw = plain(kids(c, 'v')[0]);
        let value = kind === 's' ? shared[Number(raw)] ?? '' : kind === 'inlineStr' ? all(c, 't').map(t => plain(t)).join('') : kind === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : raw;
        if (kind === 'n' && raw) { const style = dateStyle[Number(c.attribs.s ?? -1)]; if (style) value = serialDate(Number(raw), system1904, style === 'time'); }
        while (cells.length < at) cells.push(''); cells[at] = cell(value);
      }
      if (cells.some(Boolean)) { rows.push(cells); if (rows.length > ROW_LIMIT) tooLarge(); }
    }
    const text = table(rows); if (!text) continue;
    size += text.length; if (size > LIMIT) tooLarge(); parts.push('## ' + mdEscape(sheet.attribs.name ?? ''), text);
  }
  if (!parts.length) invalid();
  return parts.join('\n\n');
}

/** One source file in, Markdown text out. */
export async function toMarkdown(ctx: EngineContext, ref: ArtifactRef): Promise<string> {
  if (!markdownSources.includes(ref.type)) throw { code: 'intake-invalid' };
  if (textFileTypes.includes(ref.type)) {
    if (ref.bytes > LIMIT) tooLarge();
    const bytes = await ctx.files.read(ref); check(ctx);
    if (bytes.length > LIMIT) tooLarge();
    const text = plainToMarkdown(bytes, ref.type, ref.name);
    if (text.length > LIMIT) tooLarge();
    return text;
  }
  let text: string;
  if (ref.type === EPUB) text = await epub(ctx, ref);
  else if (ref.type === PPTX) text = await pptx(ctx, ref);
  else if (ref.type === ODT) text = await odt(ctx, ref);
  else if (ref.type === XLSX) text = await workbook(ctx, ref);
  else {
    if (ref.bytes > LIMIT) tooLarge();
    const bytes = await ctx.files.read(ref); check(ctx);
    text = ref.type === RTF ? rtfToMarkdown(bytes, table) : ref.type === HTML ? html(decodeHtml(bytes)) : ref.type === IPYNB ? notebook(bytes) : table(delimited(decode(bytes), ref.type === TSV ? '\t' : undefined).map(row => row.map(cell)));
  }
  if (text.length > LIMIT) tooLarge();
  return tidy(text);
}
