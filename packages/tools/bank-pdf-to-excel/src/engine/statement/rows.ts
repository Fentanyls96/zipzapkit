import { isMoney, parseMoney } from './amounts.js';
import { columnFor, isHeader, moneyRoles } from './columns.js';
import { isDate } from './dates.js';
import { balanceKind, boundaryBalance, sectionTotal, type SectionSign } from './labels.js';
import { outsideAmountLine } from './regions.js';
import type { Column, DecimalConvention, Line, StatementRow } from './types.js';

export type Diagnostic = (event: {event:string;page?:number;line?:number;[key:string]:unknown}) => void;
export type EntryShape = 'first' | 'last';
interface Fields { dateRaw:string; secondaryDateRaw:string; reference:string; description:string; money:Map<string,string> }
function fields(line: Line, columns: readonly Column[]): Fields {
  const dateColumn = columns.find(c => c.role === 'date');
  const dateCell = line.cells.find(c => dateColumn && c.x >= dateColumn.xMin && c.x < dateColumn.xMax && isDate(c.str));
  const money = new Map<string,string>();
  const descriptions: string[] = [];
  let secondaryDateRaw='',reference='';
  for (const cell of line.cells) {
    if (cell === dateCell) continue;
    const role = columnFor(cell,columns)?.role;
    if (role === 'ignore') continue;
    if (role === 'secondaryDate') {secondaryDateRaw += cell.str;continue;}
    if (role === 'reference') {reference += cell.str;continue;}
    if (role && moneyRoles.includes(role) && isMoney(cell.str)) money.set(role,[money.get(role),cell.str].filter(Boolean).join(' '));
    else if (role==='description') descriptions.push(cell.str);
  }
  return {dateRaw:dateCell?.str ?? '',secondaryDateRaw,reference,description:descriptions.join(' '),money};
}
function noise(line: Line, height: number): boolean {
  return line.y < height*.06 || /^(?:page\s+\d+\s*(?:of\s+\d+)?|continued(?:\s+(?:on|from).*)?$|(?:statement|table) continued$|statement\s+(?:period|summary)|account\s)/i.test(line.text);
}
function emptyBalanceLabel(line: Line): boolean {
  return balanceKind(line.cells.filter(c=>!isDate(c.str)).map(c=>c.str).join(' '))!==null;
}
/** The first entry anchors the shape; spacing supplies evidence for date-less entries.
 * Return null when this block has no useful evidence, so other pages can vote. */
