import { describe, expect, it } from 'vitest';
import { readFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { evaluationFixtures } from '../scripts/fixtures.js';
import { parseBytes } from '../scripts/support.js';
import { detectDateOrder, detectPeriod, isDate, resolveDates } from '../src/engine/statement/dates.js';
import { balanceKind, boundaryBalance, sectionSign, sectionTotal } from '../src/engine/statement/labels.js';
import { groupLines } from '../src/engine/statement/lines.js';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { recompute } from '../src/engine/statement/check.js';
import type { TextItem, TextPage } from '../src/engine/statement/types.js';
const item=(str:string,x:number,y:number,w=str.length*4,h=9):TextItem=>({str,x,y,w,h});
const line=(y:number,...cells:[string,number][])=>cells.map(([str,x])=>item(str,x,y));
const header=(y=680)=>line(y,['Date',40],['Description',150],['Amount',460],['Balance',550]);
const page=(items:TextItem[]):TextPage=>({width:612,height:792,items});
const run=promisify(execFile);
const packageRoot=fileURLToPath(new URL('../',import.meta.url));

it('regenerates truth from source data while preserving the independent PDFs byte for byte',async()=>{
  const hashes={'A-us-signed':'0dd0cd216c29b6fea5cd08e220e0b69392ed4f1331b6bceb1edd6230e6698acf','B-sections':'501ae494f38e1d0ee3bea72b63c12265386d64d4305528ee51a1678e3e25821c','C-uk-typed':'449c9efa2aea8e5ff9f8562d237920e1e313408994dad896d3b9cdfdc7e54390'};
  const out=await mkdtemp(join(tmpdir(),'bank-truth-'));
  try {
    await run(process.execPath,['fixtures/reviewer/gen-reviewer.mjs',fileURLToPath(new URL('../../../../',import.meta.url)),out,'--truth-only'],{cwd:packageRoot});
    expect((await readdir(out)).filter(name=>name.endsWith('.pdf'))).toEqual([]);
    for(const [id,hash] of Object.entries(hashes)) {
      expect(createHash('sha256').update(await readFile(new URL(`../fixtures/reviewer/${id}.pdf`,import.meta.url))).digest('hex')).toBe(hash);
      expect(await readFile(join(out,`${id}.json`),'utf8')).toBe(await readFile(new URL(`../fixtures/reviewer/${id}.json`,import.meta.url),'utf8'));
    }
  } finally {await rm(out,{recursive:true,force:true});}
});

it('CLI --debug prints diagnostic detail on successful and unsuccessful detection',async()=>{
  const args=['--import','tsx','scripts/parse.ts'];
  const success=await run(process.execPath,[...args,'fixtures/reviewer/C-uk-typed.pdf','--debug'],{cwd:packageRoot});
  for(const event of ['line','header-candidate','columns','line-skipped','entry-shape'])expect(success.stdout).toContain(`"event":"${event}"`);
  try {
    await run(process.execPath,[...args,'fixtures/generated/no-table.pdf','--debug'],{cwd:packageRoot});
    expect.fail('no-table CLI should fail');
  } catch(error) {
    const result=error as {stdout:string;stderr:string;code:number};
    expect(result.code).toBe(1);expect(result.stderr).toContain('no-table-found');
    expect(result.stdout).toContain('"event":"line"');expect(result.stdout).toContain('"event":"columns"');
  }
});

for(const {id,pdf,expected} of (await evaluationFixtures()).filter(f=>/^[A-L]-/.test(f.id)))it(`independent reviewer truth: ${id}`,async()=>{
  const table=await parseBytes(new Uint8Array(await readFile(pdf)));
  const fields=['page','date','dateRaw','secondaryDate','secondaryDateRaw','reference','description','debit','credit','balance','check'] as const;
  expect(table.rows.map(row=>Object.fromEntries(fields.map(key=>[key,row[key]])))).toEqual(expected.rows.map(row=>Object.fromEntries(fields.map(key=>[key,row[key]]))));
  expect(table).toMatchObject({openingBalance:expected.openingBalance,closingBalance:expected.closingBalance,rowOrder:expected.rowOrder,decimalConvention:expected.decimalConvention});
  if(expected.accountKind)expect(table.accountKind).toBe(expected.accountKind);
  expect(table.checkSummary.status).toBe(expected.checkStatus);
  expect(recompute(table)).toEqual(table);
});

describe('calendar formats outside the reviewer data',()=>{
  it.each([
    ['1/9/26','mdy','2026-01-09'],['9/1/26','dmy','2026-01-09'],['09/01/00','dmy','2000-01-09'],['12/31/99','mdy','2099-12-31'],
    ['7 Sep 28','dmy','2028-09-07'],['07 September 2028','mdy','2028-09-07'],['7 Sept 28','mdy','2028-09-07'],
    ['Sep 7','mdy','2028-09-07'],['September 7, 2028','mdy','2028-09-07'],['Sep 07 28','mdy','2028-09-07'],
    ['29 Feb 00','mdy','2000-02-29'],['2028-09-07','ymd','2028-09-07'],
  ] as const)('%s resolves as %s',(raw,order,expected)=>{
    expect(isDate(raw)).toBe(true);
    expect(resolveDates([raw],'September 1, 2028 to September 30, 2028',order)).toEqual([expected]);
  });
  it.each(['31 Apr 26','February 29, 2027','0/12/26','14/14/26','7 Janitor 2026','Ref 7 May','1/2/1','2026-02-30'])('rejects %s',raw=>expect(isDate(raw)).toBe(false));
  it.each([
    ['January 01, 2026 through January 30, 2026','1/9','mdy','2026-01-09'],
    ['for February 1, 2026 to February 28, 2026','Feb 9','mdy','2026-02-09'],
    ['3 March to 31 March 2026','9 Mar','dmy','2026-03-09'],
    ['Statement period 01/01/2026 - 01/31/2026','1/9','mdy','2026-01-09'],
    ['From 2026-01-01 To 2026-01-31','1/9','mdy','2026-01-09'],
    ['Activity: 9 April to 6 May 2028','May 1','mdy','2028-05-01'],
    ['For 24/12/28 – 07/01/29','3/1','dmy','2029-01-03'],
    ['December 22 through January 19, 2029','Dec 31','mdy','2028-12-31'],
    ['22 December 2028 until 19 January','Jan 2','mdy','2029-01-02'],
  ] as const)('period: %s',(period,raw,order,expected)=>{
    expect(detectPeriod(period,order)).not.toBeNull();
    expect(resolveDates([raw],period,order)).toEqual([expected]);
  });
  it('uses period evidence for ambiguous numeric dates, never unrelated years or out-of-period dates',()=>{
    expect(detectDateOrder(['1/2/28'],'auto','Period 01/02/28 to 28/02/28')).toBe('dmy');
    expect(resolveDates(['2 Jan','31 Dec'],'December 20 to January 10, 2029','mdy')).toEqual(['2029-01-02','2028-12-31']);
    expect(resolveDates(['1 Feb'],'December 20 to January 10, 2029','mdy')).toEqual([null]);
    expect(resolveDates(['9 May'],'Copyright 2028','mdy')).toEqual([null]);
    expect(resolveDates(['9 May'],'From 2027-01-01 To 2029-12-31','mdy')).toEqual([null]);
  });
});

describe('balance metadata',()=>{
  const openings=['Beginning balance','OPENING BALANCE','Previous Balance','BALANCE BROUGHT FORWARD','brought forward'];
  const closings=['Ending balance','CLOSING BALANCE','New Balance','BALANCE CARRIED FORWARD','carried forward'];
  for(const [kind,labels] of [['opening',openings],['closing',closings]] as const)for(const label of labels) {
    it(`${label} with separate or inline money and optional date`,()=>{
      expect(balanceKind(label)).toBe(kind);
      expect(balanceKind(label+' on 8 August 2028:')).toBe(kind);
      for(const cells of [line(650,[label,150],['£1,234.56',550]),line(650,['8 Aug 28',40],[label,150],['1,234.56',550]),line(650,[label+' on 8 August 2028 £1,234.56',150])]) {
        expect(boundaryBalance(groupLines(cells)[0]!,'dot')).toEqual({kind,value:123456});
      }
    });
  }
  it('does not turn a transaction description into balance metadata',()=>{
    for(const label of ['Opening balance fee','Previous balance adjustment','New balance transfer','Carried forward payment'])expect(balanceKind(label)).toBeNull();
  });
  it('extracts dated boundary rows as metadata and checks both ends',()=>{
    const table=parseStatement([page([...header(),...line(660,['1 Aug 28',40],['Previous Balance',150],['100.00',550]),...line(640,['2 Aug 28',40],['Opening balance fee',150],['-5.00',460],['95.00',550]),...line(620,['New Balance',150],['95.00',550])])]);
    expect(table.rows).toHaveLength(1);expect(table.rows[0]!.description).toBe('Opening balance fee');
    expect(table).toMatchObject({openingBalance:10000,closingBalance:9500});expect(table.checkSummary.status).toBe('passed');
    expect(recompute({...table,closingBalance:9600}).checkSummary).toMatchObject({status:'failed',closingBalanceMatches:false});
  });
});

describe('sections and aggregate arithmetic',()=>{
  it('reads totals rendered as a single text run with or without currency',()=>{
    for(const raw of ['Total purchases 25.00','TOTAL PURCHASES $25.00','Total purchases -$25.00'])expect(sectionTotal(groupLines(line(500,[raw,40]))[0]!,'dot','debit')).toBe(-2500);
    expect(sectionTotal(groupLines(line(500,['Total credits 25.00 CR',40]))[0]!,'dot',null)).toBe(2500);
  });
  it.each(['Deposits','Other additions','CREDITS','Payments received','Credit transactions'])('%s means credit',title=>expect(sectionSign(title)).toBe('credit'));
  it.each(['Withdrawals','Other subtractions','DEBITS','Checks paid','Cheques','Service fees','Card purchases','Credit card purchases'])('%s means debit',title=>expect(sectionSign(title)).toBe('debit'));
  it.each(['Account activity','Deposits and withdrawals','Payment types','Credits and debits'])('%s has no unambiguous sign',title=>expect(sectionSign(title)).toBeNull());
  function sectioned(negative=false) {
    return parseStatement([page([
      ...line(740,['Period 2028-08-01 to 2028-08-31',40]),...line(720,['Opening balance',40],['100.00',550]),
      ...line(700,['Payments received',40]),...line(680,['Date',40],['Details',150],['Amount',550]),
      ...line(660,['8/2/28',40],['Refund',150],['25.00',550]),...line(640,['Total payments received',40],['25.00',550]),
      ...line(610,['Card purchases',40]),...line(590,['Date',40],['Reference',110],['Description',230],['Amount',470]),
      ...line(570,['8/3/28',40],['A19',110],['Stationery',230],[negative ? '-10.00' : '10.00',470]),...line(550,['Total purchases',40],['10.00',470]),
      ...line(520,['Closing balance',40],['115.00',550]),
    ])]);
  }
  it.each([false,true])('handles changing columns and %s signed debit amounts',negative=>{
    const table=sectioned(negative);
    expect(table.rows.map(r=>[r.description,r.debit,r.credit,r.check])).toEqual([['Refund',null,2500,'unchecked'],['Stationery',1000,null,'unchecked']]);
    expect(table.checkSummary).toMatchObject({status:'totals-verified',groupsChecked:0,unchecked:2,closingBalanceMatches:true});
    expect(table.checkSummary.aggregateChecks).toHaveLength(3);expect(recompute(table)).toEqual(table);
    const edited=structuredClone(table);edited.rows[1]!.debit=999;
    expect(recompute(edited).checkSummary).toMatchObject({status:'failed',unchecked:2});
    expect(recompute(edited).checkSummary.aggregateChecks?.filter(c=>c.matches===false)).toHaveLength(2);
    expect(table.rows[1]!.debit).toBe(1000);
  });
  it('reports verified aggregates even with unchecked coverage and never counts missing amounts as zero',()=>{
    const table=sectioned();
    const partial={...table,closingBalance:null,sections:table.sections!.map((s,i)=>({...s,total:i ? null : s.total}))};
    expect(recompute(partial).checkSummary.status).toBe('totals-verified');
    const missing=structuredClone(table);missing.rows[0]!.credit=null;
    expect(recompute(missing).checkSummary.status).toBe('totals-verified');
    expect(recompute(missing).checkSummary.aggregateChecks?.[0]?.matches).toBeNull();
  });
  it('retains an explicitly opposite sign and exposes it through the total check',()=>{
    const table=sectioned();table.rows[0]!.debit=2500;table.rows[0]!.credit=null;
    expect(recompute(table).checkSummary.status).toBe('failed');
  });
  it('verifies opening + credits - debits without any balance column or section total',()=>{
    const table=sectioned();table.sections!.forEach(s=>s.total=null);
    expect(recompute(table).checkSummary).toMatchObject({status:'totals-verified',ok:0,unchecked:2,closingBalanceMatches:true});
    expect(recompute({...table,openingBalance:null}).checkSummary.status).toBe('unavailable');
  });
  it('combines a section continued on a new page before verifying its total',()=>{
    const first=page([...line(710,['Deposits',40]),...line(680,['Date',40],['Description',150],['Amount',550]),...line(660,['8/2/28',40],['One',150],['1.00',550])]);
    const second=page([...line(710,['Deposits',40]),...line(680,['Date',40],['Description',150],['Amount',550]),...line(660,['8/3/28',40],['Two',150],['2.00',550]),...line(640,['Total deposits',40],['3.00',550])]);
    const table=parseStatement([first,second]);expect(table.sections).toHaveLength(1);expect(table.checkSummary.status).toBe('totals-verified');
  });
});

describe('entry geometry and diagnostics',()=>{
  it('keeps unknown type in descriptions and recognises reference and value-date columns',()=>{
    const table=parseStatement([page([
      ...line(680,['Date',40],['Type',110],['Value date',160],['Reference',230],['Details',300],['Paid out',440],['Balance',550]),
      ...line(660,['Opening Balance',300],['100.00',550]),
      ...line(640,['8 Aug 28',40],['POS',110],['9 Aug 28',160],['77182',230],['Bakery',300],['1.00',440],['99.00',550]),
    ])]);
    expect(table.rows[0]).toMatchObject({date:'2028-08-08',secondaryDate:'2028-08-09',secondaryDateRaw:'9 Aug 28',reference:'77182',description:'POS Bakery',debit:100,check:'ok'});
  });
  it('uses spacing and later entries when the first entry is a single line',()=>{
    const table=parseStatement([page([
      ...header(),...line(660,['Previous balance',150],['100.00',550]),
      ...line(640,['Aug 8, 2028',40],['One',150],['-1.00',460],['99.00',550]),
      ...line(626,['Two',150]),...line(615,['More details',150],['-2.00',460],['97.00',550]),
      ...line(601,['Three',150]),...line(590,['Last details',150],['-3.00',460],['94.00',550]),
    ])]);
    expect(table.rows.map(r=>r.description)).toEqual(['One','Two\nMore details','Three\nLast details']);
    expect(table.rows.map(r=>r.date)).toEqual(Array(3).fill('2028-08-08'));expect(table.checkSummary.status).toBe('passed');
  });
  it('keeps first-line amounts with tight wrapped descriptions and wider entry gaps',()=>{
    const table=parseStatement([page([
      ...header(),...line(660,['Previous balance',150],['100.00',550]),
      ...line(640,['Aug 8, 2028',40],['One',150],['-1.00',460],['99.00',550]),...line(629,['Continuation',150]),
      ...line(615,['Two',150],['-2.00',460],['97.00',550]),...line(604,['Other continuation',150]),
      ...line(590,['Three',150],['-3.00',460],['94.00',550]),
    ])]);
    expect(table.rows.map(r=>r.description)).toEqual(['One\nContinuation','Two\nOther continuation','Three']);
  });
  it('lets wrapped entries determine document shape across otherwise uninformative pages',()=>{
    const single=(raw:string)=>page([...header(),...line(640,[raw,40],['One line',150],['-1.00',460])]);
    const wrapped=page([
      ...header(),...line(640,['Aug 10, 2028',40],['Single',150],['-1.00',460]),
      ...line(626,['Wrapped',150]),...line(615,['Middle',150]),...line(604,['Last',150],['-2.00',460]),
      ...line(590,['Another',150]),...line(579,['Middle',150]),...line(568,['End',150],['-3.00',460]),
    ]);
    const table=parseStatement([single('Aug 8, 2028'),single('Aug 9, 2028'),wrapped]);
    expect(table.rows.map(r=>r.description)).toEqual(['One line','One line','Single','Wrapped\nMiddle\nLast','Another\nMiddle\nEnd']);
  });
  it('reports lines, rejected header candidates, columns, shape and skip reasons',()=>{
    const diagnostics:Record<string,unknown>[]=[];
    const table=parseStatement([page([
      ...line(740,['Summary',40],['Amount',350]),...line(720,['Deposits',40],['900.00',350]),
      ...header(),...line(660,['Opening balance',150],['100.00',550]),...line(640,['8/8/28',40],['One',150],['-1.00',460],['99.00',550]),
      ...line(620,['Closing balance',150],['99.00',550]),...line(30,['Page 1 of 1',40]),
    ])],'auto',event=>diagnostics.push(event));
    expect(table.rows).toHaveLength(1);
    for(const event of ['line','header-candidate','columns','entry-shape','entry','line-skipped'])expect(diagnostics.some(d=>d.event===event)).toBe(true);
    expect(diagnostics.some(d=>d.event==='header-candidate' && d.accepted===false)).toBe(true);
    expect(diagnostics.some(d=>d.reason==='opening balance')).toBe(true);
    const failed:Record<string,unknown>[]=[];
    expect(()=>parseStatement([page(line(700,['Amount',300],['10.00',550]))],'auto',event=>failed.push(event))).toThrow();
    expect(failed.some(d=>d.event==='line')).toBe(true);
  });
});
