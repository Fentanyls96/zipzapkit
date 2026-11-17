import { describe, expect, it } from 'vitest';
import { parseStatement } from '../src/engine/statement/pipeline.js';
import { resolveDates } from '../src/engine/statement/dates.js';
import { isMoney, parseMoney, detectDecimal } from '../src/engine/statement/amounts.js';
import { groupLines } from '../src/engine/statement/lines.js';
import { boundaryBalances } from '../src/engine/statement/labels.js';
import { recompute } from '../src/engine/statement/check.js';
import type { TextItem, TextPage } from '../src/engine/statement/types.js';

// All text, positions and expected values here are hand-authored.
const line=(y:number,...cells:[string,number][]):TextItem[]=>cells.map(([str,x])=>({str,x,y,w:str.length*4,h:8}));
const page=(items:TextItem[]):TextPage=>({width:700,height:820,items});
const header=(y:number)=>line(y,['Date',30],['Details',160],['Credit',440],['Debit',520],['Balance',620]);
const entry=(y:number,date:string,description:string,amount:string,balance:string)=>line(y,[date,30],[description,160],[amount,520],[balance,620]);

describe('month names from the statement, never the machine clock',()=>{
  it.each([
    ['English',['January','February','March','April','May','June','July','August','September','October','November','December']],
    ['Dutch',['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december']],
    ['French',['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']],
    ['French abbreviations',['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.']],
  ])('reads %s',(_language,names)=>{
    const raws=names.map(name=>`7 ${name}`);
    expect(resolveDates(raws,'Statement period: 2034-01-01 to 2034-12-31','dmy')).toEqual(Array.from({length:12},(_,i)=>`2034-${String(i+1).padStart(2,'0')}-07`));
  });
  it('resolves a Dutch and French period across a year boundary',()=>{
    expect(resolveDates(['29 dec.','3 jan.'],'Periode 20 december 2033 - 19 januari 2034','dmy')).toEqual(['2033-12-29','2034-01-03']);
    expect(resolveDates(['29 déc.','3 janv.'],'20 décembre 2033 - 19 janvier 2034','dmy')).toEqual(['2033-12-29','2034-01-03']);
    expect(resolveDates(['4 mei'],'No statement period','dmy')).toEqual([null]);
  });
  it('uses the repeated statement header instead of an old range in a notice',()=>{
    const table=parseStatement([page([
      ...line(780,['30/09/2034',600]),...header(730),...entry(700,'1 Sep','Supplies','4.00','96.00'),
      ...line(650,['A fee review covers 1 Sep 2033 to 30 Nov 2033.',30]),
    ])]);
    expect(table.rows[0]!.date).toBe('2034-09-01');
  });
});

describe('money and positioned text',()=>{
  it.each([
    ['-2.184,55 €','comma',-218455], ['+24,18 €','comma',2418], ['2 184,55 $','comma',218455],
    ['$ -2,184.55','dot',-218455], ['2,184.55 USD','dot',218455], ['1\u202f895,80 €','comma',189580],
  ] as const)('reads %s as exact minor units',(raw,convention,expected)=>{
    expect(isMoney(raw)).toBe(true);expect(parseMoney(raw,convention)?.value).toBe(expected);
  });
  it('chooses decimal punctuation from transaction cells rather than a summary',()=>{
    expect(detectDecimal(['-2.184,55 €','+24,18 €','51,02 €'])).toBe('comma');
    const table=parseStatement([page([
      ...line(780,['Statement period: 2034-05-01 to 2034-05-31',30]),
      ...line(760,['Summary estimate',30],['9,999.99',280]),
      ...line(730,['Date',30],['Interest Date',100],['Counterparty',220],['Description',350],['Amount',600]),
      ...line(700,['4 mei',30],['04.05',100],['Workshop',220],['Materials',350],['-218,55 €',600]),
      ...line(690,['NL12TEST1234567890',220]),
      ...line(660,['8 mei',30],['08.05',100],['Customer',220],['Invoice',350],['1.145,80 €',600]),
    ])]);
    expect(table.rows.map(r=>[r.date,r.secondaryDate,r.debit,r.credit])).toEqual([['2034-05-04','2034-05-04',21855,null],['2034-05-08','2034-05-08',null,114580]]);
    expect(table.rows[0]!.description).toBe('Workshop Materials\nNL12TEST1234567890');
  });
  it('reassembles space thousands and currency runs and separates a date prefix',()=>{
    const table=parseStatement([page([
      ...line(780,["Solde d'ouverture",30],['2 000,00 $',620]),
      ...line(740,['Détails',30],['Chèques et débits ($)',400],['Solde ($)',620]),
      ...line(710,['21 janv. 34 UBER COURSE',30]),
      {str:'1',x:480,y:710,w:4,h:8},{str:'895,80',x:488,y:710,w:24,h:8},{str:'$',x:516,y:710,w:4,h:8},
      ...line(710,['104,20 $',620]),
    ])]);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]).toMatchObject({date:'2034-01-21',dateRaw:'21 janv. 34',description:'UBER COURSE',debit:189580,balance:10420});
    expect(table.checkSummary.status).toBe('passed');
  });
  it('does not turn a period before a summary amount into a transaction',()=>{
    const table=parseStatement([page([
      ...line(780,['1 January 2034 to 31 January 2034',30],['Total money out',350],['4.00',520]),
      ...header(730),...entry(700,'4 January 2034','Supplies','4.00','96.00'),
    ])]);
    expect(table.rows).toHaveLength(1);expect(table.rows[0]!.description).toBe('Supplies');
  });
  it('keeps overlapping large text out of column geometry and preserves low dated rows',()=>{
    const table=parseStatement([page([
      ...header(140),...entry(110,'2034-01-02','Shop','4.00','96.00'),
      {str:'PREVIEW COPY',x:140,y:100,w:520,h:28},
      ...line(95,['Wrapped detail',160]),...entry(45,'2034-01-03','Rail','2.00','94.00'),
      {str:'Page 1',x:30,y:47,w:40,h:7},
    ])]);
    expect(table.rows.map(r=>[r.description,r.debit])).toEqual([['Shop\nWrapped detail',400],['Rail',200]]);
    for(const col of table.pages[0]!.columns)expect(col.xMin).toBeLessThan(col.xMax);
  });
  it('uses the last amount after a boundary label and keeps independent label pairs',()=>{
    expect(boundaryBalances(groupLines(line(700,['Balance carried forward',30],['6.00',440],['4.00',520],['102.00',620]))[0]!,'dot')).toEqual([{kind:'closing',value:10200}]);
    expect(boundaryBalances(groupLines(line(700,['Opening balance',30],['100.00',200],['Closing balance',350],['102.00',620]))[0]!,'dot')).toEqual([{kind:'opening',value:10000},{kind:'closing',value:10200}]);
  });
});

