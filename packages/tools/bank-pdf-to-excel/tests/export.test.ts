import { it, expect, afterEach, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { parseBytes, context } from '../scripts/support.js';
import { readFile } from 'node:fs/promises';
import { engine } from '../src/engine/index.js';
import { TABLE_TYPE, type StatementTable } from '../src/engine/statement/types.js';
import { redactDescription } from '../src/engine/statement/redact.js';
import type { EngineContext } from '@repo/core/contract';
import { safeCsvText } from '../src/engine/export.js';
afterEach(()=>vi.unstubAllGlobals());
async function table() {return parseBytes(new Uint8Array(await readFile(new URL('../fixtures/generated/separate.pdf',import.meta.url))));}
async function exported(table:StatementTable,params:Record<string,string|boolean>,ctx:EngineContext=context()) {
  const input=await ctx.files.write(new TextEncoder().encode(JSON.stringify(table)),{type:TABLE_TYPE,name:'table.json'});
  const result=await engine.operations.export!({inputs:[input],params},ctx);
  return {result,bytes:await ctx.files.read(result.outputs[0]!)};
}
it('enforces the free page allowance in CSV and XLSX with an explicit summary',async()=>{
  const data=await table();
  for(const format of ['csv','xlsx']) {
    const free=await exported(data,{format});
    expect(free.result.summary).toEqual({exportedRows:6,totalRows:12,truncated:true});
    const full=await exported(data,{format},context(['export-all-pages']));
    expect(full.result.summary).toEqual({exportedRows:12,totalRows:12,truncated:false});
  }
});
it('writes RFC 4180 UTF-8 CSV with ISO dates, exact decimals and hostile text escaped',async()=>{
  const data=await table();
  const attacks=['=1+1','+SUM(A1)','-1+2','@cmd','\t=1','\r=1'];
  data.rows.slice(0,6).forEach((row,i)=>{row.description=attacks[i]!;});
  const {bytes}=await exported(data,{format:'csv'});
  const csv=new TextDecoder().decode(bytes);
  expect(csv.startsWith('Date,Description,Debit,Credit,Balance,Source page,Check\r\n')).toBe(true);
  for(const attack of attacks)expect(csv).toContain(safeCsvText(attack));
  expect(csv).toContain('2026-01-02,');
  expect(csv).not.toContain('undefined');
  expect(csv).toContain((data.rows[0]!.debit!/100).toFixed(2));
  data.rows[0]!.description='Café, "quoted"\nsecond line';
  const quoted=new TextDecoder().decode((await exported(data,{format:'csv'})).bytes);
  expect(quoted).toContain('"Café, ""quoted""\nsecond line"');
});
it('stores actual numeric and date cells, formula-like text as strings, and highlights mismatches',async()=>{
  const data=await table();
  const attacks=['=SUM(A1:A2)','+1+1','-1+1','@SUM(A1)','\t=cmd','\r=cmd'];
  data.rows.forEach((row,i)=>{row.description=attacks[i%attacks.length]!;});
  data.rows[0]!.debit!++;
  const {bytes}=await exported(data,{format:'xlsx'});
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes) as never);
  const sheet=workbook.worksheets[0]!;
  expect(sheet.rowCount).toBe(7);expect(sheet.getCell('A2').value).toEqual(new Date('2026-01-02T00:00:00Z'));
  expect(sheet.getCell('C2').type).toBe(ExcelJS.ValueType.Number);expect(sheet.getCell('C2').value).toBe(data.rows[0]!.debit!/100);
  attacks.forEach((value,i)=>{const cell=sheet.getCell(i+2,2);expect(cell.type).toBe(ExcelJS.ValueType.String);expect(cell.value).toBe(value.replace(/\r/g,'\n'));expect(cell.formula).toBeUndefined();});
  expect(sheet.getCell('B2').numFmt).toBe('@');expect(sheet.getCell('B2').fill).toMatchObject({type:'pattern',fgColor:{argb:'FFFFD6D6'}});
  expect(sheet.getColumn(2).width).toBeGreaterThan(40);
});
it('gates redaction and masks only the specified classes, preserving last four digits',async()=>{
  const text='Avery Fiction card 4111 2222 3333 4444 account 123456789012 IBAN GB82 WEST 1234 5698 7654 32 email fictional@example.test phone +1 (555) 123-4567';
  const masked=redactDescription(text);
  expect(masked).toContain('Avery Fiction');expect(masked).not.toContain('4111');expect(masked).toContain('**** **** **** 4444');
  expect(masked).toContain('********9012');expect(masked).not.toContain('WEST');expect(masked).toContain('5432');
  expect(masked).toContain('***@***');expect(masked).toContain('***-4567');
  const data=await table();data.rows[0]!.description=text;
  await expect(exported(data,{format:'csv',redact:true})).rejects.toEqual({code:'feature-required',detail:{feature:'redact'}});
  for(const format of ['csv','xlsx']) {
    const {bytes}=await exported(data,{format,redact:true},context(['redact']));
    if(format==='csv')expect(new TextDecoder().decode(bytes)).toContain(masked);
    else {const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(bytes) as never);expect(wb.worksheets[0]!.getCell('B2').value).toBe(masked);}
  }
});
it('rejects malformed tables, formats and cancelled exports and performs no fetch',async()=>{
  const data=await table();
  vi.stubGlobal('fetch',vi.fn(()=>{throw Error('network forbidden');}));
  await exported(data,{format:'xlsx'});await exported(data,{format:'csv'});
  expect(fetch).not.toHaveBeenCalled();
  await expect(exported({...data,rows:[{...data.rows[0]!,debit:1.5}]},{format:'csv'})).rejects.toEqual({code:'invalid-table'});
  await expect(exported(data,{format:'other'})).rejects.toEqual({code:'invalid-format'});
  const ctx=context();ctx.signal={aborted:true};await expect(exported(data,{format:'csv'},ctx)).rejects.toEqual({code:'cancelled'});
});
it('exports secondary dates and reference numbers as optional typed columns with exact reference digits',async()=>{
  const data=await parseBytes(new Uint8Array(await readFile(new URL('../fixtures/reviewer/E-card-sections.pdf',import.meta.url))));
  const csv=new TextDecoder().decode((await exported(data,{format:'csv'})).bytes);
  expect(csv.split('\r\n')[0]).toBe('Date,Posting / value date,Reference,Description,Debit,Credit,Balance,Source page,Check');
  expect(csv).toContain('2025-12-28,2025-12-29,74400215362000111,PAYMENT - THANK YOU,,250.00');
  const {bytes}=await exported(data,{format:'xlsx'});
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes) as never);
  const sheet=workbook.worksheets[0]!;
  expect(sheet.getCell('B2').value).toEqual(new Date('2025-12-29T00:00:00Z'));
  expect(sheet.getCell('C2').type).toBe(ExcelJS.ValueType.String);expect(sheet.getCell('C2').value).toBe('74400215362000111');expect(sheet.getCell('C2').numFmt).toBe('@');
  expect(sheet.getCell('F2').value).toBe(250);expect(sheet.autoFilter).toBe('A1:I1');
});

