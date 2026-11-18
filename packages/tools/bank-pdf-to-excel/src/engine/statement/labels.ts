import { isDate } from './dates.js';
import { isMoney, parseMoney } from './amounts.js';
import type { DecimalConvention, Line } from './types.js';

export type SectionSign = 'credit' | 'debit';
const moneySuffix=/\s+([($€£¥₹+\-]*\s*\d[\d,. ]*[.,]\d{2}\s*(?:CR|DR|[-+)])?)\s*$/i;
/** Called only on section headings, never on transaction descriptions. */
export function sectionSign(title: string, accountKind?: 'card' | 'deposit' | 'unknown'): SectionSign | null {
  // Credit/debit describes the instrument in "credit card purchases", rather
  // than the direction of the section's transactions.
  if(/\d|[$€£]/.test(title))return null;
  const direction=title.replace(/\b(?:credit|debit)\s+cards?\b/gi,'card');
  const credit = (accountKind==='card' && /\bpayments?\b/i.test(direction)) || /\b(?:deposits?|additions?|credits?|payments?\s+received)\b/i.test(direction);
  const debit = (accountKind==='card' && /\binterest\b/i.test(direction)) || /\b(?:withdrawals?|subtractions?|debits?|checks?|cheques?|fees?|purchases?)\b/i.test(direction);
  return credit === debit ? null : credit ? 'credit' : 'debit';
}
export function balanceKind(text: string): 'opening' | 'closing' | null {
  const label=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]+/g,' ').trim();
  // Transaction actions qualify a narrative, rather than a printed boundary.
  if(/\b(?:fee|adjustment|transfer|payment)\b/.test(label))return null;
  // Retain the conventional balance-less forward labels as well.
  if(/\bsolde\b/.test(label)) {
    if(/\bouverture\b/.test(label))return 'opening';
    if(/\bfermeture\b/.test(label))return 'closing';
  }
  if(!/\bbalance\b/.test(label) && !/^(?:brought|carried) forward(?: on | as of |$)/.test(label))return null;
  const opening=/\b(?:start|starting|begin|beginning|opening|previous|prior|brought)\b|\blast statement\b/.test(label);
  const closing=/\b(?:end|ending|closing|new|carried|current)\b|\bthis statement\b/.test(label);
  return opening===closing ? null : opening ? 'opening' : 'closing';
}
/** Handle both separate PDF cells and a label/date/currency rendered as one cell. */
export function boundaryBalances(line: Line, convention: DecimalConvention): {kind:'opening'|'closing';value:number}[] {
  // Summary grids may print several independent label/amount pairs on a line.
  const result:{kind:'opening'|'closing';value:number}[]=[];
  let label='',active=-1;
  for(const cell of line.cells.filter(c=>!isDate(c.str))) {
    const cellText=cell.str.replace(/^=\s*/,'');
    const inline=moneySuffix.exec(cellText);
    const raw=isMoney(cellText) ? cellText : inline?.[1];
    if(!raw)active=-1;
    label=[label,raw ? inline ? cell.str.slice(0,inline.index) : '' : cell.str].filter(Boolean).join(' ');
    if(!raw)continue;
    const kind=balanceKind(label),value=parseMoney(raw,convention)?.value;
    if(kind && value!==undefined) {result.push({kind,value});active=result.length-1;}
    else if(active>=0 && value!==undefined)result[active]!.value=value;
    label='';
  }
  return result;
}
export function boundaryBalance(line: Line, convention: DecimalConvention): {kind:'opening'|'closing';value:number} | null {
  return boundaryBalances(line,convention)[0] ?? null;
}
export function sectionTotal(line: Line, convention: DecimalConvention, sign: SectionSign | null): number | null {
  if(!/^totals?\b/i.test(line.text) || (line.text.match(/\btotals?\b/gi)?.length ?? 0)>1)return null;
  const raw=line.cells.filter(c=>isMoney(c.str)).at(-1)?.str ?? moneySuffix.exec(line.text)?.[1];
  const amount=raw ? parseMoney(raw,convention) : null;
  if(!amount)return null;
  const direction=sign ?? sectionSign(line.text);
  return direction==='debit' ? -Math.abs(amount.value) : direction==='credit' ? Math.abs(amount.value) : amount.value;
}

/** Printed directional summaries are independent evidence, never inferred from rows. */
export function movementTotals(lines:readonly Line[],convention:DecimalConvention):{debit:number;credit:number}|undefined {
  const found={debit:new Set<number>(),credit:new Set<number>()};
  const direction=(text:string):SectionSign|null=>{
    const label=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]+/g,' ').trim();
    if(!/^(?:total|totals|totaal)\b/.test(label))return null;
    const credit=/\b(?:incoming|credits?|deposits?|bij|ontvangen|entrees)\b|\bmoney in\b/.test(label);
    const debit=/\b(?:outgoing|debits?|withdrawals?|af|uitgaand|sorties)\b|\bmoney out\b/.test(label);
    return credit===debit ? null : credit ? 'credit' : 'debit';
  };
  for(const line of lines) {
    let label='';
    for(const cell of line.cells) {
      const inline=/^(.*?)\s*([($€£¥₹+\-]*\s*\d[\d,. ]*[.,]\d{2}\s*(?:CR|DR|[-+)])?\s*(?:€|£|\$|EUR|USD|GBP|CAD)?)\s*$/i.exec(cell.str);
      const raw=isMoney(cell.str) ? cell.str : inline?.[2];
      label=[label,raw ? inline?.[1] ?? '' : cell.str].filter(Boolean).join(' ');
      if(!raw)continue;
      const sign=direction(label),value=parseMoney(raw,convention)?.value;
      if(sign && value!==undefined)found[sign].add(Math.abs(value));
      label='';
    }
  }
  // Conflicting or incomplete summaries provide no whole-statement proof.
  return found.debit.size===1 && found.credit.size===1 ? {debit:[...found.debit][0]!,credit:[...found.credit][0]!} : undefined;
}
