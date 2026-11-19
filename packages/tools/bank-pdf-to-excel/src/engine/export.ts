import type { ArtifactRef, OperationHandler } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
import { writeXlsx, type CellFormat, type XlsxRow } from '@repo/core/xlsx';
import { manifest } from '../manifest.js';
import { recompute } from './statement/check.js';
import { decimalString } from './statement/amounts.js';
import { redactDescription } from './statement/redact.js';
import { TABLE_TYPE, type StatementRow, type StatementTable } from './statement/types.js';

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
  let output: ArtifactRef;
  if (request.params.format === 'csv') {
    const lines = [headers.map(quoted).join(','), ...rows.map(row => values(row,true).map(value=>quoted(String(value ?? ''))).join(','))];
    const bytes = new TextEncoder().encode(lines.join('\r\n') + '\r\n');
    if (ctx.signal.aborted) throw {code:'cancelled'};
    output = await ctx.files.write(bytes, { type: 'text/csv', name: 'statement.csv' });
  } else if (request.params.format === undefined || request.params.format === 'xlsx') {
    const formats: Partial<Record<(typeof fields)[number], CellFormat>> = {
      date: 'date', secondaryDate: 'date', description: 'text', reference: 'text', account: 'text',
      debit: table.minorUnitDigits, credit: table.minorUnitDigits, balance: table.minorUnitDigits,
    };
    const columns = fields.map((field, index) => ({
      header: headers[index]!, width: field === 'description' ? 60 : field === 'reference' ? 26 : 18,
      format: formats[field],
    }));
    function* statementRows(): Iterable<XlsxRow> {
      for (const row of rows) yield { values: values(row, false), warning: row.check === 'mismatch' };
    }
    const owned = new Set<string>();
    try {
      output = await writeXlsx(ctx, 'statement.xlsx', [{ name: labels.exportSheet!, columns, rows: statementRows() }], owned);
    } catch (error) {
      for (const id of owned) await ctx.files.remove(id);
      throw error;
    }
  } else throw {code:'invalid-format'};
  if (ctx.signal.aborted) {await ctx.files.remove(output.id); throw {code:'cancelled'};}
  return {outputs:[output],summary:{exportedRows:rows.length,totalRows:table.rows.length,truncated:rows.length < table.rows.length}};
};
