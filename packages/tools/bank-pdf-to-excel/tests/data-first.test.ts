import { beforeAll, describe, expect, it } from 'vitest';
import { readFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluationFixtures } from '../scripts/fixtures.js';
import { context } from '../scripts/support.js';
import { readTextPages } from '../src/engine/index.js';
import { groupLines } from '../src/engine/statement/lines.js';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { resolveDates } from '../src/engine/statement/dates.js';
import type { StatementTable, TextPage } from '../src/engine/statement/types.js';

// Independent locations from the fixture authors' drawing calls, deliberately
// not obtained from the detector under test. Includes every wrapped header line.
const reviewerHeaders:Record<string,number[][]>={
  'A-us-signed':[[524],[704]], 'B-sections':[[634,523]], 'C-uk-typed':[[670]],
  'D-credit-union':[[672]], 'E-card-sections':[[583,574]],
  'F-decimal-comma-lastline':[[735]], 'G-card-no-totals':[[561,552]],
  'H-card-cr-suffix':[[660,650]], 'I-value-date':[[690,680]],
  'J-card-postdate-first':[[700]], 'K-unusual-headers':[[660]], 'L-no-header-reverse':[[]],
};
const fixtures=await evaluationFixtures();
// statement.pdf is the public sample, an exact copy of separate.pdf.
fixtures.push({...fixtures.find(f=>f.id==='separate')!,id:'public-sample',pdf:new URL('../fixtures/statement.pdf',import.meta.url)});
const documents=new Map<string,TextPage[]>();
beforeAll(async()=>{
  for(const f of fixtures)documents.set(f.id,await readTextPages(new Uint8Array(await readFile(f.pdf)),context()));
});
function result(pages:TextPage[]) {
  try {return parseStatement(pages);} catch(error) {return (error as {code:string}).code;}
}
function fields(table:StatementTable,swap=false) {
  return table.rows.map(r=>({page:r.page,date:r.date,dateRaw:r.dateRaw,secondaryDate:r.secondaryDate,secondaryDateRaw:r.secondaryDateRaw,reference:r.reference,description:r.description,
    debit:swap ? r.credit : r.debit,credit:swap ? r.debit : r.credit,balance:r.balance}));
}
function same(actual:StatementTable|string,normal:StatementTable|string,allowSwap=false) {
  if(typeof normal==='string') {expect(actual).toBe(normal);return;}
  expect(typeof actual).toBe('object');
  if(typeof actual==='string')return;
  const unknowable=normal.rows.every(r=>r.balance===null) && normal.columnRoles.includes('debit') && normal.columnRoles.includes('credit') && (normal.openingBalance===null || normal.closingBalance===null);
  if(allowSwap && unknowable && JSON.stringify(fields(actual))!==JSON.stringify(fields(normal))) {
    expect(fields(actual,true)).toEqual(fields(normal));
    expect(actual.directionConfirmed).toBe(false);
  } else expect(fields(actual)).toEqual(fields(normal));
  expect(actual).toMatchObject({openingBalance:normal.openingBalance,closingBalance:normal.closingBalance,rowOrder:normal.rowOrder,decimalConvention:normal.decimalConvention,accountKind:normal.accountKind});
}
for(const mutation of ['remove','replace'] as const)describe(`header ablation: ${mutation}`,()=>{
  it.each(fixtures)('$id',f=>{
    const pages=documents.get(f.id)!;
    const ys=reviewerHeaders[f.id] ?? pages.map(()=>['no-header','no-table','image-only'].includes(f.id) ? [] : [670]);
    const changed=pages.map((p,index)=>({...p,items:groupLines(p.items).flatMap(l=>{
      if(!ys[index]?.some(y=>Math.abs(y-l.y)<1))return l.cells;
      return mutation==='remove' ? [] : l.cells.map(c=>({...c,str:c.str.replace(/[A-Za-z]+/g,'Umbrella')}));
    })}));
    same(result(changed),result(pages),true);
  });
});
describe('summary-block injection',()=>{
  it.each(fixtures)('$id',f=>{
    const pages=documents.get(f.id)!;
    const changed=pages.map((p,index)=>{
      const headerYs=reviewerHeaders[f.id]?.[index] ?? (['no-header','no-table','image-only'].includes(f.id) ? [] : [670]);
      const dates=new Set(f.expected.rows.filter(r=>r.page===index+1).map(r=>r.dateRaw).filter(Boolean));
      const tableTop=Math.max(...headerYs,...p.items.filter(c=>dates.has(c.str)).map(c=>c.y),0) || p.height;
      return {...p,height:p.height+120,items:[...p.items.map(c=>c.y>tableTop+1 ? {...c,y:c.y+120} : c),...Array.from({length:6},(_,i)=>{
        const y=tableTop+100-i*14,str=`${i+10},234.56`,h=9;
        return [{str:`Summary label ${i+1}`,x:40,y,w:100,h},{str,x:300-str.length*4,y,w:str.length*4,h}];
      }).flat()]};
    });
    const normal=result(pages);
    // Injecting selectable text in an image-only PDF preserves the absence of a
    // transaction region, while necessarily changing its no-text-layer error.
    if(normal==='no-text-layer')expect(result(changed)).toBe('no-table-found');
    else same(result(changed),normal);
  });
});
describe('undated label and amount immediately below the table',()=>{
  it.each(fixtures)('$id',f=>{
    const pages=documents.get(f.id)!;
    const changed=pages.map((p,index)=>{
      const rows=f.expected.rows.filter(row=>row.page===index+1);
      const text=new Set(rows.flatMap(row=>[row.dateRaw,row.secondaryDateRaw,row.reference,...row.description.split('\n')]).filter(Boolean));
      const entries=groupLines(p.items).filter(l=>l.cells.some(c=>text.has(c.str)));
      const bottom=Math.min(...entries.map(l=>l.y),700),h=entries.at(-1)?.h ?? 9;
      const str='8,765.43',y=bottom-h*1.5;
      return {...p,items:[...p.items.map(c=>c.y<bottom-h*.5 ? {...c,y:c.y-h*2} : c),
        {str:'Reserve information',x:40,y,w:90,h},{str,x:300-str.length*4,y,w:str.length*4,h}]};
    });
    const normal=result(pages);
    if(normal==='no-text-layer')expect(result(changed)).toBe('no-table-found');
    else same(result(changed),normal);
  });
});
describe('column shift and scale',()=>{
  for(const [offset,scale] of [[83,1],[-23,1],[0,.9],[0,1.1],[47,.9],[47,1.1]] as const) {
    it.each(fixtures)(`$id: x × ${scale} + ${offset}`,f=>{
      const pages=documents.get(f.id)!;
      same(result(pages.map(p=>({...p,width:p.width*scale+offset,items:p.items.map(c=>({...c,x:c.x*scale+offset,w:c.w*scale}))}))),result(pages));
    });
  }
});

