import { describe, expect, it } from 'vitest';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { balanceKind, boundaryBalances } from '../src/engine/statement/labels.js';
import { headerRoles } from '../src/engine/statement/columns.js';
import { groupLines } from '../src/engine/statement/lines.js';
import { recompute } from '../src/engine/statement/check.js';
import type { TextItem, TextPage } from '../src/engine/statement/types.js';

const line=(y:number,...cells:[string,number][]):TextItem[]=>cells.map(([str,x])=>({str,x,y,w:str.length*4,h:9}));
const page=(items:TextItem[]):TextPage=>({width:680,height:820,items});
const entries=[
  ...line(650,['2032-09-08',40],['Orchard subscription',240],['-3.00',520],['47.00',620]),
  ...line(630,['2032-09-09',40],['Pottery workshop',240],['+7.00',520],['54.00',620]),
];

describe('transaction evidence',()=>{
  it.each([
    {extra:line(615,['246.80',520])},
    {extra:line(615,['Reserve notice',40],['246.80',520])},
    {extra:line(615,['Reserve notice',40],['246.80',190])},
    {extra:line(615,['Reserve notice',240],['246.80',400])},
  ])('never carries a date into a bare amount or an off-lane label and amount',({extra})=>{
    const normal=parseStatement([page(entries)]),changed=parseStatement([page([...entries,...extra])]);
    expect(changed.rows).toEqual(normal.rows);
  });
  it('keeps an undated narrative with aligned money and a dated row with an empty narrative',()=>{
    const table=parseStatement([page([...entries,
      ...line(610,['Garden supplies',240],['-2.00',520],['52.00',620]),
      ...line(590,['2032-09-10',40],['-1.00',520],['51.00',620]),
    ])]);
    expect(table.rows.slice(2).map(r=>[r.dateRaw,r.description,r.debit])).toEqual([['','Garden supplies',200],['2032-09-10','',100]]);
  });
  it('keeps money on a separate final line when a pending entry supplies its date and narrative',()=>{
    const table=parseStatement([page([
      ...line(650,['2032-09-08',40],['Gallery admission',240]),...line(638,['-3.00',520]),
      ...line(610,['2032-09-09',40],['Studio materials',240]),...line(598,['-7.00',520]),
    ])]);
    expect(table.rows.map(r=>[r.description,r.debit])).toEqual([['Gallery admission',300],['Studio materials',700]]);
  });
});

describe('token-based boundary labels',()=>{
  it.each(['start','starting','begin','beginning','opening','previous','prior','brought','last statement'])('recognises opening token %s with intervening words',token=>{
    expect(balanceKind(`Account balance recorded for ${token}`)).toBe('opening');
  });
  it.each(['end','ending','closing','new','carried','current','this statement'])('recognises closing token %s with intervening words',token=>{
    expect(balanceKind(`Account balance recorded for ${token}`)).toBe('closing');
  });
  it.each(['Running total at commencement','Current running total','Starting total','Imbalance at start','Balance forecast'])('rejects a non-boundary: %s',label=>{
    expect(balanceKind(label)).toBeNull();
  });
  it('reads fragmented labels and several independent balances on one summary line',()=>{
    const cells=line(740,['Balance recorded for prior',40],['50.00',200],['Balance recorded for current',280],['54.00',620]);
    expect(boundaryBalances(groupLines(cells)[0]!,'dot')).toEqual([{kind:'opening',value:5000},{kind:'closing',value:5400}]);
    expect(boundaryBalances(groupLines(line(740,['Prior',40],['account balance',120],['50.00',300]))[0]!,'dot')).toEqual([{kind:'opening',value:5000}]);
  });
  it.each([false,true])('selects reconciling candidates anywhere on the page, reverse=%s',reverse=>{
    const data=reverse ? entries.map(c=>({...c,y:c.y===650 ? 630 : 650})) : entries;
    const table=parseStatement([page([
      ...line(790,['Account balance recorded prior',40],['999.00',220]),
      ...line(770,['Account balance recorded current',40],['54.00',220]),
      ...line(720,['Date',40],['Description',240],['Amount',520],['Running total',620]),
      ...data,
      ...line(610,['Account balance recorded prior',240],['50.00',620]),
      ...line(590,['Account balance recorded current',40],['888.00',220]),
    ])]);
    expect(table).toMatchObject({openingBalance:5000,closingBalance:5400});
    expect(table.rows).toHaveLength(2);expect(table.checkSummary).toMatchObject({status:'passed',ok:2});
  });
  it('selects a reconciling pair for a card without running balances',()=>{
    const table=parseStatement([page([
      ...line(790,['Credit card statement',40]),
      ...line(770,['Prior account balance',40],['700.00',220]),
      ...line(750,['Current account balance',40],['54.00',220]),
      ...line(650,['2032-09-08',40],['Orchard subscription',240],['3.00',620]),
      ...line(630,['2032-09-09',40],['Pottery refund',240],['-7.00',620]),
      ...line(610,['Prior account balance',40],['58.00',220]),
      ...line(590,['Current account balance',40],['888.00',220]),
    ])]);
    expect(table).toMatchObject({openingBalance:5800,closingBalance:5400});
    expect(table.checkSummary.status).toBe('totals-verified');
  });
});

