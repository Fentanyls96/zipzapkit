import { describe, expect, it } from 'vitest';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { headerRoles } from '../src/engine/statement/columns.js';
import { groupLines } from '../src/engine/statement/lines.js';
import type { TextItem, TextPage } from '../src/engine/statement/types.js';

// Hand-written positioned text and expected arithmetic, independent of the PDF
// fixture generator. Numeric widths vary while their left edges stay fixed.
const line=(y:number,...cells:[string,number][]):TextItem[]=>cells.map(([str,x])=>({str,x,y,w:str.length*5,h:10}));
const page=(items:TextItem[]):TextPage=>({width:700,height:840,items});
const heading=(y:number)=>[
  ...line(y,['记账日期',30],['货币',140],['交易金额',240],['联机余额',370],['交易摘要',500]),
  ...line(y-12,['Transaction',240]),
  ...line(y-20,['Date',30],['Currency',140],['Balance',370],['Transaction Type',500]),
  ...line(y-28,['Amount',240]),
];
const row=(y:number,date:string,amount:string,balance:string,summary:string,currency='CNY')=>line(y,[date,30],[currency,140],[amount,240],[balance,370],[summary,500]);
const values=(table:ReturnType<typeof parseStatement>)=>table.rows.map(r=>[r.description,r.debit,r.credit,r.balance]);

describe('one decision for a continuing signed table',()=>{
  it('pools mixed signs across pages, repeated multiline headings and large vertical gaps',()=>{
    const table=parseStatement([
      page([...line(810,['Date',30],['Verification Code',370]),...heading(750),
        ...row(700,'2035-01-02','250.00','1,250.00','工资'),
        ...row(673,'2035-01-03','5.00','1,255.00','利息'),...line(30,['1/3',640])]),
      page([...heading(800),...row(750,'2035-01-04','-1,200.00','55.00','转出'),
        ...row(600,'2035-01-05','-5.00','50.00','消费'),...line(30,['2/3',640])]),
      page([...heading(800),...row(750,'2035-01-06','2.00','52.00','退款'),
        ...line(650,['温馨提示：',30]),...line(638,['示例说明文字',30]),...line(30,['3/3',640])]),
    ]);
    expect(values(table)).toEqual([['工资',null,25000,125000],['利息',null,500,125500],['转出',120000,null,5500],['消费',500,null,5000],['退款',null,200,5200]]);
    expect(table.sections).toHaveLength(1);
    expect(table.pages.every(p=>JSON.stringify(p.columns)===JSON.stringify(table.pages[0]!.columns))).toBe(true);
    expect(table.checkSummary).toMatchObject({status:'passed',mismatch:0,ok:4,unchecked:1});
  });

  it('lets a complete signed balance chain win over a debit heading',()=>{
    const table=parseStatement([page([
      ...line(800,['Date',30],['Currency',140],['Debit',240],['Balance',370],['Summary',500]),
      ...row(750,'2035-02-01','8.00','108.00','Incoming'),
      ...row(723,'2035-02-02','-6.00','102.00','Outgoing'),
      ...row(699,'2035-02-03','3.00','105.00','Incoming again'),
    ])]);
    expect(values(table)).toEqual([['Incoming',null,800,10800],['Outgoing',600,null,10200],['Incoming again',null,300,10500]]);
    expect(table.checkSummary).toMatchObject({status:'passed',mismatch:0});
  });

  it.each(['CNY','USD','EUR','HKD','KZT'])('keeps a constant %s lane out of descriptions without headers',currency=>{
    const table=parseStatement([page([
      ...row(750,'2035-03-01','-12.00','100.00','Lunch',currency),
      ...row(723,'2035-03-02','4.00','104.00','Refund',currency),
    ])]);
    expect(table.rows.map(r=>r.description)).toEqual(['Lunch','Refund']);
    expect(table.columnRoles).not.toContain('reference');
    expect(table.pages[0]!.columns.find(c=>c.role==='ignore')).toBeDefined();
  });

  it.each([
    ['交易摘要','description'],['摘要','description'],['对手信息','description'],
    ['交易金额','amount'],['联机余额','balance'],['余额','balance'],
    ['记账日期','date'],['交易日期','date'],['货币','ignore'],['币种','ignore'],
    ['Summary','description'],['Counterparty','description'],['Transaction Type','description'],
    ['Transaction Amount','amount'],['Online Balance','balance'],['Currency','ignore'],
  ])('recognises the separate heading %s', (text,role)=>{
    expect(headerRoles(groupLines(line(750,[text,30]))[0]!).map(r=>r.role)).toEqual([role]);
  });

  it('does not borrow the signed convention from another account',()=>{
    const table=parseStatement([
      page([...line(810,['Current Account 111',30]),...heading(800),
        ...row(750,'2035-04-01','-10.00','90.00','Shop')]),
      page([...line(810,['Savings Account 222',30]),...heading(800),
        ...row(750,'2035-04-02','5.00','995.00','Fee'),
        ...row(723,'2035-04-03','5.00','990.00','Another fee')]),
    ]);
    expect(table.rows[2]).toMatchObject({description:'Another fee',debit:500,credit:null,check:'inferred'});
    expect(table.checkSummary).toMatchObject({status:'passed',mismatch:0});
  });
});