export function inferEntryShape(lines: readonly Line[], columns: readonly Column[], convention: DecimalConvention): EntryShape | null {
  const body=lines.filter(line=>!isHeader(line) && !noise(line,0) && !boundaryBalance(line,convention) && !emptyBalanceLabel(line) && !/^totals?\b/i.test(line.text)).map(line=>({line,f:fields(line,columns)}));
  let first=0,last=0;
  for(let i=0;i<body.length;) {
    if(body[i]!.f.money.size) {i++;continue;}
    const start=i;
    while(i<body.length && !body[i]!.f.money.size)i++;
    const run=body.slice(start,i).filter(entry=>entry.f.description);
    if(!run.length)continue;
    if(run.some(entry=>entry.f.dateRaw)) {last+=3;continue;}
    const before=body[start-1],after=body[i];
    if(!before && after)last+=3;
    else if(before && after) {
      const up=before.line.y-run[0]!.line.y,down=run.at(-1)!.line.y-after.line.y;
      if(after.f.dateRaw || up<down*.9)first++;
      else if(down<up*.9)last++;
    }
  }
  // Single-line entries carry no evidence about where wrapped entries put money.
  return first || last ? last>first ? 'last' : 'first' : null;
}
export interface RowsResult { rows: StatementRow[]; dateTexts: string[]; lastDate: string; opening: number | null; closing: number | null; total:number|null }
interface Options { accountKind?:'deposit'|'card'|'unknown'|undefined; shape?:EntryShape; sign?:SectionSign|null; lineOffset?:number; debug?:Diagnostic|undefined }
export function extractRows(lines: readonly Line[], columns: readonly Column[], page: number, convention: DecimalConvention, headerIndex: number, initialDate = '', height = 792, options: Options = {}): RowsResult {
  const result: RowsResult = {rows:[],dateTexts:[],lastDate:initialDate,opening:null,closing:null,total:null};
  const shape = options.shape ?? inferEntryShape(lines.slice(Math.max(0,headerIndex+1)),columns,convention) ?? 'first';
  let carry = initialDate, closed = false;
  let previous: StatementRow | undefined;
  let pending: {description:string;dateRaw:string;secondaryDateRaw:string;reference:string;index:number} | undefined;
  const debug = (index:number,reason:string) => options.debug?.({event:'line-skipped',page,line:index+1+(options.lineOffset ?? 0),reason});
  for(let index=Math.max(0,headerIndex+1);index<lines.length;index++) {
    const line=lines[index]!;
    if (isHeader(line)) {previous=undefined;pending=undefined;closed=false;debug(index,'repeated header');continue;}
    const boundary=boundaryBalance(line,convention);
    if (boundary) {
      const boundaryDate=fields(line,columns).dateRaw;
      if(boundary.kind==='opening' && boundaryDate) {carry=boundaryDate;result.lastDate=carry;}
      if (boundary.kind==='opening' && result.opening===null)result.opening=boundary.value;
      if (boundary.kind==='closing') {result.closing=boundary.value;closed=true;}
      previous=undefined;pending=undefined;debug(index,`${boundary.kind} balance`);continue;
    }
    if(emptyBalanceLabel(line)) {previous=undefined;pending=undefined;debug(index,'balance label without amount');continue;}
    if(!columns.some(c=>c.source==='manual') && outsideAmountLine(line,columns.filter(c=>moneyRoles.includes(c.role)).map(c=>c.rightEdge))) {
      previous=undefined;pending=undefined;debug(index,'label and amount outside transaction columns');continue;
    }
    if (/^totals?\b/i.test(line.text)) {
      result.total=sectionTotal(line,convention,options.sign ?? null);
      closed=true;previous=undefined;pending=undefined;debug(index,'section total');continue;
    }
    if(closed && fields(line,columns).dateRaw)closed=false;
    if((noise(line,height) && !fields(line,columns).dateRaw) || closed) {previous=undefined;pending=undefined;debug(index,closed ? 'after table boundary' : 'footer or document metadata');continue;}
    const f=fields(line,columns);
    if(f.dateRaw) {carry=f.dateRaw;result.lastDate=carry;}
    const hasAmount=['debit','credit','amount'].some(role=>f.money.has(role));
    // A wrapped narrative can carry printed zero placeholders. They supply no
    // movement or balance evidence and belong to the preceding dated entry.
    if(previous && !f.dateRaw && !f.secondaryDateRaw && !pending && f.description && !f.money.has('balance') && f.money.size && [...f.money.values()].every(raw=>parseMoney(raw,convention)?.value===0)) {
      previous.description+='\n'+f.description;continue;
    }
    if(!hasAmount) {
      if(f.description || f.dateRaw) {
        if(shape==='last') {
          if(f.dateRaw && pending) {debug(pending.index,'entry without an amount before next date');pending=undefined;}
          if(pending) pending.description=[pending.description,f.description].filter(Boolean).join('\n');
          else pending={description:f.description,dateRaw:f.dateRaw,secondaryDateRaw:f.secondaryDateRaw,reference:f.reference,index};
        } else if(previous && !f.dateRaw) previous.description+='\n'+f.description;
        else if(f.dateRaw) pending={description:f.description,dateRaw:f.dateRaw,secondaryDateRaw:f.secondaryDateRaw,reference:f.reference,index};
        else debug(index,'text outside an entry');
      } else debug(index,f.dateRaw ? 'date carried to next entry' : 'no transaction fields');
      continue;
    }
    if(!carry) {debug(index,'amount without a transaction date');continue;}
    if(!f.dateRaw && !pending?.dateRaw && ![pending?.description,f.description].some(text=>text?.trim())) {
      previous=undefined;debug(index,'amount without its own date or description');continue;
    }
    const debit=parseMoney(f.money.get('debit') ?? '',convention),credit=parseMoney(f.money.get('credit') ?? '',convention);
    const balance=parseMoney(f.money.get('balance') ?? '',convention),amount=parseMoney(f.money.get('amount') ?? '',convention);
    const separate=columns.some(c=>c.role==='debit'||c.role==='credit');
    const start=pending?.index ?? index;
    const row: StatementRow={id:`p${page}-l${start+1+(options.lineOffset ?? 0)}`,page,date:null,dateRaw:pending?.dateRaw || f.dateRaw,
      ...columns.some(c=>c.role==='secondaryDate') ? {secondaryDate:null,secondaryDateRaw:pending?.secondaryDateRaw || f.secondaryDateRaw} : {},
      ...columns.some(c=>c.role==='reference') ? {reference:pending?.reference || f.reference} : {},
      description:pending ? [pending.description,f.description].filter(Boolean).join('\n') : f.description,
      debit:debit ? Math.abs(debit.value) : null,credit:credit ? Math.abs(credit.value) : null,balance:balance?.value ?? null,
      check:'unchecked',amount:amount ? Math.abs(amount.value) : null,amountRaw:f.money.get('amount') ?? null,
      signSource:separate ? 'separate' : options.sign ? 'section' : amount?.marker ? 'markers' : amount?.explicitSign ? 'signed' : 'balance'};
    if(amount) {
      if(options.sign) {
        const credit=options.sign==='credit';
        if(credit)row.credit=Math.abs(amount.value);else row.debit=Math.abs(amount.value);
      } else if(options.accountKind==='card') {
        const credit=amount.marker ? amount.marker==='CR' : amount.value<0;
        if(credit)row.credit=Math.abs(amount.value);else row.debit=Math.abs(amount.value);
        row.signSource=amount.marker ? 'markers' : 'signed';
      } else {
        const hasBalance=columns.some(c=>c.role==='balance');
        const cardCredit=!hasBalance && amount.parenthesized;
        if(cardCredit || amount.marker==='CR' || amount.value>=0 && amount.explicitSign)row.credit=Math.abs(amount.value);
        else if(amount.value<0 || !hasBalance)row.debit=Math.abs(amount.value);
        if(!hasBalance && !amount.explicitSign)row.signSource='signed';
      }
    }
    if(options.sign && separate && (row.debit!==null || row.credit!==null)) {
      const magnitude=(row.debit ?? 0)+(row.credit ?? 0);
      row.debit=options.sign==='debit' ? magnitude : null;row.credit=options.sign==='credit' ? magnitude : null;row.signSource='section';
    }
    result.rows.push(row);result.dateTexts.push(carry);previous=row;pending=undefined;
    options.debug?.({event:'entry',page,line:start+1+(options.lineOffset ?? 0),shape,id:row.id});
  }
  if(pending)debug(pending.index,'entry without an amount at end of table');
  return result;
}
