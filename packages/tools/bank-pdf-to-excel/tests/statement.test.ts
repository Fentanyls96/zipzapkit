import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { fixtureSpecs, createFixture, type ExpectedFixture } from '../fixtures/generate.mjs';
import { parseBytes } from '../scripts/support.js';
import { groupLines } from '../src/engine/statement/lines.js';
import { detectDecimal, parseMoney, decimalString } from '../src/engine/statement/amounts.js';
import { detectDateOrder, resolveDates, isDate } from '../src/engine/statement/dates.js';
import { columnFor, detectColumns, headerRoles, rightEdgeClusters } from '../src/engine/statement/columns.js';
import { extractRows } from '../src/engine/statement/rows.js';
import { recompute, detectRowOrder } from '../src/engine/statement/check.js';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import type { TextItem, StatementTable } from '../src/engine/statement/types.js';
const item=(str:string,x:number,y=500,w=str.length*5,h=10):TextItem=>({str,x,y,w,h});
afterEach(()=>vi.unstubAllGlobals());
async function fixture(id:string) {return JSON.parse(await readFile(new URL(`../fixtures/generated/${id}.json`,import.meta.url),'utf8')) as ExpectedFixture;}
async function parsed(id='separate') {return parseBytes(new Uint8Array(await readFile(new URL(`../fixtures/generated/${id}.pdf`,import.meta.url))));}
describe('generator truth (never derived from parser output)',()=>{
  it('produces identical bytes and truth from the same seed',async()=>{
    const spec=fixtureSpecs.find(spec=>spec.id==='split-jitter')!;
    const first=await createFixture(spec),second=await createFixture(spec);
    expect(first.bytes).toEqual(second.bytes);expect(first.expected).toEqual(second.expected);
  });
  for(const spec of fixtureSpecs) it(spec.id,async()=>{
    const expected=await fixture(spec.id);
    if(expected.error) {await expect(parsed(spec.id)).rejects.toEqual({code:expected.error});return;}
    const table=await parsed(spec.id);
    expect(table.rows).toHaveLength(expected.rows.length);
    const fields=['page','date','dateRaw','description','debit','credit','balance','check'] as const;
    expect(table.rows.map(row=>Object.fromEntries(fields.map(key=>[key,row[key]])))).toEqual(expected.rows.map(row=>Object.fromEntries(fields.map(key=>[key,row[key]]))));
    expect(table).toMatchObject({openingBalance:expected.openingBalance,closingBalance:expected.closingBalance,rowOrder:expected.rowOrder,decimalConvention:expected.decimalConvention,minorUnitDigits:2});
    expect(table.checkSummary.status).toBe(expected.checkStatus);
    expect(new Set(table.rows.map(row=>row.id)).size).toBe(table.rows.length);
    expect(recompute(table)).toEqual(table);
    for(const page of table.pages) {
      expect(page.columns.length).toBeGreaterThan(0);
      for(const column of page.columns) {expect(column.xMin).toBeLessThan(column.xMax);expect(column.xMax).toBeLessThanOrEqual(page.width);}
    }
  });
  it('stable row ids across fresh parses and a disconnected processing path',async()=>{
    vi.stubGlobal('fetch',vi.fn(()=>{throw Error('network forbidden');}));
    const a=await parsed('split-jitter'),b=await parsed('split-jitter');
    expect(a.rows.map(row=>row.id)).toEqual(b.rows.map(row=>row.id));
    expect(fetch).not.toHaveBeenCalled();
  });
});
describe('pure line and column functions',()=>{
  it('merges split cells with baseline jitter, keeps a large column gap',()=>{
    const lines=groupLines([item('34.56',314,500.6,25),item('12',300,499.8,10),item('Description',100,500.1,60),item('next',100,478,20)]);
    expect(lines).toHaveLength(2);expect(lines[0]!.cells.map(c=>c.str)).toEqual(['Description','12 34.56']);
  });
  it('clusters by right edge despite varying digit counts and assigns nearest edge',()=>{
    const cells=[item('1.00',380,500,20),item('12,345.67',350,480,50),item('2.00',480,500,20)];
    expect(rightEdgeClusters(cells).map(c=>c.edge)).toEqual([400,500]);
    const lines=groupLines([item('01/02',40,500),item('Shop',130,500),...cells,item('01/03',40,480),item('Refund',130,480),item('12,347.67',450,480,50)]);
    const {columns,headerIndex}=detectColumns(lines,612);
    expect(headerIndex).toBe(-1);expect(columns.map(c=>c.role)).toEqual(['date','description','amount','balance']);
    expect(columnFor(item('123.00',365,400,35),columns)?.role).toBe('amount');
    expect(columnFor(item('123.00',465,400,35),columns)?.role).toBe('balance');
  });
  it('recognises every required header synonym',()=>{
    for(const debit of ['withdrawals','debits','paid out','money out','payments'])for(const credit of ['deposits','credits','paid in','money in']) {
      const lines=groupLines([item('Date',40),item('Particulars',130),item(debit,320),item(credit,420),item('Balance',530)]);
      expect(headerRoles(lines[0]!).map(c=>c.role)).toEqual(['date','description','debit','credit','balance']);
      expect(detectColumns(lines,612).columns).toEqual([]);
    }
  });
  it('continuation references stay in descriptions, carries dates, skips totals and footer',()=>{
    const lines=groupLines([item('Date',40,700),item('Details',130,700),item('Amount',400,700),item('Balance',530,700),
      item('01/02',40,660),item('Shop',130,660),item('-1.00',400,660),item('99.00',530,660),
      item('12/08/2026 1,234.56',130,646),item('Second',130,628),item('+2.00',400,628),item('101.00',530,628),
      item('Total payments',130,610),item('3.00',400,610),item('Page 1 of 1',40,28)]);
    const {columns,headerIndex}=detectColumns(lines,612);
    const rows=extractRows(lines,columns,1,'dot',headerIndex).rows;
    expect(rows).toHaveLength(2);expect(rows[0]!.description).toBe('Shop\n12/08/2026 1,234.56');expect(rows[1]!.dateRaw).toBe('');
  });
});
describe('money',()=>{
  it.each([
    ['1,234.56','dot',123456],['1.234,56','comma',123456],['1 234,56','comma',123456],
    ['(123.45)','dot',-12345],['-123.45','dot',-12345],['123.45-','dot',-12345],
    ['123.45 CR','dot',12345],['123.45 DR','dot',-12345],['$ 1,234.56','dot',123456],['€ 1.234,56','comma',123456],['0.29','dot',29],['+0.01','dot',1],
  ] as const)('%s', (raw,convention,value)=>expect(parseMoney(raw,convention)?.value).toBe(value));
  it('majority convention, exact decimal strings, rejects overflow and malformed tokens',()=>{
    expect(detectDecimal(['1,234.56','1.234,56','12,35','12,36'])).toBe('comma');
    expect(decimalString(-1,2)).toBe('-0.01');expect(decimalString(null,2)).toBe('');
    for(const raw of ['NaN','123.456','1,23.45','999999999999999999.99','ref 23.00'])expect(parseMoney(raw,'dot')).toBeNull();
  });
});
describe('dates',()=>{
  it('supports all requested date formats and year rollover',()=>{
    const raws=['12/31','01/02','12/30/2026','30/12/2026','30.12.2026','30 Dec','30 Dec 2026','Dec 30','2026-12-30'];
    expect(raws.every(isDate)).toBe(true);
    expect(resolveDates(raws.slice(0,3),'Statement period: 2026-12-01 to 2027-01-31','mdy')).toEqual(['2026-12-31','2027-01-02','2026-12-30']);
    expect(resolveDates(raws.slice(3),'Statement period: December 2026','dmy')).toEqual(Array(6).fill('2026-12-30'));
    expect(resolveDates(['31 Dec','02 Jan'],'Statement period: 26 Dec to 25 Jan 2027','dmy')).toEqual(['2026-12-31','2027-01-02']);
    expect(resolveDates(['31 Dec','02 Jan'],'Statement period: 26 Dec 2026 to 25 Jan','dmy')).toEqual(['2026-12-31','2027-01-02']);
  });
  it('uses values above 12, then monotonic order, then explicit preferences',()=>{
    expect(detectDateOrder(['14/01/2026','15/01/2026'],'auto')).toBe('dmy');
    expect(detectDateOrder(['01/14/2026','01/15/2026'],'auto')).toBe('mdy');
    expect(detectDateOrder(['01/02','02/02','01/03','02/03'],'auto')).toBe('dmy');
    expect(detectDateOrder(['14/01/2026'],'mdy')).toBe('mdy');
    expect(resolveDates(['01/02'],'no period here','mdy')).toEqual([null]);
    expect(resolveDates(['29.02.2026','31/04/2026'],'','dmy')).toEqual([null,null]);
  });
});
describe('balance proof and recomputation after edits',()=>{
  it('marks the whole end-of-day group on mismatch, without mutating the source',async()=>{
    const table=await parsed('uk-grouped');const before=JSON.stringify(table);
    const edited=structuredClone(table);edited.rows[0]!.debit!++;
    const checked=recompute(edited);
    expect(checked.rows.slice(0,3).map(r=>r.check)).toEqual(['mismatch','mismatch','mismatch']);
    expect(checked.checkSummary.status).toBe('failed');expect(JSON.stringify(table)).toBe(before);
  });
  it('keeps inferred provenance after an edit and never promotes it to ok',async()=>{
    const table=await parsed('unsigned');expect(table.rows.every(row=>row.check==='inferred')).toBe(true);
    const edited=structuredClone(table);edited.rows[0]!.debit!++;
    expect(recompute(edited).rows[0]!.check).toBe('mismatch');
  });
  it('does not guess signs for ambiguous groups or prove missing amounts as zero',async()=>{
    const table=await parsed('separate');
    const base:StatementTable={...table,openingBalance:10000,closingBalance:null,rows:table.rows.slice(0,2).map(row=>({...row,amount:100,signSource:'balance' as const,debit:null,credit:null,balance:null}))};
    base.rows[1]!.balance=10000;
    const checked=recompute(base);expect(checked.checkSummary.status).toBe('unavailable');expect(checked.rows.map(r=>r.check)).toEqual(['unchecked','unchecked']);
    const missing=structuredClone(table);missing.rows[0]!.debit=null;missing.rows[0]!.credit=null;
    expect(recompute(missing).rows[0]!.check).toBe('unchecked');
  });
  it('handles an absent opening balance, closing-only groups, reverse order and closing mismatch',async()=>{
    const table=await parsed('separate');
    expect(recompute({...table,openingBalance:null}).rows[0]!.check).toBe('unchecked');
    expect(recompute({...table,closingBalance:table.closingBalance!+1}).checkSummary).toMatchObject({status:'failed',closingBalanceMatches:false});
    const noRowBalances={...table,rows:table.rows.map(row=>({...row,balance:null}))};
    expect(recompute(noRowBalances).checkSummary).toMatchObject({status:'totals-verified',groupsChecked:0,unchecked:table.rows.length});
    expect(detectRowOrder([{date:'2026-01-03'},{date:null},{date:'2026-01-01'}])).toBe('reverse');
    expect((await parsed('reverse')).checkSummary.ok).toBe(12);
    const card=await parsed('card');
    expect(recompute({...card,openingBalance:100,closingBalance:200}).checkSummary.status).toBe('failed');
  });
});
it('parses a generated 60-page statement within a generous Node time bound',async()=>{
  const fixture=await createFixture({id:'large',mode:'separate',count:2400,pages:60,dense:true});
  const start=performance.now();const table=await parseBytes(fixture.bytes);const elapsed=performance.now()-start;
  expect(table.rows).toHaveLength(2400);expect(table.checkSummary.status).toBe('passed');
  expect(elapsed).toBeLessThan(12000);
  console.log(`60 pages / 2400 rows: ${elapsed.toFixed(0)} ms`);
},20000);
it('line grouping stays bounded for a large positioned-text input',()=>{
  const items=Array.from({length:100000},(_,i)=>item(String(i),i%10*50,Math.floor(i/10)*15,20));
  const start=performance.now();expect(groupLines(items)).toHaveLength(10000);expect(performance.now()-start).toBeLessThan(2500);
});

