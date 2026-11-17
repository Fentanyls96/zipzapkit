import { isMoney } from './amounts.js';
import type { Line } from './types.js';

/** Explicit account headings distinguish tables even when their columns match.
 * Keep identifiers local; row metadata uses an opaque group ID instead. */
export function accountHeading(line:Line):string|null {
  if(line.cells.some(c=>isMoney(c.str)))return null;
  const text=line.text.replace(/\s*\(continued\)\s*$/i,'').trim();
  return /^(?:[A-Z]{2,3}\s+)?(?:current|savings|checking|deposit|card)\s+account\b/i.test(text) && /\d/.test(text) ? text : null;
}
