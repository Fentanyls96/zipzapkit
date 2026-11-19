import { entryChunks, inspectArchive, safePath, type ZipEntry } from './archive.js';
import type { ArtifactRef, EngineContext } from './contract.js';
import { SaxesParser, type SaxesTagNS } from 'saxes';

const EXPANDED_LIMIT = 400_000_000;
const ENTRY_LIMIT = 60_000_000;
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
// Bound the number of rows delivered by one SAX write, even for very compact XML.
const XML_CHUNK = 16_384;

const invalid = (): never => { throw { code: 'xlsx-invalid' }; };
const attr = (tag: SaxesTagNS, name: string) => tag.attributes[name]?.value;
const xmlText = (text: string) => text.replace(/_x([\da-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

function xml(root: string) {
  const parser = new SaxesParser({ xmlns: true, position: false });
  const path: string[] = [];
  parser.on('error', invalid);
  parser.on('doctype', invalid);
  parser.on('closetag', () => { path.pop(); });
  const onOpen = (enter: (tag: SaxesTagNS) => void) => parser.on('opentag', tag => {
    if (!path.length && tag.local !== root) invalid();
    path.push(tag.local);
    enter(tag);
  });
  onOpen(() => {});
  return { parser, path, onOpen };
}

async function* xmlChunks(ctx: EngineContext, ref: ArtifactRef, entry: ZipEntry) {
  if (entry.size > ENTRY_LIMIT) throw { code: 'archive-size' };
  let decoder: TextDecoder | undefined;
  for await (const bytes of entryChunks(ctx, ref, entry)) {
    if (!bytes.length) continue;
    decoder ??= new TextDecoder(
      bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
        : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8',
      { fatal: true },
    );
    for (let at = 0; at < bytes.length; at += XML_CHUNK) {
      yield decoder.decode(bytes.subarray(at, at + XML_CHUNK), { stream: true });
    }
  }
  if (decoder) yield decoder.decode();
}

type ReadXml = (part: ZipEntry) => AsyncIterable<string>;
async function readXml(read: ReadXml, part: ZipEntry, parser: SaxesParser<{ xmlns: true; position: false }>) {
  for await (const chunk of read(part)) parser.write(chunk);
  parser.close();
}

function partPath(owner: string, target: string) {
  // OPC paths are package-relative URIs. External relationships never become parts.
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return;
  const path = target.startsWith('/') ? [] : owner.split('/').slice(0, -1);
  for (const segment of target.split('#')[0]!.split('/')) {
    if (segment === '..') {
      if (!path.length) return;
      path.pop();
    } else if (segment && segment !== '.') path.push(segment);
  }
  try { return safePath(decodeURIComponent(path.join('/'))); } catch { return; }
}

interface Relationship { path: string; type: string }
async function relationships(read: ReadXml, part: ZipEntry | undefined, owner: string) {
  const result = new Map<string, Relationship>();
  if (!part) return result;
  const { parser, path, onOpen } = xml('Relationships');
  onOpen(tag => {
    if (tag.local !== 'Relationship' || path.length !== 2) return;
    const id = attr(tag, 'Id'), target = attr(tag, 'Target'), type = attr(tag, 'Type');
    if (!id || !target || !type || attr(tag, 'TargetMode') === 'External') return;
    const resolved = partPath(owner, target);
    if (resolved) result.set(id, { path: resolved, type });
  });
  await readXml(read, part, parser);
  return result;
}

/** A text element in a plain string or in a rich text run. Phonetic runs have a different path. */
function stringText(path: string[], depth: number) {
  return path.at(-1) === 't' && (path.length === depth + 1 || path.length === depth + 2 && path.at(-2) === 'r');
}
async function sharedStrings(read: ReadXml, part: ZipEntry | undefined) {
  const strings: { raw: string; csv: string }[] = [];
  if (!part) return strings;
  const { parser, path } = xml('sst');
  let raw = '', csv = '', run = '';
  const text = (piece: string) => { if (path[1] === 'si' && stringText(path, 2)) run += piece; };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', tag => {
    if (path[1] === 'si' && stringText(path, 2)) {
      raw += run;
      csv += run.replace(/_x([0-9A-F]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      run = '';
    } else if (path.length === 2 && tag.local === 'si') {
      strings.push({ raw, csv });
      raw = '';
      csv = '';
    }
    path.pop();
  });
  await readXml(read, part, parser);
  return strings;
}

const builtinTimes = new Set([18, 19, 20, 21, 45, 46, 47]);
const builtinDates = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
type DateStyle = { csv: boolean; markdown: 'date' | 'time' | '' };

async function dateStyles(read: ReadXml, part: ZipEntry | undefined): Promise<DateStyle[]> {
  if (!part) return [];
  const custom = new Map<number, string>(), formats: number[] = [];
  const { parser, path, onOpen } = xml('styleSheet');
  onOpen(tag => {
    if (path.length !== 3) return;
    if (path[1] === 'numFmts' && tag.local === 'numFmt') custom.set(Number(attr(tag, 'numFmtId')), attr(tag, 'formatCode') ?? '');
    if (path[1] === 'cellXfs' && tag.local === 'xf') formats.push(Number(attr(tag, 'numFmtId') ?? 0));
  });
  await readXml(read, part, parser);
  return formats.map((id, index) => {
    // CSV historically recognised the standard, non-localised built-ins and
    // dates in custom formats. Markdown also handles the locale-specific IDs.
    const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]/g, '');
    const csv = index > 0 && (code === undefined
      ? id >= 14 && id <= 22 || builtinTimes.has(id)
      : /[ymdhMsb]/.test(code));
    if (code === undefined) return { csv, markdown: builtinDates.has(id) ? 'date' : builtinTimes.has(id) ? 'time' : '' };
    const tokens = code.replace(/\\./g, '');
    const day = /[dy]/i.test(tokens), time = /[hs]/i.test(tokens);
    return { csv, markdown: day || /m/i.test(tokens) && !time && !/[0#]/.test(tokens) ? 'date' : time ? 'time' : '' };
  });
}

interface SheetCell {
  kind: string;
  raw: string;
  style: number;
  formula: boolean;
  cached: boolean;
}
interface SheetRow { number: number; cells: (SheetCell | undefined)[] }
interface Merge { top: number; bottom: number; left: number; right: number }
interface SheetLayout { columns: number; rowCount: number; first: string[]; merges: Merge[] }
interface SheetInfo { name: string; state: string; relationshipId: string }
interface WorkbookFormats { system1904: boolean; shared: Awaited<ReturnType<typeof sharedStrings>>; styles: DateStyle[] }

function index(value: number, max: number) {
  if (!Number.isInteger(value) || value < 1 || value > max) invalid();
  return value;
}
function address(value: string): [number, number] {
  const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(value) ?? invalid();
  let col = 0;
  for (const letter of match[1]!) col = col * 26 + letter.charCodeAt(0) - 64;
  return [index(Number(match[2]), MAX_ROWS), index(col, MAX_COLUMNS) - 1];
}

async function* sheetRows(read: ReadXml, part: ZipEntry, onMerge?: (merge: Merge) => void): AsyncGenerator<SheetRow> {
  const { parser, path, onOpen } = xml('worksheet');
  const pending: SheetRow[] = [];
  let row: SheetRow | undefined, cell: SheetCell | undefined;
  let rowNumber = 0, column = -1;
  onOpen(tag => {
    if (path.length === 3 && path[1] === 'sheetData' && tag.local === 'row') {
      const number = index(Number(attr(tag, 'r') ?? rowNumber + 1), MAX_ROWS);
      if (number <= rowNumber) invalid();
      rowNumber = number;
      row = { number, cells: [] };
      column = -1;
    } else if (row && path.length === 4 && tag.local === 'c') {
      const ref = attr(tag, 'r'), [line, at] = ref ? address(ref) : [rowNumber, column + 1];
      if (line !== rowNumber || at >= MAX_COLUMNS || row.cells[at]) invalid();
      column = at;
      cell = { kind: attr(tag, 't') ?? 'n', style: Number(attr(tag, 's') ?? -1), raw: '', formula: false, cached: false };
    } else if (cell && path.length === 5) {
      if (tag.local === 'f') cell.formula = true;
      if (tag.local === 'v' || tag.local === 'is') cell.cached = true;
    } else if (onMerge && path.length === 3 && path[1] === 'mergeCells' && tag.local === 'mergeCell') {
      const [start, end] = (attr(tag, 'ref') ?? '').split(':');
      const [top, left] = address(start ?? ''), [bottom, right] = address(end ?? start ?? '');
      if (bottom < top || right < left) invalid();
      onMerge({ top, bottom, left, right });
    }
  });
  const text = (piece: string) => {
    if (cell && (path.length === 5 && path[4] === 'v' || path[4] === 'is' && stringText(path, 5))) cell.raw += piece;
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', tag => {
    if (cell && path.length === 4 && tag.local === 'c') {
      row!.cells[column] = cell;
      cell = undefined;
    } else if (row && path.length === 3 && tag.local === 'row') {
      pending.push(row);
      row = undefined;
    }
    path.pop();
  });
  for await (const chunk of read(part)) {
    parser.write(chunk);
    yield* pending;
    pending.length = 0;
  }
  parser.close();
}

function excelDate(serial: number, system1904: boolean) {
  return new Date(Math.round((serial - 25569 + (system1904 ? 1462 : 0)) * 86_400_000));
}

function cellText(cell: SheetCell | undefined, book: WorkbookFormats, format: 'csv' | 'markdown'): string {
  if (!cell) return '';
  const { kind, raw, style, formula } = cell;
  // An empty cached string is a valid result. An empty numeric cache is missing.
  if (formula && (!cell.cached || !raw && kind !== 'str' && kind !== 'inlineStr')) {
    if (format === 'csv') throw { code: 'formula-result-missing' };
    return '';
  }
  if (kind === 'inlineStr' || kind === 'str') return format === 'csv' ? xmlText(raw) : raw;
  if (!raw) return '';
  if (kind === 's') {
    const value = book.shared[Number(raw)];
    return (format === 'csv' ? value?.csv : value?.raw) ?? '';
  }
  if (kind === 'e') return raw;
  if (kind === 'b') return format === 'csv' ? String(parseInt(raw, 10) !== 0) : raw === '1' ? 'TRUE' : 'FALSE';
  const dateStyle = book.styles[style];
  if (format === 'csv') {
    const number = parseFloat(raw);
    return dateStyle?.csv ? excelDate(number, book.system1904).toISOString() : String(number);
  }
  if (kind === 'n' && dateStyle?.markdown) {
    const serial = Number(raw);
    if (!Number.isFinite(serial) || serial < 0 || serial > 2_958_465) return String(serial);
    const iso = excelDate(serial, book.system1904).toISOString(), time = iso.slice(11, 19);
    if (dateStyle.markdown === 'time') return time;
    return time === '00:00:00' ? iso.slice(0, 10) : iso.slice(0, 10) + ' ' + time;
  }
  return raw;
}

export async function openXlsx(ctx: EngineContext, ref: ArtifactRef) {
  const entries = await inspectArchive(ctx, ref, EXPANDED_LIMIT);
  const parts = new Map(entries.filter(entry => !entry.directory).map(entry => [entry.name, entry]));
  const read: ReadXml = entry => xmlChunks(ctx, ref, entry);
  const rootRels = await relationships(read, parts.get('_rels/.rels'), '');
  const main = [...rootRels.values()].find(rel => rel.type.endsWith('/officeDocument'))?.path ?? 'xl/workbook.xml';
  const workbook = parts.get(main) ?? invalid(), slash = main.lastIndexOf('/') + 1, dir = main.slice(0, slash);
  const rels = await relationships(read, parts.get(dir + '_rels/' + main.slice(slash) + '.rels'), main);
  const relatedPart = (type: string) => parts.get([...rels.values()].find(rel => rel.type.endsWith('/' + type))?.path ?? dir + type + '.xml');
  const { parser, path, onOpen } = xml('workbook');
  const sheetInfos: SheetInfo[] = [];
  let system1904 = false;
  onOpen(tag => {
    if (path.length === 2 && tag.local === 'workbookPr') system1904 = ['1', 'true'].includes(attr(tag, 'date1904') ?? '');
    if (path.length === 3 && path[1] === 'sheets' && tag.local === 'sheet') {
      const id = Object.values(tag.attributes).find(attribute => attribute.local === 'id' && attribute.uri.endsWith('/relationships'));
      sheetInfos.push({ name: attr(tag, 'name') ?? '', state: attr(tag, 'state') ?? 'visible', relationshipId: id?.value ?? '' });
    }
  });
  await readXml(read, workbook, parser);
  const book = {
    system1904,
    shared: await sharedStrings(read, relatedPart('sharedStrings')),
    styles: await dateStyles(read, relatedPart('styles')),
  };
  return sheetInfos.flatMap(info => {
    const relationship = rels.get(info.relationshipId);
    if (!relationship || !relationship.type.endsWith('/worksheet')) return [];
    const part = parts.get(relationship.path) ?? invalid();
    return [openSheet(read, part, info, book)];
  });
}

function openSheet(read: ReadXml, part: ZipEntry, info: SheetInfo, book: WorkbookFormats) {
  return {
    name: info.name,
    state: info.state,
    async *markdownRows() {
      for await (const row of sheetRows(read, part)) yield row.cells.map(cell => cellText(cell, book, 'markdown'));
    },
    async csvLayout(): Promise<SheetLayout> {
      let first: SheetRow['cells'] = [], width = 0, rowCount = 0;
      const merges: Merge[] = [];
      for await (const row of sheetRows(read, part, merge => merges.push(merge))) {
        if (row.number === 1) first = row.cells;
        rowCount = row.number;
        // Formatting-only cells extend a populated row, but don't give an empty sheet columns.
        const populated = row.cells.some(cell => cell?.raw || cell?.formula);
        if (populated) {
          let length = row.cells.length;
          while (length > 0 && !present(row.cells[length - 1])) length--;
          width = Math.max(width, length);
        }
      }
      merges.sort((a, b) => a.top - b.top);
      for (const merge of merges) {
        rowCount = Math.max(rowCount, merge.bottom);
        width = Math.max(width, merge.right + 1);
      }
      const firstText = Array.from({ length: width }, (_, col) => cellText(first[col], book, 'csv'));
      for (const merge of merges) {
        if (merge.top > 1) break;
        firstText.fill(firstText[merge.left]!, merge.left + 1, merge.right + 1);
      }
      return { columns: width, rowCount, first: firstText, merges };
    },
    async *csvRows(layout: SheetLayout) {
      const source = sheetRows(read, part);
      let next = await source.next(), mergeIndex = 0;
      let active: { merge: Merge; value: string }[] = [];
      try {
        for (let number = 1; number <= layout.rowCount; number++) {
          const row = next.value?.number === number ? next.value : undefined;
          active = active.filter(({ merge }) => merge.bottom >= number);
          while (layout.merges[mergeIndex]?.top === number) {
            const merge = layout.merges[mergeIndex++]!;
            active.push({ merge, value: cellText(row?.cells[merge.left], book, 'csv') });
          }
          const values = Array.from({ length: layout.columns }, (_, col) => cellText(row?.cells[col], book, 'csv'));
          for (const { merge, value } of active) values.fill(value, merge.left, merge.right + 1);
          yield values;
          if (row) next = await source.next();
        }
      } finally {
        await source.return(undefined);
      }
    },
  };
}

function present(cell: SheetCell | undefined) {
  return cell && (cell.raw || cell.formula || cell.style > 0);
}