describe('row date selection',()=>{
  function dates(headers?:[string,string],raws=[['2032-09-10','2032-09-08'],['2032-09-11','2032-09-09']],kind:'deposit'|'card'='card') {
    return parseStatement([page([
      ...line(780,[kind==='deposit' ? 'Deposit account statement' : 'Credit card statement',40]),
      ...headers ? line(700,[headers[0],40],[headers[1],130],['Description',240],['Amount',620]) : [],
      ...raws.flatMap(([a,b],i)=>line(650-i*20,[a!,40],[b!,130],[`Workshop ${i+1}`,240],['-3.00',620])),
    ])]);
  }
  it.each([
    {kind:'deposit',headed:true}, {kind:'deposit',headed:false},
    {kind:'card',headed:true}, {kind:'card',headed:false},
  ] as const)('$kind account, usable headers=$headed',({kind,headed})=>{
    for(const reverse of [false,true]) {
      const headers:[string,string]=kind==='deposit' ? ['Booking date','Value date'] : ['Posting date','Transaction date'];
      const raws=[['2032-09-10','2032-09-08'],['2032-09-11','2032-09-09']];
      if(reverse) {headers.reverse();raws.forEach(pair=>pair.reverse());}
      // An unlabelled deposit always keeps its first lane, even if it is later.
      const primary=kind==='deposit' ? headed && reverse ? 1 : 0 : reverse ? 0 : 1;
      for(const labels of headed ? [headers] : [undefined,['Umbrella','Parasol'] as [string,string]]) {
        const table=dates(labels,raws,kind);
        expect(table.accountKind).toBe(kind);
        expect(table.rows.map(r=>[r.date,r.dateRaw,r.secondaryDate,r.secondaryDateRaw])).toEqual(raws.map(pair=>[pair[primary],pair[primary],pair[1-primary],pair[1-primary]]));
      }
    }
  });
  it.each(['Post','Posted','Posting','Booking','Book.'])('uses deposit ledger header %s even when another lane says transaction',ledger=>{
    for(const reverse of [false,true]) {
      const headers:[string,string]=[`${ledger} date`,'Transaction date'];
      if(reverse)headers.reverse();
      const table=dates(headers,undefined,'deposit');
      expect(table.rows[0]).toMatchObject(reverse ? {date:'2032-09-08',secondaryDate:'2032-09-10'} : {date:'2032-09-10',secondaryDate:'2032-09-08'});
    }
  });
  it.each(['Tran. Dt.','Trans. date','Transaction date','Purchase date','Txn. dt.','Purch. dt.'])('uses primary header %s even when that lane is later',primary=>{
    const table=dates(['Posted date',primary],[['2032-09-08','2032-09-10'],['2032-09-09','2032-09-11']]);
    expect(table.rows.map(r=>[r.date,r.secondaryDate])).toEqual([['2032-09-10','2032-09-08'],['2032-09-11','2032-09-09']]);
    expect(table.rows.every(r=>r.description.startsWith('Workshop'))).toBe(true);
  });
  it.each(['Post','Posted','Posting','Process','Processed','Value','Booking','Settlement','Proc.','Val.','Book.','Stlmt.'])('uses %s as a secondary header, regardless of column order',secondary=>{
    for(const reverse of [false,true]) {
      const table=dates(reverse ? ['Date',`${secondary} dt.`] : [`${secondary} dt.`,'Date']);
      expect(table.rows[0]).toMatchObject(reverse ? {date:'2032-09-10',secondaryDate:'2032-09-08'} : {date:'2032-09-08',secondaryDate:'2032-09-10'});
    }
  });
  it('preserves semantic date roles in header diagnostics',()=>{
    expect(headerRoles(groupLines(line(700,['Settlement date',40],['Purchase date',130]))[0]!).map(c=>c.role)).toEqual(['secondaryDate','date']);
    expect(headerRoles(groupLines(line(700,['Posting date',40],['Value date',130]))[0]!,'deposit').map(c=>c.role)).toEqual(['date','secondaryDate']);
  });
  it.each([undefined,['Umbrella','Parasol'] as [string,string]])('uses the lane that is never later when headers are unusable: %s',headers=>{
    const table=dates(headers,[['2032-09-10','2032-09-10'],['2032-09-12','2032-09-09']]);
    expect(table.rows.map(r=>r.date)).toEqual(['2032-09-10','2032-09-09']);
  });
  it('requires every row to agree rather than voting by the majority',()=>{
    const table=dates(undefined,[['2032-09-10','2032-09-08'],['2032-09-11','2032-09-09'],['2032-09-12','2032-09-13']]);
    expect(table.rows.map(r=>r.date)).toEqual(['2032-09-10','2032-09-11','2032-09-12']);
  });
  it('compares resolved dates across a year boundary',()=>{
    const table=parseStatement([page([
      ...line(740,['Period 2031-12-01 to 2032-01-31',40]),
      ...line(650,['01/02',40],['12/31',130],['Workshop',240],['-3.00',620]),
    ])]);
    expect(table.rows[0]).toMatchObject({date:'2031-12-31',secondaryDate:'2032-01-02'});
  });
});

