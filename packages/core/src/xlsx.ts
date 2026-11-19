import type { EngineContext } from './contract.js';
import { Archive, check, one } from './archive.js';

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_DATA_ROWS = 1_048_575;
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const WORKBOOK_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const CHUNK = 65_536;
const encode = new TextEncoder();

export type CellValue = string | number | Date | null | undefined;
export type CellFormat = 'date' | 'text' | number; // A number selects the money precision (0–6).
export interface XlsxColumn {
  header: string;
  width?: number;
  format?: CellFormat | undefined;
}
export interface XlsxRow {
  values: readonly CellValue[];
  warning?: boolean;
}
export interface XlsxSheet {
  name: string;
  part?: number;
  columns: readonly XlsxColumn[];
  rows: Iterable<XlsxRow> | AsyncIterable<XlsxRow>;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function escapeText(value: string): string {
  return escapeXml(value.replace(/_x[\da-f]{4}_/gi, match => '_x005F_' + match.slice(1))
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, ch => `_x${ch.charCodeAt(0).toString(16).padStart(4, '0')}_`));
}

function sheetNames(sheets: readonly XlsxSheet[], fallbackName: string): string[] {
  const used = new Set<string>(['history']); // Excel reserves History.
  const trim = (name: string) => name.replace(/^[\s']+|[\s']+$/g, '');
  return sheets.map(sheet => {
    const base = trim(sheet.name.replace(/[\[\]*?:/\\\x00-\x1F\uFFFE\uFFFF]/g, ' ')) || fallbackName;
    let number = sheet.part ?? 1;
    while (true) {
      const suffix = number === 1 ? '' : ` ${number}`;
      // A 31-code-unit limit also works in readers that enforce it with JS string length.
      const stem = trim(base.slice(0, 31 - suffix.length).replace(/[\uD800-\uDBFF]$/, ''));
      const name = (stem + suffix).trim();
      const key = name.toLowerCase();
      if (!used.has(key)) {
        used.add(key);
        return name;
      }
      number++;
    }
  });
}

function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

// cellXfs indices: 0 general, 1 ISO date, 2 text, 3–9 money with 0–6 decimals,
// 10 bold header. Indices 11–21 repeat those formats with the warning colors.
const GENERAL = 0, DATE = 1, TEXT = 2, MONEY = 3, HEADER = 10, WARNING = 11;
const customFormats = ['yyyy-mm-dd', ...Array.from({ length: 7 }, (_, digits) => digits ? '0.' + '0'.repeat(digits) : '0')];
const numFmtIds = [0, 164, 49, 165, 166, 167, 168, 169, 170, 171, 0];
const xf = (numFmtId: number, fontId: number, fillId: number) =>
  `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}/>`;
const formats = numFmtIds.map((id, index) => xf(id, index === HEADER ? 1 : 0, 0));
const warnings = numFmtIds.map((id, index) => xf(id, index === HEADER ? 3 : 2, 2));
const font = '<sz val="11"/><name val="Calibri"/>';
const warningColor = '<color rgb="FF9C0006"/>';
const styles = `${XML}<styleSheet xmlns="${MAIN}">
<numFmts count="${customFormats.length}">${customFormats.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${code}"/>`).join('')}</numFmts>
<fonts count="4"><font>${font}</font><font><b/>${font}</font><font>${warningColor}${font}</font><font><b/>${warningColor}${font}</font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFD6D6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${formats.length + warnings.length}">${formats.join('')}${warnings.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellStyle(format: CellFormat | undefined): number {
  if (format === 'date') return DATE;
  if (format === 'text') return TEXT;
  return format === undefined ? GENERAL : MONEY + format;
}

function dateSerial(value: Date): number {
  // Excel's 1900 system reserves serial 60 for its fictitious leap day.
  const serial = value.getTime() / 86_400_000 + 25_569;
  return serial < 61 ? serial - 1 : serial;
}

