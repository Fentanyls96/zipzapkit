import { describe, expect, it } from 'vitest';
import { readFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { swapDebitCredit, type TextItem, type TextPage } from '../src/engine/statement/public.js';
const line=(y:number,...cells:[string,number][]):TextItem[]=>cells.map(([str,x])=>({str,x,y,w:str.length*4,h:8}));
const page=(items:TextItem[]):TextPage=>({width:680,height:820,items});
const simpleHeader=(y:number)=>line(y,['Transaction date',30],['Description',250],['Amount',590]);
const wrappedHeader=(y:number,three=false)=>[
  ...line(y,['Trans',30],['Process',130],['Reference',240],['Transaction',350],['Signed',590]),
  ...line(y-9,['Date',30],['Date',130],['Number',240],['Description',350],['Amount',590]),
  ...three ? line(y-18,['(USD)',590]) : [],
];
const entry=(y:number,date:string,post:string,ref:string,description:string,amount:string)=>line(y,[date,30],[post,130],[ref,240],[description,350],[amount,590]);

it('preserves D / E / F bytes and independently regenerates exact truth JSON',async()=>{
  const hashes={
    'D-credit-union':'16788d8819156b830d5748a2a4fa4cf7c90f4d863124dd40e43847cfda354bc1',
    'E-card-sections':'347705817e69d93065f809a344348b6609bedb201daa6984237e74d9a8d111e9',
    'F-decimal-comma-lastline':'0a7d3692b20c59479ccb7c340c65abc6b3e590930aed248c5fc3c4fa246ebc28',
  };
  const out=await mkdtemp(join(tmpdir(),'reviewer-2-truth-'));
  try {
    await promisify(execFile)(process.execPath,['fixtures/reviewer/gen-reviewer-2.mjs',fileURLToPath(new URL('../../../../',import.meta.url)),out,'--truth-only'],{cwd:fileURLToPath(new URL('../',import.meta.url))});
    expect((await readdir(out)).filter(name=>name.endsWith('.pdf'))).toEqual([]);
    for(const [id,hash] of Object.entries(hashes)) {
      expect(createHash('sha256').update(await readFile(new URL(`../fixtures/reviewer/${id}.pdf`,import.meta.url))).digest('hex')).toBe(hash);
      expect(await readFile(join(out,id+'.json'),'utf8')).toBe(await readFile(new URL(`../fixtures/reviewer/${id}.json`,import.meta.url),'utf8'));
    }
  } finally {await rm(out,{recursive:true,force:true});}
});

describe('headers and secondary fields in different layouts',()=>{
  it.each([false,true])('combines a %s three-line header by position without mixing dates or reference digits',three=>{
    const table=parseStatement([page([
      ...line(790,['Period 2029-07-01 to 2029-07-31',30]),...wrappedHeader(740,three),
      ...entry(690,'07/14','07/16','0000234567890123456','Museum shop','-16.25'),
    ])]);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toMatchObject({date:'2029-07-14',secondaryDate:'2029-07-16',secondaryDateRaw:'07/16',reference:'0000234567890123456',description:'Museum shop',debit:1625,credit:null});
    expect(table.columnRoles).toEqual(['date','secondaryDate','reference','description','amount']);
  });
  it.each(['Post date','Posting date','Value date','Process date','Processing date'])('recognises %s and still uses the transaction date',label=>{
    const table=parseStatement([page([
      ...line(740,['Date',30],[label,130],['Ref No.',240],['Details',350],['Amount',590]),
      ...entry(710,'2029-07-17','2029-07-18','004218','Rail ticket','-3.00'),
    ])]);
    expect(table.rows[0]).toMatchObject({date:'2029-07-17',secondaryDate:'2029-07-18',reference:'004218',description:'Rail ticket'});
  });
  it('preserves optional secondary fields across a wrapped entry with money on its last line',()=>{
    const table=parseStatement([page([
      ...wrappedHeader(740),...entry(710,'2029-07-17','2029-07-18','000123','First line',''),
      ...line(700,['Second line',350],['4.50',590]),
    ])]);
    expect(table.rows[0]).toMatchObject({date:'2029-07-17',secondaryDate:'2029-07-18',reference:'000123',description:'First line\nSecond line',debit:450});
  });
});

function card(repeat=false) {
  return parseStatement([page([
    ...line(790,['Previous balance',30],['80.00',590]),...line(776,['New balance total',30],['79.50',590]),
    ...line(760,['Minimum payment due',30],['10.00',590]),...simpleHeader(730),
    ...line(710,['Payments',30]),...line(696,['2029-07-03',30],['Online payment',250],['-20.00',590]),...line(682,['Total payments',30],['-20.00',590]),
    ...line(660,['Purchases',30]),...repeat ? simpleHeader(646) : [],
    ...line(630,['2029-07-05',30],['Art supplies',250],['-15.00',590]),...line(616,['Total purchases',30],['15.00',590]),
    ...line(590,['Fees charged',30]),...line(576,['2029-07-06',30],['Annual fee',250],['+3.00',590]),...line(562,['Total fees',30],['3.00',590]),
    ...line(540,['Interest charged',30]),...line(526,['2029-07-08',30],['Interest',250],['-1.50',590]),...line(512,['Total interest',30],['1.50',590]),
  ])]);
}

describe('account evidence and card arithmetic',()=>{
  it.each([false,true])('uses shared or repeated headers (%s), with section direction outranking every printed sign',repeat=>{
    const table=card(repeat);
    expect(table.accountKind).toBe('card');expect(table.accountKindEvidence).toContain('Minimum payment due');
    expect(table.rows.map(r=>[r.description,r.debit,r.credit])).toEqual([['Online payment',null,2000],['Art supplies',1500,null],['Annual fee',300,null],['Interest',150,null]]);
    expect(table.sections?.filter(s=>s.rowIds.length)).toHaveLength(4);
    expect(table.checkSummary).toMatchObject({status:'totals-verified',closingBalanceMatches:true,ok:0,unchecked:4});
    expect(table.checkSummary.aggregateChecks).toHaveLength(5);
    const swapped=swapDebitCredit(table);
    expect(swapped.checkSummary.status).toBe('failed');
    expect(swapDebitCredit(swapped)).toEqual(table);
    expect(table.rows[0]!.credit).toBe(2000);
  });
  it('detects a card from summary evidence without a card brand or minimum-payment label',()=>{
    const table=parseStatement([page([
      ...line(790,['Previous balance',30],['40.00',590]),...line(776,['Payments and credits',30],['-5.00',590]),
      ...line(762,['Purchases and adjustments',30],['9.00',590]),...line(748,['New balance',30],['44.00',590]),
      ...simpleHeader(720),...line(700,['2029-07-03',30],['A refund',250],['-5.00',590]),...line(680,['2029-07-04',30],['A purchase',250],['9.00',590]),
    ])]);
    expect(table.accountKind).toBe('card');expect(table.accountKindEvidence).toHaveLength(4);
    expect(table.rows.map(r=>[r.debit,r.credit])).toEqual([[null,500],[900,null]]);
    expect(table.checkSummary.status).toBe('totals-verified');
  });
  it('detects deposits with previous and new balance labels and merchant card purchases',()=>{
    const table=parseStatement([page([
      ...line(790,['Everyday savings account',30]),...line(776,['Previous balance',30],['40.00',590]),...line(762,['New balance',30],['35.00',590]),
      ...simpleHeader(720),...line(700,['2029-07-03',30],['Credit card purchase',250],['-5.00',590]),
    ])]);
    expect(table.accountKind).toBe('deposit');expect(table.accountKindEvidence).toContain('Everyday savings account');
    expect(table.checkSummary.status).toBe('totals-verified');
  });
  it('keeps insufficient evidence explicit instead of assuming all amount-only tables are cards',()=>{
    const table=parseStatement([page([...simpleHeader(720),...line(700,['2029-07-03',30],['Card services merchant',250],['-5.00',590])])]);
    expect(table.accountKind).toBe('unknown');expect(table.accountKindEvidence).toEqual([]);
  });
  it('swaps every row purely and rechecks deposit balances',()=>{
    const table=parseStatement([page([
      ...line(770,['Opening balance',30],['20.00',640]),...line(740,['Date',30],['Details',250],['Debit',540],['Credit',590],['Balance',640]),
      ...line(720,['2029-07-01',30],['Coffee',250],['2.00',590],['18.00',640]),
    ])]);
    expect(table.checkSummary.status).toBe('failed');
    expect(swapDebitCredit(table).checkSummary.status).toBe('passed');
    expect(table.rows[0]!.debit).toBeNull();
  });
});

it('inherits the shared header across pages, including secondary columns and section continuity',()=>{
  const table=parseStatement([
    page([...line(790,['Credit limit',30],['500.00',590]),...wrappedHeader(740),...line(710,['Payments and credits',30]),...entry(690,'2029-07-02','2029-07-03','000100','Payment','-8.00')]),
    page([...entry(740,'2029-07-04','2029-07-05','000101','Refund','-2.00'),...line(720,['Total payments and credits',30],['-10.00',590]),...line(690,['Purchases',30]),...entry(670,'2029-07-06','2029-07-07','000102','Supplies','5.00'),...line(650,['Total purchases',30],['5.00',590])]),
  ]);
  expect(table.rows.map(r=>[r.page,r.reference,r.description,r.debit,r.credit])).toEqual([[1,'000100','Payment',null,800],[2,'000101','Refund',null,200],[2,'000102','Supplies',500,null]]);
  expect(table.rows[1]!.secondaryDate).toBe('2029-07-05');expect(table.sections).toHaveLength(2);expect(table.checkSummary.status).toBe('totals-verified');
});
it('keeps shared-header sections and secondary fields with authoritative manual columns',()=>{
  const pages=[page([...line(790,['Minimum payment',30],['5.00',590]),...wrappedHeader(740),...line(710,['Payments',30]),...entry(690,'2029-07-02','2029-07-03','000100','Payment','-8.00'),...line(670,['Total payments',30],['8.00',590]),...line(650,['Purchases',30]),...entry(630,'2029-07-04','2029-07-05','000101','Tea','2.00'),...line(610,['Total purchases',30],['2.00',590])])];
  const table=parseStatement(pages,'auto',undefined,{version:1,width:680,columns:[{role:'date',xMin:0,xMax:120},{role:'secondaryDate',xMin:120,xMax:230},{role:'reference',xMin:230,xMax:340},{role:'description',xMin:340,xMax:560},{role:'amount',xMin:560,xMax:680}]});
  expect(table.rows.map(r=>[r.reference,r.description,r.debit,r.credit])).toEqual([['000100','Payment',null,800],['000101','Tea',200,null]]);expect(table.checkSummary.status).toBe('totals-verified');
});