describe('manual columns',()=>{
  it('overrides detected header roles on every page, scaling to page width and respecting ignore',()=>{
    const items=[item('Date',40,700),item('Details',130,700),item('Debit',330,700),item('Credit',430,700),item('Balance',530,700),
      item('2026-01-02',40,660),item('Shop',130,660),item('1.00',330,660),item('9.00',530,660)];
    const page={width:612,height:792,items};
    const detected=parseStatement([page]);expect(detected.rows[0]).toMatchObject({debit:100,credit:null});
    const manual={version:1 as const,width:612,columns:[{role:'date' as const,xMin:0,xMax:100},{role:'description' as const,xMin:100,xMax:300},{role:'credit' as const,xMin:300,xMax:400},{role:'ignore' as const,xMin:400,xMax:500},{role:'balance' as const,xMin:500,xMax:612}]};
    const second={width:1224,height:792,items:items.map(cell=>({...cell,x:cell.x*2,w:cell.w*2}))};
    const parsed=parseStatement([page,second],'auto',undefined,manual);
    expect(parsed.rows).toHaveLength(2);for(const row of parsed.rows)expect(row).toMatchObject({debit:null,credit:100,balance:900});
    expect(parsed.pages[1]!.columns[2]).toMatchObject({role:'credit',xMin:600,xMax:800,source:'manual'});
    const ignored=parseStatement([{...page,items:[...items,item('42.00',430,660)]}],'auto',undefined,manual);
    expect(ignored.rows[0]!.description).toBe('Shop');expect(ignored.rows[0]!.credit).toBe(100);
  });
  it('rejects overlapping or incomplete layouts',()=>{
    expect(()=>parseStatement([{width:612,height:792,items:[item('text',40)]}],'auto',undefined,{version:1,width:612,columns:[{role:'date',xMin:0,xMax:300},{role:'amount',xMin:200,xMax:612}]})).toThrow();
  });
});