it('keeps the G / H / I PDFs immutable and regenerates exact truth from source transactions',async()=>{
  const hashes={
    'G-card-no-totals':'95e59b43d0a64cb50722d7954a2a805ccc631271067180e4b6a99cf3cd22392d',
    'H-card-cr-suffix':'dc0886fde2873e205cf3e6c3112dbd610cf8d67200a8290a665a5e7cc8d73cf7',
    'I-value-date':'80fa3b1eb1cc16ea6e5bb7f343f239699481b3e03b441bc547a5523c4f00037e',
  };
  const out=await mkdtemp(join(tmpdir(),'reviewer-3-truth-'));
  try {
    await promisify(execFile)(process.execPath,['fixtures/reviewer/gen-reviewer-3.mjs',fileURLToPath(new URL('../../../../',import.meta.url)),out,'--truth-only'],{cwd:fileURLToPath(new URL('../',import.meta.url))});
    expect((await readdir(out)).filter(n=>n.endsWith('.pdf'))).toEqual([]);
    for(const [id,hash] of Object.entries(hashes)) {
      expect(createHash('sha256').update(await readFile(new URL(`../fixtures/reviewer/${id}.pdf`,import.meta.url))).digest('hex')).toBe(hash);
      expect(await readFile(join(out,id+'.json'),'utf8')).toBe(await readFile(new URL(`../fixtures/reviewer/${id}.json`,import.meta.url),'utf8'));
    }
  } finally {await rm(out,{recursive:true,force:true});}
});
it('keeps J / K / L byte-identical and generates every expected row from their source data',async()=>{
  const hashes={
    'J-card-postdate-first':'755a3f9ffee4f20a07a80c84c46161a9abc17ac93dae20142c8c3ace04b05569',
    'K-unusual-headers':'42463c006b61dda086317a7ce7abc8204f8e78950c1cc013222b384dfa4e1b07',
    'L-no-header-reverse':'60983caf562f7cfd6d666e8275cfdb942edb261dadf2700551f37549ca59e85a',
  };
  const out=await mkdtemp(join(tmpdir(),'reviewer-4-truth-'));
  try {
    await promisify(execFile)(process.execPath,['fixtures/reviewer/gen-reviewer-4.mjs',fileURLToPath(new URL('../../../../',import.meta.url)),out,'--truth-only'],{cwd:fileURLToPath(new URL('../',import.meta.url))});
    expect((await readdir(out)).filter(n=>n.endsWith('.pdf'))).toEqual([]);
    for(const [id,hash] of Object.entries(hashes)) {
      expect(createHash('sha256').update(await readFile(new URL(`../fixtures/reviewer/${id}.pdf`,import.meta.url))).digest('hex')).toBe(hash);
      expect(await readFile(join(out,id+'.json'),'utf8')).toBe(await readFile(new URL(`../fixtures/reviewer/${id}.json`,import.meta.url),'utf8'));
    }
  } finally {await rm(out,{recursive:true,force:true});}
});
it('resolves Opening/Closing periods and a statement date across a year boundary',()=>{
  expect(resolveDates(['01/21','02/04'],'Opening/Closing Date 01/08/26 - 02/07/26','mdy')).toEqual(['2026-01-21','2026-02-04']);
  expect(resolveDates(['20 Dec','04 Feb','02 Mar'],'Statement date 3 March 2026','dmy')).toEqual(['2025-12-20','2026-02-04','2026-03-02']);
});

