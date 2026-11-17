import { detectDecimal, isMoney } from './amounts.js';
import { columnsFromRegion, headerRoles, isHeader } from './columns.js';
import { findRegions } from './regions.js';
import { detectDateOrder, isDate, resolveDates } from './dates.js';
import { boundaryBalance, boundaryBalances, sectionSign } from './labels.js';
import { detectAccountKind } from './account.js';
import { groupLines } from './lines.js';
import { extractRows, inferEntryShape, type Diagnostic } from './rows.js';
import { detectRowOrder, recompute, selectBoundaryBalances } from './check.js';
import { columnsForWidth, readManualColumns } from './manual.js';
import type { ManualColumns, Column, DateOrder, StatementSection, StatementTable, TextPage } from './types.js';

/** Diagnostics contain local document text. They are opt-in and never telemetry. */
export function parseStatement(pages: readonly TextPage[], dateOrder: DateOrder = 'auto', debug?: Diagnostic, manual?: ManualColumns): StatementTable {
  if (!pages.some(page => page.items.some(item => item.str.trim()))) throw {code:'no-text-layer'};
  if (manual) readManualColumns(manual);
  const lines=pages.map(page=>groupLines(page.items));
  const text=lines.flatMap(page=>page.map(line=>line.text)).join('\n');
  const regions=lines.map(page=>findRegions(page));
  const decimalConvention=detectDecimal(regions.flatMap(page=>page.flatMap(region=>region.candidates.flatMap(candidate=>candidate.money.map(cell=>cell.str)))));
  const table: StatementTable={version:1,minorUnitDigits:2,decimalConvention,dateOrder:'mdy',columnRoles:[],openingBalance:null,closingBalance:null,rowOrder:'chronological',rows:[],pages:[],sections:[],
    checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:0,groupsChecked:0,closingBalanceMatches:null}};
  Object.assign(table,detectAccountKind(lines.flat()));
  table.directionConfirmed=true;
  const blocks: {page:number;start:number;end:number;columns:Column[];title:string}[]=[];
  function addBlocks(page:number,start:number,end:number,columns:Column[],initialTitle:string) {
    let title=initialTitle;
    for(let j=start;j<end;j++) {
      const line=lines[page]![j]!;
      if(/^totals?\b/i.test(line.text)) {
        blocks.push({page,start,end:j+1,columns,title});start=j+1;
        continue;
      }
      if(!/^totals?\b/i.test(line.text) && sectionSign(line.text,table.accountKind) && !line.cells.some(c=>isMoney(c.str)||isDate(c.str))) {
        if(j>start)blocks.push({page,start,end:j,columns,title});
        title=line.text;start=j+1;
      }
    }
    if(start<end)blocks.push({page,start,end,columns,title});
  }
  lines.forEach((pageLines,p)=>{
    pageLines.forEach((line,i)=>{
      debug?.({event:'line',page:p+1,line:i+1,y:line.y,cells:line.cells});
      const roles=headerRoles(line,table.accountKind);
      if(roles.length)debug?.({event:'header-candidate',page:p+1,line:i+1,accepted:isHeader(line,table.accountKind),roles:roles.map(r=>r.role)});
    });
    for(const region of regions[p]!) {
      const detected=columnsFromRegion(pageLines,region,pages[p]!.width,dateOrder,text,table.accountKind);
      const columns=manual ? columnsForWidth(manual,pages[p]!.width) : detected.columns;
      if(!columns.length)continue;
      if(!manual && !detected.directionConfirmed)table.directionConfirmed=false;
      debug?.({event:'region',page:p+1,start:region.start+1,end:region.end,candidates:region.candidates.length});
      const excluded=new Set(detected.headers.flatMap(h=>Array.from({length:h.end-h.start},(_,i)=>h.start+i)));
      // Remove structural headers from the row stream, preserving source line IDs.
      for(const index of excluded)if(index>=region.start && index<region.end)pageLines[index]={...pageLines[index]!,cells:[],text:''};
      let title='';
      for(let i=region.start-1;i>=0 && pageLines[i]!.y-pageLines[region.start]!.y<=pageLines[region.start]!.h*10;i--) {
        const before=pageLines[i]!;
        if(excluded.has(i) || boundaryBalance(before,decimalConvention))continue;
        if(before.cells.some(c=>isMoney(c.str)||isDate(c.str)))break;
        if(sectionSign(before.text,table.accountKind)) {title=before.text;break;}
      }
      addBlocks(p,region.start,region.end,columns,title);
    }
    const first=blocks.find(b=>b.page===p);
    table.pages.push({...pages[p]!,page:p+1,columns:first?.columns ?? []});
    if(!first)debug?.({event:'columns',page:p+1,columns:[],reason:'no dated transaction region'});
    const start=first?.start ?? pageLines.length;
    for(let i=0;i<start;i++)debug?.({event:'line-skipped',page:p+1,line:i+1,reason:'outside transaction table'});
  });
  const shapes=blocks.map(b=>inferEntryShape(lines[b.page]!.slice(b.start,b.end),b.columns,decimalConvention)).filter(s=>s!==null);
  const shape=shapes.filter(s=>s==='last').length>shapes.filter(s=>s==='first').length ? 'last' : 'first';
  debug?.({event:'entry-shape',shape,evidence:shapes});
  // Search the whole page; placement does not determine which boundary wins.
  const balances=[];
  for(const page of lines)for(const line of page) {
    for(const balance of boundaryBalances(line,decimalConvention)) {
      debug?.({event:'line-skipped',reason:`${balance.kind} balance`});
      balances.push(balance);
    }
  }
  const raws:string[]=[];
  let carryDate='';
  for(const block of blocks) {
    const {page,start,end,columns,title}=block;
    for(const col of columns)if(col.role!=='ignore' && !table.columnRoles.includes(col.role))table.columnRoles.push(col.role);
    debug?.({event:'columns',page:page+1,line:start+1,endLine:end,title,columns});
    const sign=sectionSign(title,table.accountKind);
    const preceding=table.sections!.at(-1);
    const continues=preceding && preceding.total===null && ((sign && preceding.sign===sign && preceding.title===title) || (!sign && page>0 && preceding.sign));
    const section:StatementSection=continues ? preceding : {id:`p${page+1}-s${start+1}`,title,sign,rowIds:[],total:null};
    const extracted=extractRows(lines[page]!.slice(start,end),columns,page+1,decimalConvention,-1,carryDate,pages[page]!.height,{shape,accountKind:table.accountKind,sign:section.sign,lineOffset:start,debug});
    carryDate=extracted.lastDate;raws.push(...extracted.dateTexts);
    section.rowIds.push(...extracted.rows.map(row=>row.id));
    if(extracted.total!==null)section.total=extracted.total;
    if(!continues && (section.rowIds.length || section.total!==null))table.sections!.push(section);
    table.rows.push(...extracted.rows);
  }
  if(!table.rows.length)throw {code:'no-table-found'};
  table.dateOrder=detectDateOrder(raws,dateOrder,text);
  const dates=resolveDates(raws,text,table.dateOrder);
  const secondaryDates=resolveDates(table.rows.map(row=>row.secondaryDateRaw ?? ''),text,table.dateOrder);
  table.rows.forEach((row,i)=>{row.date=dates[i]!;if(table.columnRoles.includes('secondaryDate'))row.secondaryDate=secondaryDates[i]!;});
  // Explicit +/- establishes the document's signed-amount convention. Section
  // headings and separate debit/credit columns retain their own direction.
  const signedAmounts=table.rows.some(row=>row.amountRaw && (/^[\s$€£]*[+-]/.test(row.amountRaw)||/-\s*$/.test(row.amountRaw)));
  const byId=new Map(table.rows.map(row=>[row.id,row]));
  for(const section of table.sections!) {
    const rows=section.rowIds.map(id=>byId.get(id)!);
    if(table.accountKind!=='card' && !section.sign && signedAmounts)for(const row of rows) {
      if(row.amountRaw && row.amount!==null && !/[()+\-]|\b(?:CR|DR)\b/i.test(row.amountRaw)) {row.signSource='signed';row.credit=row.amount;row.debit=null;}
    }
  }
  table.rowOrder=detectRowOrder(table.rows);
  Object.assign(table,selectBoundaryBalances(table,balances));
  return recompute(table);
}
