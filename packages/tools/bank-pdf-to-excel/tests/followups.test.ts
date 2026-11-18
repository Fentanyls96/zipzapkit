import { describe, expect, it } from 'vitest';
import { withoutWatermarks } from '../src/engine/statement/watermarks.js';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { recompute } from '../src/engine/statement/check.js';
import type { TextItem, TextPage } from '../src/engine/statement/types.js';

// Positioned text is handwritten, independent of PDF extraction and fixture generators.
const line=(y:number,...cells:[string,number][]):TextItem[]=>cells.map(([str,x])=>({str,x,y,w:str.length*5,h:10,fontSize:10,rotation:0}));
const page=(items:TextItem[]):TextPage=>({width:600,height:800,items});
const heading=line(750,['Date',30],['Description',140],['Amount',420]);
const rows=[...line(700,['2025-01-02',30],['CARD PAYMENT',140],['-12.00',420]),
  ...line(640,['2025-01-03',30],['Refund',140],['+5.00',420]),
  ...line(580,['2025-01-04',30],['Groceries',140],['-8.00',420])];

describe('watermark geometry',()=>{
  it('drops diagonal, oversized and unaligned repeated overlays, keeping repeated column text',()=>{
    const overlay=[{str:'Private copy',x:90,y:660,w:350,h:20,fontSize:20,rotation:Math.PI/5},
      {str:'Archive',x:30,y:620,w:330,h:36,fontSize:36,rotation:0},
      {str:'Reference copy',x:213,y:610,w:100,h:10,fontSize:10,rotation:0}];
    const pages=[page([...heading,...rows,...overlay]),page([...heading,...rows,...overlay])];
    const clean=withoutWatermarks(pages);
    expect(clean.map(p=>p.items.filter(item=>overlay.some(o=>o.str===item.str)))).toEqual([[],[]]);
    expect(clean.every(p=>p.items.some(item=>item.str==='CARD PAYMENT'))).toBe(true);
    expect(parseStatement(pages).rows.map(row=>row.description)).toEqual(['CARD PAYMENT','Refund','Groceries','CARD PAYMENT','Refund','Groceries']);
    expect(pages[0]!.items).toHaveLength(overlay.length+heading.length+rows.length);
  });
  it('keeps a large column-aligned value occurring on one row only',()=>{
    const items=rows.map(item=>item.str==='Refund' ? {...item,h:32,fontSize:32} : item);
    const account={str:'Savings Account',x:30,y:610,w:250,h:32,fontSize:32,rotation:0};
    const clean=withoutWatermarks([page([...heading,...items,account])])[0]!.items;
    expect(clean.some(item=>item.str==='Refund')).toBe(true);
    expect(clean).toContainEqual(account);
  });
  it('keeps ordinary repeated column values on pages with only one transaction each',()=>{
    const pages=[page([...heading,...rows.slice(0,3)]),page([...heading,...rows.slice(0,3)])];
    expect(withoutWatermarks(pages).map(p=>p.items)).toEqual(pages.map(p=>p.items));
  });
});

describe('signed directional totals',()=>{
  it.each([
    ['Total incoming','Total outgoing'],['Total money in','Total money out'],
    ['Totaal bij','Totaal af'],['Total credits','Total debits'],
    ['Total des crédits','Total des débits'],['Total Crédits','Total Débits'],
  ])('checks %s and %s, including after row edits',(incoming,outgoing)=>{
    const table=parseStatement([page([
      ...line(790,[incoming+': 5,00 €',30]),...line(775,[outgoing+':',30],['20,00 €',420]),
      ...heading,...rows.map(item=>({...item,str:item.str.replace(/(\d)\.(\d)/,'$1,$2')})),
    ])]);
    expect(table.printedTotals).toEqual({credit:500,debit:2000});
    expect(table.checkSummary.status).toBe('totals-verified');
    expect(table.checkSummary.aggregateChecks).toHaveLength(2);
    table.rows[0]!.debit=1201;
    expect(recompute(table).checkSummary.status).toBe('failed');
  });
  it('requires both totals; a net match cannot hide directional mismatches',()=>{
    const input=(totals:TextItem[])=>parseStatement([page([...totals,...heading,...rows])]);
    expect(input(line(790,['Total incoming: 5.00',30])).checkSummary.status).toBe('unavailable');
    const table=input([...line(790,['Total incoming: 6.00',30]),...line(775,['Total outgoing: 21.00',30])]);
    expect(table.checkSummary.status).toBe('failed');
    expect(table.checkSummary.aggregateChecks?.map(check=>check.matches)).toEqual([false,false]);
  });
});

it('leaves a later independent table untitled when it prints no account heading',()=>{
  const shifted=rows.map(item=>({...item,y:item.y-240,x:item.x+(item.x===140 ? 40 : 10)}));
  const shiftedHeading=heading.map(item=>({...item,y:510,x:item.x+(item.x===140 ? 40 : 10)}));
  const table=parseStatement([page([...line(780,['Checking Account 004271',30]),...heading,...rows,...shiftedHeading,...shifted])]);
  expect(table.sections?.map(section=>section.title)).toEqual(['Checking Account 004271','']);
});