describe('verification status with partial evidence',()=>{
  it('passes checked rows while counting an unchecked first row in either order',()=>{
    const table=parseStatement([page(entries)]);
    for(const reverse of [false,true]) {
      const checked=recompute({...table,rowOrder:reverse ? 'reverse' : 'chronological',rows:reverse ? table.rows.slice().reverse() : table.rows});
      expect(checked.checkSummary).toMatchObject({status:'passed',ok:1,unchecked:1});
    }
    expect(recompute({...table,rows:[table.rows[0]!]}).checkSummary).toMatchObject({status:'unavailable',unchecked:1});
  });
  it('counts an inferred row as verified even alongside an unchecked row',()=>{
    const table=parseStatement([page(entries)]);
    table.rows[1]={...table.rows[1]!,credit:null,debit:null,amount:700,signSource:'balance'};
    expect(recompute(table).checkSummary).toMatchObject({status:'passed',ok:0,inferred:1,unchecked:1});
  });
  it('fails any row, aggregate or closing mismatch even when another row verifies',()=>{
    const table=parseStatement([page([...line(720,['Prior account balance',40],['50.00',220]),...entries])]);
    const wrongRow={...table,rows:table.rows.map((r,i)=>({...r,...i===1 ? {credit:701} : {}}))};
    expect(recompute(wrongRow).checkSummary).toMatchObject({status:'failed',ok:1,mismatch:1});
    expect(recompute({...table,closingBalance:5401}).checkSummary).toMatchObject({status:'failed',ok:2});
    expect(recompute({...table,sections:[{id:'custom',title:'',sign:null,rowIds:table.rows.map(r=>r.id),total:401}]}).checkSummary).toMatchObject({status:'failed',ok:2});
  });
  it('reports totals verified when an aggregate alone verifies a subset of rows',()=>{
    const table=parseStatement([page(entries)]);
    table.rows=table.rows.map(r=>({...r,balance:null}));
    table.sections=[{id:'custom',title:'',sign:null,rowIds:[table.rows[0]!.id],total:-300}];
    expect(recompute(table).checkSummary).toMatchObject({status:'totals-verified',ok:0,unchecked:2});
    table.sections=[];
    expect(recompute(table).checkSummary.status).toBe('unavailable');
  });
});