const line=(y:number,...cells:[string,number][])=>cells.map(([str,x])=>({str,x,y,w:str.length*4,h:9}));
const page=(items:TextPage['items']):TextPage=>({width:650,height:800,items});
describe('data evidence outside the fixture vocabulary',()=>{
  it('continues past subtotals and unfamiliar section titles without a header',()=>{
    const table=parseStatement([page([
      ...line(700,['2026-03-01',40],['First',160],['-5.00',550]),
      ...line(680,['Total',160],['-5.00',550]),...line(660,['Obsidian',40]),
      ...line(640,['2026-03-02',40],['Second',160],['-3.00',550]),
      ...line(620,['Total',160],['-3.00',550]),
    ])]);
    expect(table.rows.map(r=>[r.description,r.debit])).toEqual([['First',500],['Second',300]]);
    expect(table.sections).toHaveLength(2);
    expect(table.checkSummary.status).toBe('totals-verified');
  });
  it('reads decimal punctuation from the transaction rather than a larger summary',()=>{
    const data=line(650,['2026-03-01',40],['One movement',160],['1.234,56-',550]);
    const summary=Array.from({length:6},(_,i)=>line(770-i*14,[`Label ${i}`,40],['9,876.54',280])).flat();
    const normal=parseStatement([page(data)]),injected=parseStatement([page([...summary,...data])]);
    expect(injected.decimalConvention).toBe('comma');
    expect(injected.rows[0]!.debit).toBe(123456);
    expect(fields(injected)).toEqual(fields(normal));
  });
  it('retains two exclusive lanes without claiming to know their direction',()=>{
    const header=line(700,['Date of Transaction',40],['Unfamiliar narrative',160],['Money in',430],['Money out',540]);
    const data=[...line(680,['2026-03-01',40],['First',160],['5.00',440]),...line(660,['2026-03-02',40],['Second',160],['3.00',550]),...line(640,['2026-03-03',40],['Third',160],['2.00',440])];
    const normal=parseStatement([page([...header,...data])]);
    expect(normal.directionConfirmed).toBe(true);
    expect(normal.rows.map(r=>[r.debit,r.credit])).toEqual([[null,500],[300,null],[null,200]]);
    const oneNamed=header.map(c=>c.str==='Money in' ? {...c,str:'Umbrella'} : c);
    expect(fields(parseStatement([page([...oneNamed,...data])]))).toEqual(fields(normal));
    for(const h of [[],header.map(c=>({...c,str:'Umbrella'}))]) {
      const ablated=parseStatement([page([...h,...data])]);
      expect(ablated.directionConfirmed).toBe(false);
      expect(fields(ablated,true)).toEqual(fields(normal));
      expect(ablated.checkSummary.status).toBe('unavailable');
    }
  });
  it('uses running arithmetic to orient exclusive lanes when credit is on the left',()=>{
    const table=parseStatement([page([
      ...line(720,['Opening balance',160],['100.00',600]),
      ...line(680,['2026-03-01',40],['First',160],['5.00',440],['105.00',600]),
      ...line(660,['2026-03-02',40],['Second',160],['3.00',520],['102.00',600]),
      ...line(640,['2026-03-03',40],['Third',160],['2.00',440],['104.00',600]),
    ])]);
    expect(table.rows.map(r=>[r.debit,r.credit])).toEqual([[null,500],[300,null],[null,200]]);
    expect(table.directionConfirmed).toBe(true);expect(table.checkSummary.status).toBe('passed');
  });
  it('keeps a date-only first line and money on the final continuation',()=>{
    const table=parseStatement([page([
      ...line(700,['2026-03-01',40]),...line(689,['An unfamiliar entry',160]),...line(678,['More text',160],['-5.00',550]),
      ...line(660,['2026-03-02',40]),...line(649,['Another entry',160]),...line(638,['Last text',160],['-3.00',550]),
    ])]);
    expect(table.rows.map(r=>[r.date,r.description,r.debit])).toEqual([['2026-03-01','An unfamiliar entry\nMore text',500],['2026-03-02','Another entry\nLast text',300]]);
  });
  it('keeps arbitrary three-line headers as text refinements, including parenthetical currency',()=>{
    const data=[...line(650,['2026-03-01',40],['2026-03-02',120],['0001234567890',200],['Something',300],['3.00',550])];
    const headers=[...line(700,['Date of',40],['Process',120],['Reference',200],['Merchant name',300],['$ Amount',550]),...line(690,['Transaction',40],['Date',120],['Number',200],['or unusual narrative',300]),...line(680,['(EUR)',550])];
    const a=parseStatement([page([...headers,...data])]),b=parseStatement([page(data)]);
    expect(fields(a)).toEqual(fields(b));
    expect(a.rows[0]).toMatchObject({secondaryDate:'2026-03-02',reference:'0001234567890',description:'Something',debit:300});
  });
});