describe('continuation lines and account tables',()=>{
  it.each([1,-1])('uses printed card balances to establish sign polarity %s',polarity=>{
    const table=parseStatement([page([
      ...line(790,['Credit card statement',30]),...line(770,['Previous balance',30],['100.00',600]),
      ...line(750,['New balance',30],['145.00',600]),
      ...line(720,['Date',30],['Details',220],['Amount',600]),
      ...line(690,['2034-06-03',30],['Supplies',220],[polarity===1 ? '50.00 $' : '-50.00 $',polarity===1 ? 622 : 618]),
      ...line(670,['2034-06-05',30],['Refund',220],[polarity===1 ? '-5.00 $' : '5.00 $',polarity===1 ? 622 : 626]),
    ])]);
    expect(table.rows.map(r=>[r.debit,r.credit])).toEqual([[5000,null],[null,500]]);
    expect(table.checkSummary.status).toBe('totals-verified');
  });
  it('attaches references and zero placeholders above the next dated entry',()=>{
    const table=parseStatement([page([
      ...line(780,['Statement period: 2034-06-01 to 2034-06-30',30]),
      ...line(740,['Post Date',30],['Trans Date',100],['Details',220],['Amount',600]),
      ...line(710,['06/03',30],['06/02',100],['Bookshop',220],['12.34',600]),
      ...line(700,['REF: 41026',260]),...line(690,['Receipt details',220],['0.00',600]),
      ...line(670,['06/05',30],['06/04',100],['Complimentary service',220],['0.00',600]),
    ])]);
    expect(table.rows.map(r=>[r.date,r.secondaryDate,r.description,r.debit])).toEqual([
      ['2034-06-02','2034-06-03','Bookshop\nREF: 41026\nReceipt details',1234],
      ['2034-06-04','2034-06-05','Complimentary service',0],
    ]);
  });
  it('keeps separate accounts with identical bilingual headers independent across pages',()=>{
    const bilingual=(y:number)=>[...header(y),...line(y-10,['日期',30],['進支詳情',160],['存入',440],['提取',520],['結餘',620])];
    const table=parseStatement([
      page([...line(790,['Statement period: 2034-09-01 to 2034-09-30',30]),
        ...line(760,['HKD Current Account — 111-222',30]),...bilingual(730),
        ...entry(700,'1 Sep','Shop','4.00','96.00'),...line(690,['Reference',160]),...line(680,['Recipient',160]),...line(670,['Memo',160]),
        ...line(620,['USD Savings Account — 333-444',30]),...bilingual(590),...entry(560,'2 Sep','Rail','2.00','998.00')]),
      page([...line(760,['USD Savings Account — 333-444 (Continued)',30]),...bilingual(730),...entry(700,'3 Sep','Books','8.00','990.00')]),
    ]);
    expect(table.rows.map(r=>[r.date,r.description,r.debit,r.balance])).toEqual([
      ['2034-09-01','Shop\nReference\nRecipient\nMemo',400,9600],['2034-09-02','Rail',200,99800],['2034-09-03','Books',800,99000],
    ]);
    expect(table.checkSummary).toMatchObject({status:'passed',unchecked:2,ok:1,mismatch:0});
    expect(recompute(table)).toEqual(table);
    const edited=recompute({...table,rows:table.rows.map((r,i)=>i===2 ? {...r,debit:801} : r)});
    expect(edited.checkSummary.status).toBe('failed');
  });
  it('attaches narrative at the top of the next page to the row above',()=>{
    const table=parseStatement([
      page([...line(780,['Statement period: 2034-05-01 to 2034-05-31',30]),
        ...line(730,['Date',30],['Details',160],['Amount',600]),
        ...line(65,['4 mei',30],['First transfer',160],['-18,55 €',600])]),
      page([...line(790,['NL12TEST1234567890',160]),
        ...line(770,['8 mei',30],['Next transfer',160],['24,18 €',604])]),
    ]);
    expect(table.rows.map(r=>[r.date,r.description])).toEqual([
      ['2034-05-04','First transfer\nNL12TEST1234567890'],['2034-05-08','Next transfer'],
    ]);
  });
  it('reads multiple differently positioned tables without account-specific vocabulary',()=>{
    const table=parseStatement([page([
      ...line(740,['Date',30],['Details',160],['Amount',600]),
      ...line(710,['2034-06-03',30],['First table',160],['-4.00',600]),
      ...line(600,['Date',60],['Details',260],['Amount',520]),
      ...line(570,['2034-06-04',60],['Second table',260],['+7.00',520]),
    ])]);
    expect(table.rows.map(r=>[r.description,r.debit,r.credit])).toEqual([['First table',400,null],['Second table',null,700]]);
  });
});
