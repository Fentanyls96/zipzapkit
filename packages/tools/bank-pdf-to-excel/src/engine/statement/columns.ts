import { isMoney, parseMoney, detectDecimal } from './amounts.js';
import { detectDateOrder, isDate, resolveDates } from './dates.js';
import { boundaryBalance, sectionSign } from './labels.js';
import { findRegions, moneyLanes, outsideAmountLine, type Region } from './regions.js';
import { detectAccountKind } from './account.js';
import type { Cell, Column, ColumnRole, DateOrder, Line, StatementTable } from './types.js';

type AccountKind = StatementTable['accountKind'];
// ISO 4217 codes, including fund/metal units. A three-letter transaction type
// such as POS is still narrative text, even when it is constant.
const currencies=new Set(('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XAG XAU XBA XBB XBC XBD XCD XCG XDR XOF XPD XPF XPT XSU XTS XUA XXX YER ZAR ZMW ZWG').split(' '));
function dateHeaderRole(text:string,accountKind:AccountKind):'date'|'secondaryDate'|undefined {
  const words=text.toLowerCase().replace(/[^a-z]+/g,' ');
  if(/\b(?:value|val|interest)\b/.test(words))return 'secondaryDate';
  if(/\b(?:post|posted|posting|pst|process|processing|processed|proc|booking|book|settlement|settle|stlmt)\b/.test(words))return accountKind==='deposit' ? 'date' : 'secondaryDate';
  if(/\b(?:tran|trans|transaction|trn|txn|trx|purchase|purch)\b/.test(words))return accountKind==='deposit' ? 'secondaryDate' : 'date';
  return undefined;
}

