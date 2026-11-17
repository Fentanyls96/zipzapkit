import { isDate } from './dates.js';
import { isMoney } from './amounts.js';
import type { Line, StatementTable } from './types.js';

/** Account evidence comes from labels and headings, never merchant descriptions. */
export function detectAccountKind(lines: readonly Line[]): Pick<StatementTable,'accountKind'|'accountKindEvidence'> {
  const labels=lines.filter(line=>!line.cells.some(c=>isDate(c.str))).map(line=>line.cells.filter(c=>!isMoney(c.str)).map(c=>c.str).join(' ').trim());
  const strong=labels.filter(label=>/\b(?:credit\s+limit|minimum\s+payment|payment\s+due|credit\s+card\s+(?:statement|account)|card\s+(?:services|statement|account))\b/i.test(label));
  const previous=labels.find(l=>/^previous balance\b/i.test(l));
  const closing=labels.find(l=>/^new balance\b/i.test(l));
  const payments=labels.find(l=>/^(?:total\s+)?payments?(?:\s+and\s+(?:other\s+)?credits?)?$/i.test(l));
  const purchases=labels.find(l=>/^(?:total\s+)?purchases?(?:\s+and\s+adjustments?)?$/i.test(l));
  const summaryEvidence=previous && closing && payments && purchases ? [previous,closing,payments,purchases] : [];
  if(strong.length || summaryEvidence.length)return {accountKind:'card',accountKindEvidence:[...new Set([...strong,...summaryEvidence])]};
  const deposit=labels.filter(l=>/\b(?:checking|savings|deposit\s+account|share\s+draft)\b/i.test(l));
  if(deposit.length)return {accountKind:'deposit',accountKindEvidence:[...new Set(deposit)]};
  if(lines.some(l=>l.cells.some(c=>isDate(c.str)) && l.cells.filter(c=>isMoney(c.str)).length>=2))return {accountKind:'deposit',accountKindEvidence:['Transaction amounts with running balances']};
  return {accountKind:'unknown',accountKindEvidence:[]};
}
