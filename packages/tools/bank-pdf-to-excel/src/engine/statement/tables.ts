import { isMoney } from './amounts.js';
import type { Line } from './types.js';

/** Explicit account headings distinguish tables even when their columns match.
 * Keep identifiers local; row metadata uses an opaque group ID instead. */
export function accountHeading(line:Line):string|null {
  if(line.cells.some(c=>isMoney(c.str)))return null;
  const text=line.text.replace(/\s*\(continued\)\s*$/i,'').trim();
  const typed=/^(?:[A-Z]{2,3}\s+)?(?:current|savings|checking|deposit|card|personal|business)\s+account\b/i.test(text)
    && (/\d/.test(text) || /\baccount\s*$/i.test(text));
  const numbered=/^account\s*(?:(?:name|type|number|no\.?|ending in)\s*)?[:#–—-]?\s*\d/i.test(text);
  const translated=/^(?:[A-Z]{2,3}\s+)?(?:compte\s+(?:courant|epargne)|(?:spaar|betaal)rekening)\b/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
  return typed || numbered || translated ? text : null;
}
