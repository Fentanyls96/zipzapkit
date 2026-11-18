import type { OperationHandler } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { manifest } from '../manifest.js';
import { recompute } from './statement/check.js';
import { decimalString } from './statement/amounts.js';
import { redactDescription } from './statement/redact.js';
import { TABLE_TYPE, type StatementRow, type StatementTable } from './statement/types.js';

// A browser host caches module bytes after parsing without evaluating ExcelJS.
// The module is still imported only by the XLSX operation. Node needs no setup.
let spreadsheetModuleUrl: string | undefined;
export function setSpreadsheetModuleUrl(url: string): void { spreadsheetModuleUrl = url; }

export function safeCsvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}
function quoted(value: string): string { return /[",\r\n]/.test(value) ? `"${value.replace(/"/g,'""')}"` : value; }
export const exportTable: OperationHandler = async (request, ctx) => {
  if (ctx.signal.aborted) throw {code:'cancelled'};
  if (request.params.redact === true && !ctx.entitlements.has('redact')) throw {code:'feature-required',detail:{feature:'redact'}};
  const input = request.inputs[0];
  if (!input || request.inputs.length !== 1 || input.type !== TABLE_TYPE) throw {code:'invalid-table'};
  let table: StatementTable;
  try {
    const data = JSON.parse(new TextDecoder().decode(await ctx.files.read(input))) as StatementTable;
    if (data.version !== 1 || !Array.isArray(data.rows) || !Number.isInteger(data.minorUnitDigits) || data.minorUnitDigits < 0 || data.minorUnitDigits > 6
      || !data.rows.every(row => typeof row.description === 'string' && Number.isInteger(row.page) && row.page > 0
        && [row.debit,row.credit,row.balance,row.amount].every(value => value === null || Number.isSafeInteger(value))
        && (row.date === null || /^\d{4}-\d{2}-\d{2}$/.test(row.date))
        && (row.secondaryDate == null || /^\d{4}-\d{2}-\d{2}$/.test(row.secondaryDate))
        && (row.reference === undefined || typeof row.reference === 'string'))) throw new Error();
    table = recompute(data);
  } catch { throw {code:'invalid-table'}; }
  const rows = table.rows.filter(row => ctx.entitlements.has('export-all-pages') || row.page <= manifest.freeLimits.exportPages!);
  const labels = resolveContent(manifest, 'en').ui;
  const sections=table.sections ?? [];
  const accounts=new Map(sections.flatMap(section=>section.rowIds.map(id=>[id,section.title] as const)));
  const hasAccounts=sections.length>1 && sections.some(section=>section.sign===null && section.title.trim());
  const fields = [...hasAccounts ? ['account'] : [],'date',...table.columnRoles.includes('secondaryDate') ? ['secondaryDate'] : [],...table.columnRoles.includes('reference') ? ['reference'] : [],'description','debit','credit','balance','page','check'] as (keyof StatementRow|'account')[];
  const headers=fields.map(field=>labels[`export${field[0]!.toUpperCase()+field.slice(1)}`]!);
  const description = (value: string) => request.params.redact === true ? redactDescription(value) : value;
  const values=(row:StatementRow,csv:boolean)=>fields.map(field=>{
    if(field==='account')return csv ? safeCsvText(accounts.get(row.id) ?? '') : accounts.get(row.id) ?? '';
    const value=row[field];
    if(field==='date' || field==='secondaryDate')return csv ? value ?? '' : value ? new Date(value+'T00:00:00Z') : null;
    if(['debit','credit','balance'].includes(field))return csv ? decimalString(value as number|null,table.minorUnitDigits) : value===null ? null : (value as number)/10**table.minorUnitDigits;
    if(field==='description' || field==='reference')return csv ? safeCsvText(description(String(value ?? ''))) : description(String(value ?? ''));
    return value;
  });
  let bytes: Uint8Array;
  let type: string, name: string;
  if (request.params.format === 'csv') {
    const lines = [headers.map(quoted).join(','), ...rows.map(row => values(row,true).map(value=>quoted(String(value ?? ''))).join(','))];
    bytes = new TextEncoder().encode(lines.join('\r\n') + '\r\n'); type = 'text/csv'; name = 'statement.csv';
  } else if (request.params.format === undefined || request.params.format === 'xlsx') {
    // Explicit browser build avoids filesystem/stream modules in a module worker.
    // This import is only evaluated on XLSX export, never on parse or CSV export.
    // A variable fallback keeps the Node-only resolver out of Vite's graph.
    // The browser host supplies the one cached lazy module, evaluated here only.
    const moduleUrl=spreadsheetModuleUrl ?? 'exceljs/dist/exceljs.min.js';
    const {default: ExcelJS} = await import(/* @vite-ignore */ moduleUrl) as typeof import('exceljs/dist/exceljs.min.js');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = '';
    const sheet = workbook.addWorksheet(labels.exportSheet!);
    sheet.columns = headers.map((header,index) => ({header,key:String(index),width:fields[index]==='description' ? 60 : fields[index]==='reference' ? 26 : 18}));
    sheet.getRow(1).font = {bold:true};
    sheet.views = [{state:'frozen',ySplit:1}]; sheet.autoFilter = `A1:${String.fromCharCode(64+fields.length)}1`;
    for (const value of rows) {
      if (ctx.signal.aborted) throw {code:'cancelled'};
      const row = sheet.addRow(values(value,false));
      fields.forEach((field,index)=>{
        const cell=row.getCell(index+1);
        if(field==='date' || field==='secondaryDate')cell.numFmt='yyyy-mm-dd';
        else if(field==='description' || field==='reference' || field==='account')cell.numFmt='@';
        else if(['debit','credit','balance'].includes(field))cell.numFmt=table.minorUnitDigits ? '0.'+'0'.repeat(table.minorUnitDigits) : '0';
      });
      if (value.check === 'mismatch') { row.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFFFD6D6'}}; row.font = {color:{argb:'FF9C0006'}}; }
    }
    bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
    type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; name = 'statement.xlsx';
  } else throw {code:'invalid-format'};
  if (ctx.signal.aborted) throw {code:'cancelled'};
  const output = await ctx.files.write(bytes,{type,name});
  if (ctx.signal.aborted) {await ctx.files.remove(output.id); throw {code:'cancelled'};}
  return {outputs:[output],summary:{exportedRows:rows.length,totalRows:table.rows.length,truncated:rows.length < table.rows.length}};
};