/** Header tokens refine existing data columns; they never establish a table. */
function namedRole(text:string,accountKind:AccountKind):ColumnRole|undefined {
  if(/记账日期|交易日期/.test(text))return 'date';
  if(/交易摘要|摘要|对手信息/.test(text))return 'description';
  if(/联机余额|余额/.test(text))return 'balance';
  if(/交易金额/.test(text))return 'amount';
  if(/货币|币种/.test(text))return 'ignore';
  const words=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\([^)]*\)/g,' ').replace(/[^a-z]+/g,' ').trim();
  if(/\b(?:date|dt)\b/.test(words))return dateHeaderRole(words,accountKind) ?? 'date';
  if(/\b(reference|ref)\b/.test(words))return 'reference';
  if(/\b(?:balance|solde)\b/.test(words))return 'balance';
  if(/\b(withdrawals?|debits?|payments?|cheques?)\b|\b(paid|money) out\b/.test(words))return 'debit';
  if(/\b(deposits?|depots?|credits?)\b|\b(paid|money) in\b/.test(words))return 'credit';
  if(/\bamount\b/.test(words))return 'amount';
  if(/\bcurrency\b/.test(words))return 'ignore';
  if(/\b(description|summary|counterparty|text|details|particulars|narrative|transaction)\b/.test(words))return 'description';
  return undefined;
}
export function headerRoles(line:Line,accountKind:AccountKind='unknown'):{role:ColumnRole;cell:Cell}[] {
  return line.cells.flatMap(cell=>{
    const role=namedRole(cell.str,accountKind);
    return role ? [{role,cell}] : [];
  });
}
export function isHeader(line:Line,accountKind:AccountKind='unknown'):boolean {
  const roles=headerRoles(line,accountKind);
  return !line.cells.some(c=>isDate(c.str)||isMoney(c.str)) && roles.some(c=>c.role==='date') && roles.some(c=>moneyRoles.includes(c.role));
}
export const moneyRoles:readonly ColumnRole[]=['debit','credit','amount','balance'];
export interface Header {start:number;end:number;line:Line}
function combineHeaders(lines:readonly Line[],columns?:readonly Column[]):Line {
  const cells:Cell[]=[];
  for(const line of lines)for(const cell of line.cells) {
    const col=columns && columnFor(cell,columns);
    const previous=cells.find(c=>Math.abs(c.y-cell.y)>Math.min(c.h,cell.h)*.3 && (columns ? columnFor(c,columns)===col && Math.abs(c.x-cell.x)<Math.max(c.w,cell.w)+cell.h : Math.abs(c.x-cell.x)<=Math.max(c.h,cell.h)*1.5));
    if(previous) {
      previous.str+=' '+cell.str;
      const right=Math.max(previous.x+previous.w,cell.x+cell.w);
      previous.x=Math.min(previous.x,cell.x);previous.w=right-previous.x;
    } else cells.push({...cell});
  }
  cells.sort((a,b)=>a.x-b.x);
  return {...lines[0]!,cells,text:cells.map(c=>c.str).join(' ')};
}
// Vocabulary-only helpers remain useful for diagnostics, never region detection.
export function findHeaders(lines:readonly Line[]):Header[] {
  const result:Header[]=[];
  for(let i=0;i<lines.length;i++)if(isHeader(lines[i]!))result.push({start:i,end:i+1,line:lines[i]!});
  return result;
}
export function findHeader(lines:readonly Line[]):number {return findHeaders(lines)[0]?.start ?? -1;}
/** Cluster right edges, using a font-relative tolerance independent of page origin. */
export function rightEdgeClusters(cells:readonly Cell[]):{edge:number;cells:Cell[]}[] {
  const result:{edge:number;cells:Cell[]}[]=[];
  for(const cell of cells.slice().sort((a,b)=>a.x+a.w-b.x-b.w)) {
    const edge=cell.x+cell.w,last=result.at(-1);
    if(last && Math.abs(edge-last.edge)<=cell.h*.8) {last.cells.push(cell);last.edge+=(edge-last.edge)/last.cells.length;}
    else result.push({edge,cells:[cell]});
  }
  return result;
}
interface Anchor {role:ColumnRole;cells:Cell[];x:number;edge:number;leftEdge?:number}
function leftClusters(cells:readonly Cell[]):Cell[][] {
  const result:Cell[][]=[];
  for(const cell of cells.slice().sort((a,b)=>a.x-b.x)) {
    const last=result.at(-1);
    if(last && Math.abs(cell.x-last[0]!.x)<=cell.h*1.2)last.push(cell);else result.push([cell]);
  }
  return result;
}
/** Only structural header geometry is used here, including after word ablation. */
export function regionHeaders(lines:readonly Line[],region:Region,columns:readonly Column[]):Header[] {
  const first=columns[0]!,numeric=columns.find(c=>moneyRoles.includes(c.role));
  if(!first || !numeric)return [];
  const eligible=(line:Line)=>line.cells.length>0 && line.cells.every(c=>!isDate(c.str)&&!isMoney(c.str) && c.x>=region.candidates[0]!.date.x-line.h && c.x<=columns.at(-1)!.rightEdge+line.h);
  const full=(line:Line)=>eligible(line) && line.cells.some(c=>c.x<first.xMax) && line.cells.some(c=>c.x+c.w/2>=numeric.xMin);
  const headers:Header[]=[];
  // Above the first row, pass only nearby section titles and boundary balances.
  let above=region.start-1;
  while(above>=0 && lines[above]!.y-lines[region.start]!.y<=lines[region.start]!.h*10) {
    if(full(lines[above]!))break;
    if(!boundaryBalance(lines[above]!,detectDecimal(lines[above]!.cells.map(c=>c.str))) && !eligible(lines[above]!))break;
    above--;
  }
  const positions=[...(above>=0 && full(lines[above]!) ? [above] : []),...Array.from({length:region.end-region.start},(_,i)=>region.start+i).filter(i=>full(lines[i]!))];
  for(const index of positions) {
    if(headers.some(h=>index>=h.start && index<h.end))continue;
    let start=index,end=index+1;
    const fragment=(line:Line)=>eligible(line) && !sectionSign(line.text) && line.cells.every(c=>{
      const col=columnFor(c,columns);
      return col && c.x>=col.xMin-line.h && c.x+c.w<=col.xMax+line.h && c.w<=col.xMax-col.xMin;
    });
    while(start>0 && end-start<6 && lines[start-1]!.y-lines[start]!.y<=lines[start]!.h*2 && fragment(lines[start-1]!))start--;
    while(end<lines.length && end-start<6 && lines[end-1]!.y-lines[end]!.y<=lines[end]!.h*2 && fragment(lines[end]!))end++;
    headers.push({start,end,line:combineHeaders(lines.slice(start,end),columns)});
  }
  return headers;
}
export interface RegionColumns {columns:Column[];headers:Header[];directionConfirmed:boolean}
/** Data provides dates, reference strings, text and money lanes before headers. */
export function columnsFromRegion(lines:readonly Line[],region:Region,width:number,requestedDateOrder:DateOrder='auto',periodText=lines.map(l=>l.text).join('\n'),accountKind:AccountKind=detectAccountKind(lines).accountKind,namedHeaders?:Header[]):RegionColumns {
  const body=lines.slice(region.start,region.end).filter(l=>!outsideAmountLine(l,region.rightEdges) && !boundaryBalance(l,detectDecimal(l.cells.map(c=>c.str))) && !/^totals?\b/i.test(l.text) && !(l.cells.length>1 && l.cells[0]!.x<=region.candidates[0]!.date.x+l.h && l.cells.every(c=>!isDate(c.str)&&!isMoney(c.str))));
  const dated=region.candidates.map(c=>lines[c.start]!);
  const dateCells=dated.flatMap((l,index)=>{
    return l.cells.filter((c,i)=>isDate(c.str) && (i===0 || /[/A-Za-z]|\d{4}-|\d+\.\d+\.\d+/.test(c.str) || c.x<region.candidates[index]!.textX)).slice(0,2);
  });
  const dateGroups=leftClusters(dateCells);
  const dateRight=Math.max(...dateCells.map(c=>c.x+c.w));
  const money=moneyLanes(body.flatMap(l=>l.cells.filter(c=>c.x>dateRight && isMoney(c.str))));
  if(!money.length)return {columns:[],headers:[],directionConfirmed:false};
  const moneyLeft=Math.min(...money.flatMap(m=>m.cells.map(c=>c.x)));
  const lastMoneyRight=Math.max(...money.flatMap(m=>m.cells.map(c=>c.x+c.w)));
  const texts=leftClusters(body.flatMap(l=>l.cells.filter(c=>c.x>dateGroups[0]![0]!.x+dateGroups[0]![0]!.w && (c.x+c.w<=moneyLeft || c.x>=lastMoneyRight && dated.includes(l)) && !isMoney(c.str) && !dateCells.includes(c))));
  const anchors:Anchor[]=dateGroups.map((cells,i)=>({role:i ? 'secondaryDate' : 'date',cells,x:Math.min(...cells.map(c=>c.x)),edge:Math.max(...cells.map(c=>c.x+c.w))}));
  for(const cells of texts)anchors.push({role:cells.every(c=>c.str.trim()===cells[0]!.str.trim() && currencies.has(c.str.trim())) ? 'ignore' : cells.every(c=>/^\d{4,}$/.test(c.str.trim())) ? 'reference' : 'description',cells,x:Math.min(...cells.map(c=>c.x)),edge:Math.max(...cells.map(c=>c.x+c.w))});
  const decimal=detectDecimal(money.flatMap(m=>m.cells.map(c=>c.str)));
  const lanes=new Map(money.flatMap((m,i)=>m.cells.map(c=>[c,i] as const)));
  const lane=(cell:Cell)=>lanes.get(cell)!;
  const entries=body.map(l=>l.cells.filter(c=>lanes.has(c))).filter(c=>c.length);
  const last=money.length-1;
  const coexists=entries.some(cells=>cells.some(c=>lane(c)===last) && cells.some(c=>lane(c)!==last));
  const exclusive=entries.every(cells=>cells.filter(c=>lane(c)!==last).length<=1);
  // Try both display orders. Signed movements, unsigned magnitudes, and the
  // two orientations of exclusive lanes are independent arithmetic evidence.
  let proofs=0,comparisons=0,normal=0,swapped=0,consistentSigned=false;
  for(const reverse of [false,true]) {
    let previous:number|undefined,net=0,magnitude=0,directional=0;
    let signedProofs=0,transitions=0;
    for(const cells of reverse ? entries.slice().reverse() : entries) {
      for(const cell of cells.filter(c=>lane(c)!==last)) {
        const amount=parseMoney(cell.str,decimal)?.value;
        if(amount===undefined)continue;
        net+=amount;magnitude+=Math.abs(amount);
        directional+=(lane(cell)===0 ? -1 : 1)*Math.abs(amount);
      }
      const balance=cells.find(c=>lane(c)===last);
      const value=balance && parseMoney(balance.str,decimal)?.value;
      if(value!==undefined) {
        if(previous!==undefined) {
          const delta=value-previous;
          transitions++;if(delta===net)signedProofs++;
          comparisons++;
          if(delta===directional)normal++;
          if(delta===-directional)swapped++;
          if(Math.abs(delta)===magnitude || delta===net || exclusive && Math.abs(delta)===Math.abs(directional))proofs++;
        }
        previous=value;net=0;magnitude=0;directional=0;
      }
    }
    consistentSigned ||= transitions>0 && signedProofs===transitions;
  }
  // A lone co-occurring pair cannot yet prove a running balance. Preserve that
  // geometry provisionally; arithmetic checks still expose insufficient proof.
  const hasBalance=money.length>1 && coexists && (proofs>0 || comparisons===0);
  const movements=money.length-(hasBalance ? 1 : 0);
  const signedWins=hasBalance && movements===1 && consistentSigned && money[0]!.cells.some(c=>(parseMoney(c.str,decimal)?.value ?? 0)<0) && money[0]!.cells.some(c=>(parseMoney(c.str,decimal)?.value ?? -1)>=0);
  let directionConfirmed=movements===1;
  const debitLane=hasBalance && swapped>normal ? 1 : 0;
  if(movements===2 && hasBalance)directionConfirmed=normal!==swapped;
  money.forEach((m,i)=>anchors.push({role:hasBalance && i===last ? 'balance' : movements===1 ? 'amount' : i===debitLane ? 'debit' : 'credit',cells:m.cells,x:Math.min(...m.cells.map(c=>c.x)),edge:m.edge,...m.alignment==='left' ? {leftEdge:m.left} : {}}));
  anchors.sort((a,b)=>a.x-b.x);
  const columns:Column[]=anchors.map((a,i)=>({role:a.role,xMin:i===0 ? 0 : (anchors[i-1]!.edge+a.x)/2,xMax:i===anchors.length-1 ? width : (a.edge+anchors[i+1]!.x)/2,rightEdge:a.edge,...a.leftEdge!==undefined ? {leftEdge:a.leftEdge} : {},source:'inferred'}));
  const headers=namedHeaders ?? regionHeaders(lines,region,columns);
  for(const header of headers)for(const cell of header.line.cells) {
    const role=namedRole(cell.str,accountKind);
    const numeric=columns.filter(c=>moneyRoles.includes(c.role));
    const col=role && moneyRoles.includes(role) ? numeric.reduce((a,b)=>Math.abs(cell.x+cell.w-a.rightEdge)<=Math.abs(cell.x+cell.w-b.rightEdge) ? a : b) : columnFor(cell,columns);
    if(!col || !role || moneyRoles.includes(role) && Math.abs(cell.x+cell.w-col.rightEdge)>Math.max(cell.h*2,cell.w*.6))continue;
    // Text stays text unless a reference is named.
    if(moneyRoles.includes(col.role) && moneyRoles.includes(role)) {
      if(signedWins && col.role==='amount')continue;
      if(col.role==='balance' && role!=='balance')continue;
      if(role==='balance' && col.role!=='balance')continue;
      if(movements===2 && (role==='debit'||role==='credit')) {
        const other=columns.find(c=>c!==col && moneyRoles.includes(c.role) && c.role!=='balance');
        if(other) {other.role=role==='debit' ? 'credit' : 'debit';other.source='header';}
      }
      col.role=role;col.source='header';
      if(role==='debit'||role==='credit')directionConfirmed=true;
    } else if(col.role==='description' && role==='reference') {col.role=role;col.source='header';}
  }
  const dateColumns=columns.filter(c=>c.role==='date'||c.role==='secondaryDate');
  if(dateColumns.length===2) {
    const rawPairs=dated.map(line=>dateGroups.map(group=>line.cells.find(c=>group.includes(c))?.str ?? ''));
    const raws=rawPairs.flat(),order=detectDateOrder(raws,requestedDateOrder,periodText);
    const dates=resolveDates(raws,periodText,order);
    const pairs=rawPairs.map((_,i)=>[dates[i*2],dates[i*2+1]]);
    // Deposits use the first lane without usable headers. Cards (and unknown
    // accounts) use the never-later lane; ties or contradictory rows keep lane 1.
    let primary=accountKind!=='deposit' && pairs.every(([a,b])=>a && b && b<=a) && pairs.some(([a,b])=>a && b && b<a) ? 1 : 0;
    const votes=new Map<Column,'date'|'secondaryDate'>();
    for(const header of headers)for(const cell of header.line.cells) {
      const col=columnFor(cell,columns),role=dateHeaderRole(cell.str,accountKind);
      if(col && dateColumns.includes(col) && role)votes.set(col,role);
    }
    const named=dateColumns.map((col,i)=>({col,i,role:votes.get(col)}));
    const explicit=named.filter(c=>c.role==='date'),secondary=named.filter(c=>c.role==='secondaryDate');
    if(explicit.length===1)primary=explicit[0]!.i;
    else if(secondary.length===1)primary=1-secondary[0]!.i;
    dateColumns.forEach((col,i)=>{col.role=i===primary ? 'date' : 'secondaryDate';if(votes.size)col.source='header';});
  }
  return {columns,headers,directionConfirmed};
}
export function detectColumns(lines:readonly Line[],width:number,accountKind:AccountKind=detectAccountKind(lines).accountKind):{columns:Column[];headerIndex:number} {
  const region=findRegions(lines)[0];
  if(!region)return {columns:[],headerIndex:-1};
  const result=columnsFromRegion(lines,region,width,'auto',undefined,accountKind);
  return {columns:result.columns,headerIndex:result.headers[0]?.end ? result.headers[0]!.end-1 : -1};
}
export function columnFor(cell: Cell, columns: readonly Column[]): Column | undefined {
  // Manual boundaries are authoritative, including ignored numeric fields.
  if (columns.some(column => column.source === 'manual')) return columns.find(column => cell.x+cell.w/2 >= column.xMin && cell.x+cell.w/2 < column.xMax);
  const numeric = columns.filter(c => moneyRoles.includes(c.role));
  const firstNumeric = numeric[0];
  if (isMoney(cell.str) && firstNumeric && cell.x+cell.w/2 >= firstNumeric.xMin) {
    const distance=(c:Column)=>c.leftEdge===undefined ? Math.abs(cell.x+cell.w-c.rightEdge) : Math.abs(cell.x-c.leftEdge);
    return numeric.reduce((a,b) => distance(a)<=distance(b) ? a : b);
  }
  const center = cell.x+cell.w/2;
  return columns.find(c => center >= c.xMin && center < c.xMax);
}