function cellXml(value: CellValue, column: string, row: number, style: number): string {
  const ref = `<c r="${column}${row}"${style ? ` s="${style}"` : ''}`;
  if (typeof value === 'string') {
    return `${ref} t="inlineStr"><is><t xml:space="preserve">${escapeText(value)}</t></is></c>`;
  }
  const number = value instanceof Date ? dateSerial(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? `${ref}><v>${number}</v></c>` : style ? `${ref}/>` : '';
}

async function* worksheet(ctx: EngineContext, sheet: XlsxSheet, filter: string) {
  const columns = sheet.columns.map((column, index) => ({
    ...column, letter: columnName(index), style: cellStyle(column.format),
  }));
  const widths = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width ?? 18}" customWidth="1"/>`).join('');
  const views = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';
  let buffer = `${XML}<worksheet xmlns="${MAIN}">${views}${widths ? `<cols>${widths}</cols>` : ''}<sheetData>`;
  let rowNumber = 1;
  function rowXml(values: readonly CellValue[], header: boolean, warning = false) {
    let row = `<row r="${rowNumber}">`;
    for (let col = 0; col < values.length; col++) {
      const value = values[col], column = columns[col]!;
      if (typeof value === 'string' && value.length > 32_767) throw { code: 'cell-limit', detail: { row: rowNumber, column: col + 1 } };
      const style = header ? HEADER : value instanceof Date ? DATE : column.style;
      row += cellXml(value, column.letter, rowNumber, style + (warning ? WARNING : 0));
    }
    return row + '</row>';
  }
  buffer += rowXml(columns.map(column => column.header), true);
  for await (const row of sheet.rows) {
    check(ctx);
    if (++rowNumber > XLSX_DATA_ROWS + 1) throw { code: 'row-limit' };
    buffer += rowXml(row.values, false, row.warning);
    if (buffer.length >= CHUNK) {
      yield encode.encode(buffer);
      buffer = '';
    }
  }
  yield encode.encode(`${buffer}</sheetData><autoFilter ref="${filter}"/></worksheet>`);
}

const override = (part: string, type: string) => `<Override PartName="/${part}" ContentType="${type}"/>`;
const rel = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${type}" Target="${target}"/>`;
const rels = (body: string) => `${XML}<Relationships xmlns="${PACKAGE}/relationships">${body}</Relationships>`;

export async function writeXlsx(
  ctx: EngineContext, name: string, sheets: readonly XlsxSheet[], owned: Set<string>,
  options: { level?: 1 | 6; bufferLimit?: number; fallbackName?: string } = {},
) {
  const names = sheetNames(sheets, options.fallbackName ?? '1');
  const parts = sheets.map((sheet, index) => ({
    id: index + 1, name: names[index]!, path: `worksheets/sheet${index + 1}.xml`,
    filter: `A1:${columnName(Math.max(0, sheet.columns.length - 1))}1`, sheet,
  }));
  const overrides = [
    override('xl/workbook.xml', `${WORKBOOK_TYPE}.sheet.main+xml`),
    override('xl/styles.xml', `${WORKBOOK_TYPE}.styles+xml`),
    override('docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'),
    override('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'),
    ...parts.map(part => override(`xl/${part.path}`, `${WORKBOOK_TYPE}.worksheet+xml`)),
  ];
  const workbookSheets = parts.map(part => `<sheet name="${escapeText(part.name)}" sheetId="${part.id}" r:id="rId${part.id}"/>`).join('');
  const filters = parts.map(({ id, name, filter }) => {
    const range = filter.replace(/([A-Z]+)(\d+)/g, (_, column, row) => `$${column}$${row}`);
    const formula = escapeXml(`'${name.replace(/'/g, "''")}'!${range}`);
    return `<definedName name="_xlnm._FilterDatabase" localSheetId="${id - 1}" hidden="1">${formula}</definedName>`;
  }).join('');
  // ZIP requires a DOS timestamp. A fixed local date yields the same fields in every time zone.
  const mtime = new Date(1980, 0, 1);
  const archive = new Archive(ctx, name, owned, options.level, { type: XLSX, bufferLimit: options.bufferLimit, mtime });
  const entry = (path: string, contents: string) => archive.entry(path, one(encode.encode(contents)));
  try {
    await archive.open();
    await entry('[Content_Types].xml', `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.join('')}</Types>`);
    await entry('_rels/.rels', rels(
      rel(1, `${OFFICE}/officeDocument`, 'xl/workbook.xml') +
      rel(2, `${OFFICE}/extended-properties`, 'docProps/app.xml') +
      rel(3, `${PACKAGE}/metadata/core-properties`, 'docProps/core.xml'),
    ));
    await entry('docProps/app.xml', `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>`);
    await entry('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties"/>`);
    await entry('xl/workbook.xml', `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><bookViews><workbookView/></bookViews><sheets>${workbookSheets}</sheets><definedNames>${filters}</definedNames></workbook>`);
    await entry('xl/_rels/workbook.xml.rels', rels(parts.map(part => rel(part.id, `${OFFICE}/worksheet`, part.path)).join('') +
      rel(parts.length + 1, `${OFFICE}/styles`, 'styles.xml')));
    await entry('xl/styles.xml', styles);
    for (const part of parts) await archive.entry(`xl/${part.path}`, worksheet(ctx, part.sheet, part.filter));
    return await archive.finish();
  } catch (error) {
    archive.stop();
    throw error;
  }
}