it('exports printed account headings for both accounts in CSV and typed Excel cells',async()=>{
  const data=await parseBytes(new Uint8Array(await readFile(new URL('../fixtures/layouts/two-accounts/statement.pdf',import.meta.url))));
  const titles=['USD Checking Account 004271','EUR Savings Account 009183'];
  expect(data.sections?.map(section=>section.title)).toEqual(titles);
  const csv=new TextDecoder().decode((await exported(data,{format:'csv',redact:true},context(['redact']))).bytes);
  expect(csv.split('\r\n')[0]).toBe('Account,Date,Description,Debit,Credit,Balance,Source page,Check');
  expect(csv).toContain(titles[0]+',2025-01-02,Cedar market,12.00,');
  expect(csv).toContain(titles[1]+',2025-01-04,Interest,,2.00,');
  const {bytes}=await exported(data,{format:'xlsx'});
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes) as never);
  const sheet=workbook.worksheets[0]!;
  expect(sheet.getCell('A1').value).toBe('Account');
  expect([2,3,4,5].map(row=>sheet.getCell(row,1).value)).toEqual([titles[0],titles[0],titles[1],titles[1]]);
  expect(sheet.getCell('A2').type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell('A2').numFmt).toBe('@');
  expect(sheet.getCell('B2').value).toEqual(new Date('2025-01-02T00:00:00Z'));
  expect(sheet.getCell('D2').value).toBe(12);
  for(const sections of [data.sections!.map(section=>({...section,title:''})),[data.sections![0]!]]) {
    expect(new TextDecoder().decode((await exported({...data,sections},{format:'csv'})).bytes).startsWith('Date,')).toBe(true);
  }
  data.sections![0]!.title='=Private account 004271';
  expect(new TextDecoder().decode((await exported(data,{format:'csv'})).bytes)).toContain("'=Private account 004271");
});
