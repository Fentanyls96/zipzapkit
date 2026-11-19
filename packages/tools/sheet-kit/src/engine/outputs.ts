import type { EngineContext } from '@repo/core/contract';
import Papa from 'papaparse';
import { writeXlsx, XLSX_DATA_ROWS, type CellValue, type XlsxSheet } from '@repo/core/xlsx';
import { check, CHUNK, Sink } from './io.js';
import { CSV, type Params, type Table } from './tables.js';
import { manifest } from '../manifest.js';
/** A signed plain number (-3, +1.5, -1,200.50, -1e3, -4%) is data, not a formula: leave it as typed. */
const plainNumber=/^[+-]?(?=\.?\d)(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:[eE][+-]?\d+)?%?$/;
export function safeCsv(value:string){return /^[=+\-@\t\r]/.test(value)&&!(/\d/.test(value)&&plainNumber.test(value))?"'"+value:value;}
export function csvLine(row:string[], keepText = false){
  return Papa.unparse([keepText ? row : row.map(safeCsv)], {delimiter:',',newline:'\r\n'})+'\r\n';
}
export class TextWriter {
  private buffer='';
  constructor(private sink:Sink, private keepText = false){}
  async text(value:string){this.buffer+=value;if(this.buffer.length>=CHUNK)await this.flush();}
  async row(row:string[]){await this.text(csvLine(row, this.keepText));}
  async flush(){if(this.buffer){const text=this.buffer;this.buffer='';await this.sink.text(text);}}
  async finish(){await this.flush();return this.sink.finish();}
}

export async function csvWriter(ctx: EngineContext, owned: Set<string>, keepText: boolean, name = manifest.content.en.ui.csvName!) {
  const sink = await new Sink(ctx, { name, type: CSV }, owned).open();
  return new TextWriter(sink, keepText);
}

export async function tableCsv(ctx: EngineContext, table: Table, owned: Set<string>, keepText: boolean, name?: string) {
  const writer = await csvWriter(ctx, owned, keepText, name);
  await writer.row(table.columns);
  let rows = 0;
  for await (const row of table.rows()) {
    await writer.row(row);
    rows++;
  }
  return { ref: await writer.finish(), rows };
}
function detectedValue(value: string): CellValue {
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && value.replace(/\D/g, '').length <= 15) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + 'T00:00:00Z');
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return date;
  }
  return value;
}

export const EXCEL_DATA_ROWS = XLSX_DATA_ROWS;
export function sheetParts(rows: number, rowsPerSheet = EXCEL_DATA_ROWS) {
  return Math.max(1, Math.ceil(rows / rowsPerSheet));
}

async function* worksheetRows(source: AsyncGenerator<string[]>, count: number, detect: boolean) {
  for (let index = 0; index < count; index++) {
    const row = await source.next();
    if (row.done) throw { code: 'invalid-table' };
    yield { values: detect ? row.value.map(detectedValue) : row.value };
  }
}

export async function writeWorkbook(ctx: EngineContext, tables: Table[], params: Params, owned: Set<string>, rowsPerSheet = EXCEL_DATA_ROWS) {
  const sheets: XlsxSheet[] = [], sources: AsyncGenerator<string[]>[] = [];
  const { xlsxName, sheetFallback } = manifest.content.en.ui;
  let rows = 0;
  try {
    for (const table of tables) {
      let count = 0;
      for await (const _ of table.rows()) {
        check(ctx);
        count++;
      }
      const parts = sheetParts(count, rowsPerSheet);
      if (sheets.length + parts > manifest.freeLimits.splitFiles!) throw { code: 'group-limit' };
      const base = table.name.replace(/\.[^.]+$/, '');
      const columns = table.columns.map(header => ({ header }));
      const source = table.rows();
      sources.push(source);
      for (let part = 0; part < parts; part++) {
        sheets.push({
          name: base, columns, part: part + 1,
          rows: worksheetRows(source, Math.min(rowsPerSheet, count - part * rowsPerSheet), params.detectTypes === true),
        });
      }
      rows += count;
    }
    const ref = await writeXlsx(ctx, xlsxName!, sheets, owned, { level: 1, bufferLimit: 8_000_000, fallbackName: sheetFallback! });
    return { ref, rows, sheets: sheets.length };
  } finally {
    for (const source of sources) await source.return(undefined);
  }
}
