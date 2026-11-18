import { accountHeading } from './tables.js';
import { detectDecimal, isMoney } from './amounts.js';
import { columnFor, columnsFromRegion, headerRoles, isHeader, regionHeaders } from './columns.js';
import { findRegions, moneyLanes, type Region } from './regions.js';
import { detectDateOrder, isDate, resolveDates } from './dates.js';
import { boundaryBalance, boundaryBalances, movementTotals, sectionSign } from './labels.js';
import { detectAccountKind } from './account.js';
import { groupLines } from './lines.js';
import { withoutWatermarks } from './watermarks.js';
import { extractRows, inferEntryShape, type Diagnostic } from './rows.js';
import { detectRowOrder, recompute, selectBoundaryBalances } from './check.js';
import { columnsForWidth, readManualColumns } from './manual.js';
import type { ManualColumns, Column, DateOrder, StatementSection, StatementTable, TextPage } from './types.js';

/** Diagnostics contain local document text. They are opt-in and never telemetry. */
export function parseStatement(pages: readonly TextPage[], dateOrder: DateOrder = 'auto', debug?: Diagnostic, manual?: ManualColumns): StatementTable {
  if (!pages.some(page => page.items.some(item => item.str.trim()))) throw {code:'no-text-layer'};
  if (manual) readManualColumns(manual);
  pages=withoutWatermarks(pages);
  const lines=pages.map(page=>groupLines(page.items));
  const text=lines.flatMap(page=>page.map(line=>line.text)).join('\n');
  const regions=lines.map(page=>findRegions(page));
  const decimalConvention=detectDecimal(regions.flatMap(page=>page.flatMap(region=>region.candidates.flatMap(candidate=>candidate.money.map(cell=>cell.str)))));
  const table: StatementTable={version:1,minorUnitDigits:2,decimalConvention,dateOrder:'mdy',columnRoles:[],openingBalance:null,closingBalance:null,rowOrder:'chronological',rows:[],pages:[],sections:[],
    checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:0,groupsChecked:0,closingBalanceMatches:null}};
  Object.assign(table,detectAccountKind(lines.flat()));
  table.directionConfirmed=true;
  const accounts=new Map<string,string>(),accountByLine:string[][]=[];
  let activeAccount='';
  for(const page of lines) {
    const keys:string[]=[];
    for(const line of page) {
      const heading=accountHeading(line);
      if(heading) {
        if(!accounts.has(heading))accounts.set(heading,`account-${accounts.size+1}`);
        activeAccount=accounts.get(heading)!;
      }
      keys.push(activeAccount);
    }
    accountByLine.push(keys);
  }
  // Pagination and vertical spacing do not establish independent tables. Pool
  // the data for compatible lanes within one account before assigning roles.
  const groups:{parts:{page:number;region:Region}[];account:string;title:string;width:number}[]=[];
  for(const [page,pageRegions] of regions.entries())for(const region of pageRegions) {
    const previous=groups.at(-1),anchor=previous?.parts[0]!.region.candidates[0];
    const candidate=region.candidates[0]!,account=accountByLine[page]![region.start]!;
    const previousRegion=pageRegions[pageRegions.indexOf(region)-1];
    const title=lines[page]!.slice(previousRegion?.end ?? 0,region.start).map(accountHeading).filter(heading=>heading!==null).at(-1) ?? '';
    const cells=region.candidates.flatMap(c=>c.money);
    const prior=previous?.parts.flatMap(part=>part.region.candidates.flatMap(c=>c.money)) ?? [];
    const tolerance=candidate.date.h*1.5;
    const compatible=previous && previous.account===account && previous.width===pages[page]!.width && anchor &&
      Math.abs(anchor.date.x-candidate.date.x)<=tolerance && Math.abs(anchor.textX-candidate.textX)<=tolerance &&
      moneyLanes([...prior,...cells]).length<=3 && prior.some(a=>cells.some(b=>Math.abs(a.x-b.x)<=tolerance || Math.abs(a.x+a.w-b.x-b.w)<=tolerance));
    if(compatible) {previous.parts.push({page,region});previous.title ||= title;}
    else groups.push({parts:[{page,region}],account,title,width:pages[page]!.width});
  }
  const decisions=new Map<Region,ReturnType<typeof columnsFromRegion>>();
  const tableIds=new Map<Region,number>();
  groups.forEach((group,id)=>{
    const evidence=group.parts.flatMap(({page,region})=>lines[page]!.slice(region.start,region.end));
    let offset=0;
    const candidates=group.parts.flatMap(({region})=>{
      const result=region.candidates.map(c=>({...c,start:c.start-region.start+offset,end:c.end-region.start+offset}));
      offset+=region.end-region.start;return result;
    });
    const pooled:Region={start:0,end:evidence.length,candidates,rightEdges:moneyLanes(candidates.flatMap(c=>c.money)).map(lane=>lane.edge)};
    const initial=columnsFromRegion(evidence,pooled,group.width,dateOrder,text,table.accountKind);
    const headers=group.parts.flatMap(({page,region})=>regionHeaders(lines[page]!,region,initial.columns));
    const decision=columnsFromRegion(evidence,pooled,group.width,dateOrder,text,table.accountKind,headers);
    for(const {page,region} of group.parts) {
      decisions.set(region,{...decision,headers:regionHeaders(lines[page]!,region,decision.columns)});tableIds.set(region,id);
    }
  });
  const blocks: {page:number;start:number;end:number;columns:Column[];title:string;tableId:number}[]=[];
  function addBlocks(page:number,start:number,end:number,columns:Column[],initialTitle:string,tableId:number) {
    let title=initialTitle;
    for(let j=start;j<end;j++) {
      const line=lines[page]![j]!;
      if(/^totals?\b/i.test(line.text)) {
        blocks.push({page,start,end:j+1,columns,title,tableId});start=j+1;
        continue;
      }
      if(!/^totals?\b/i.test(line.text) && sectionSign(line.text,table.accountKind) && !line.cells.some(c=>isMoney(c.str)||isDate(c.str))) {
        if(j>start)blocks.push({page,start,end:j,columns,title,tableId});
        title=line.text;start=j+1;
      }
    }
    if(start<end)blocks.push({page,start,end,columns,title,tableId});
  }
  lines.forEach((pageLines,p)=>{
    pageLines.forEach((line,i)=>{
      debug?.({event:'line',page:p+1,line:i+1,y:line.y,cells:line.cells});
      const roles=headerRoles(line,table.accountKind);
      if(roles.length)debug?.({event:'header-candidate',page:p+1,line:i+1,accepted:isHeader(line,table.accountKind),roles:roles.map(r=>r.role)});
    });
    for(const region of regions[p]!) {
      const detected=decisions.get(region)!;
      const columns=manual ? columnsForWidth(manual,pages[p]!.width) : detected.columns;
      if(!columns.length)continue;
      if(!manual && !detected.directionConfirmed)table.directionConfirmed=false;
      debug?.({event:'region',page:p+1,start:region.start+1,end:region.end,candidates:region.candidates.length});
      const excluded=new Set(detected.headers.flatMap(h=>Array.from({length:h.end-h.start},(_,i)=>h.start+i)));
      // Remove structural headers from the row stream, preserving source line IDs.
      for(const index of excluded)if(index>=region.start && index<region.end)pageLines[index]={...pageLines[index]!,cells:[],text:''};
      let title=groups[tableIds.get(region)!]!.title;
      for(let i=region.start-1;i>=0 && pageLines[i]!.y-pageLines[region.start]!.y<=pageLines[region.start]!.h*10;i--) {
        const before=pageLines[i]!;
        if(excluded.has(i) || boundaryBalance(before,decimalConvention))continue;
        if(before.cells.some(c=>isMoney(c.str)||isDate(c.str)))break;
        if(sectionSign(before.text,table.accountKind)) {title=before.text;break;}
      }
      addBlocks(p,region.start,region.end,columns,title,tableIds.get(region)!);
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
  const rowTables=new Map<string,number>();
  let carryDate='';
  for(const block of blocks) {
    const {page,start,end,columns,title}=block;
    for(const col of columns)if(col.role!=='ignore' && !table.columnRoles.includes(col.role))table.columnRoles.push(col.role);
    debug?.({event:'columns',page:page+1,line:start+1,endLine:end,title,columns});
    const sign=sectionSign(title,table.accountKind);
    const preceding=table.sections!.at(-1);
    const sameTable=table.rows.length>0 && rowTables.get(table.rows.at(-1)!.id)===block.tableId;
    const continues=preceding && sameTable && preceding.total===null && ((sign && preceding.sign===sign && preceding.title===title) || (!sign && (preceding.sign || preceding.title===title)));
    const section:StatementSection=continues ? preceding : {id:`p${page+1}-s${start+1}`,title,sign,rowIds:[],total:null};
    // A wrapped row may finish at the top of the next page before the first
    // dated entry. Accept only nearby text within the established narrative
    // lanes, stopping at any header, money, date or account boundary.
    const previousRow=table.rows.at(-1);
    if(previousRow && previousRow.page<page+1 && blocks.find(b=>b.page===page)===block &&
      (!previousRow.balanceGroup || previousRow.balanceGroup===accountByLine[page]![start])) {
      const continuation:string[]=[];
      for(let i=start-1;i>=0;i--) {
        const line=lines[page]![i]!,next=lines[page]![i+1]!;
        if(!line.cells.length || /\bcontinued\b|^(?:page|statement|account summary)\b/i.test(line.text) || line.y-next.y>next.h*4 || accountHeading(line) || sectionSign(line.text,table.accountKind) ||
          line.cells.some(cell=>isDate(cell.str)||isMoney(cell.str)||!['description','reference'].includes(columnFor(cell,columns)?.role ?? '')))break;
        continuation.unshift(line.text);
      }
      if(continuation.length)previousRow.description+='\n'+continuation.join('\n');
    }
    const extracted=extractRows(lines[page]!.slice(start,end),columns,page+1,decimalConvention,-1,carryDate,pages[page]!.height,{shape,accountKind:table.accountKind,sign:section.sign,lineOffset:start,debug});
    carryDate=extracted.lastDate;raws.push(...extracted.dateTexts);
    section.rowIds.push(...extracted.rows.map(row=>row.id));
    if(extracted.total!==null)section.total=extracted.total;
    if(!continues && (section.rowIds.length || section.total!==null))table.sections!.push(section);
    if(accounts.size>1)for(const row of extracted.rows)row.balanceGroup=accountByLine[page]![start] || 'unassigned';
    table.rows.push(...extracted.rows);
    for(const row of extracted.rows)rowTables.set(row.id,block.tableId);
  }
  if(!table.rows.length)throw {code:'no-table-found'};
  table.dateOrder=detectDateOrder(raws,dateOrder,text);
  const dates=resolveDates(raws,text,table.dateOrder);
  const secondaryDates=resolveDates(table.rows.map(row=>row.secondaryDateRaw ?? ''),text,table.dateOrder);
  table.rows.forEach((row,i)=>{row.date=dates[i]!;if(table.columnRoles.includes('secondaryDate'))row.secondaryDate=secondaryDates[i]!;});
  // Explicit +/- establishes the document's signed-amount convention. Section
  // headings and separate debit/credit columns retain their own direction.
  const signedTables=new Set(table.rows.filter(row=>row.amountRaw && (/^[\s$€£]*[+-]/.test(row.amountRaw)||/-\s*$/.test(row.amountRaw))).map(row=>rowTables.get(row.id)));
  const byId=new Map(table.rows.map(row=>[row.id,row]));
  for(const section of table.sections!) {
    const rows=section.rowIds.map(id=>byId.get(id)!);
    if(table.accountKind!=='card' && !section.sign)for(const row of rows) {
      if(signedTables.has(rowTables.get(row.id)) && row.amountRaw && row.amount!==null && !/[()+\-]|\b(?:CR|DR)\b/i.test(row.amountRaw)) {row.signSource='signed';row.credit=row.amount;row.debit=null;}
    }
  }
  table.rowOrder=detectRowOrder(table.rows);
  Object.assign(table,selectBoundaryBalances(table,balances));
  // Card PDFs use both signed conventions. Change the conventional polarity
  // only when printed boundary balances prove the opposite; sections and CR/DR
  // markers keep their explicit direction.
  if(table.accountKind==='card' && !table.rows.some(row=>row.balance!==null) && table.openingBalance!==null && table.closingBalance!==null) {
    const net=(rows:typeof table.rows)=>rows.reduce((sum,row)=>sum+(row.credit ?? 0)-(row.debit ?? 0),0);
    if(table.openingBalance-net(table.rows)!==table.closingBalance) {
      const reversed=table.rows.map(row=>row.signSource==='signed' ? {...row,debit:row.credit,credit:row.debit} : row);
      const bounds=selectBoundaryBalances({...table,rows:reversed},balances);
      if(bounds.openingBalance!==null && bounds.closingBalance!==null && bounds.openingBalance-net(reversed)===bounds.closingBalance) {
        table.rows=reversed;Object.assign(table,bounds);
      }
    }
  }
  if(accounts.size>1) {
    table.balanceGroups=[...new Set(table.rows.map(row=>row.balanceGroup!))].map(id=>{
      const scoped=lines.flatMap((page,p)=>page.flatMap((line,i)=>accountByLine[p]![i]===id ? boundaryBalances(line,decimalConvention) : []));
      return {id,...selectBoundaryBalances({...table,rows:table.rows.filter(row=>row.balanceGroup===id)},scoped)};
    });
    table.openingBalance=null;table.closingBalance=null;
  }
  if(!table.balanceGroups?.length && table.columnRoles.includes('amount')) {
    const totals=movementTotals(lines.flat(),decimalConvention);
    if(totals)table.printedTotals=totals;
  }
  return recompute(table);
}
