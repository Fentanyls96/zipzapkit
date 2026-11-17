import type { DecimalConvention } from './types.js';

function clean(text: string): string {
  return text.trim().replace(/[\u00a0\u202f]/g, ' ').replace(/[$€£¥₹]/g, '').replace(/\b(?:USD|EUR|GBP|CAD|AUD|CHF)\b/gi, '').trim();
}
export function isMoney(text: string): boolean {
  const value = clean(text).replace(/\s*(?:CR|DR)\s*$/i, '').trim();
  // Require an entire cell; reference numbers embedded in descriptions are not money.
  return /^(?:\(\s*)?[+\-]?\s*\d[\d,. ]*(?:\s*[\-+])?\s*\)?$/.test(value)
    && /\d[.,]\d{2,4}(?:\s*[-+)]?\s*)$/.test(value);
}
export function detectDecimal(texts: readonly string[]): DecimalConvention {
  let dot = 0, comma = 0;
  for (const text of texts) {
    if (!isMoney(text)) continue;
    const value = clean(text).replace(/(?:CR|DR|[-+()\s])/gi, '');
    const dotAt = value.lastIndexOf('.'), commaAt = value.lastIndexOf(',');
    if (dotAt > commaAt && value.length - dotAt - 1 === 2) dot++;
    if (commaAt > dotAt && value.length - commaAt - 1 === 2) comma++;
  }
  return comma > dot ? 'comma' : 'dot';
}
export interface ParsedMoney { value: number; explicitSign: boolean; marker: 'CR' | 'DR' | null; parenthesized: boolean }
/** Never parseFloat or round money: construct the minor-unit integer as digits. */
export function parseMoney(text: string, convention: DecimalConvention, digits = 2): ParsedMoney | null {
  let value = clean(text);
  const marker = /\b(CR|DR)\s*$/i.exec(value)?.[1]?.toUpperCase() as 'CR' | 'DR' | undefined;
  value = value.replace(/\s*(CR|DR)\s*$/i, '').trim();
  const parenthesized = /^\(.*\)$/.test(value);
  const negative = parenthesized || /^-/.test(value) || /-$/.test(value) || marker === 'DR';
  const explicitSign = parenthesized || /^[+-]/.test(value) || /[-+]$/.test(value) || !!marker;
  value = value.replace(/[()+\-\s]/g, '');
  const decimal = convention === 'dot' ? '.' : ',';
  const thousands = convention === 'dot' ? ',' : '.';
  const parts = value.split(decimal);
  if (parts.length > 2) return null;
  const whole = parts[0] ?? '';
  if (whole.includes(thousands) && !new RegExp(`^\\d{1,3}(?:\\${thousands}\\d{3})+$`).test(whole)) return null;
  const integer = whole.split(thousands).join('');
  const fraction = parts[1] ?? '';
  if (!/^\d+$/.test(integer) || (fraction && !/^\d+$/.test(fraction)) || fraction.length > digits) return null;
  const minor = Number(integer + fraction.padEnd(digits, '0'));
  if (!Number.isSafeInteger(minor)) return null;
  return { value: negative ? -minor : minor, explicitSign, marker: marker ?? null, parenthesized };
}
export function decimalString(value: number | null, digits: number): string {
  if (value === null) return '';
  const str = String(Math.abs(value)).padStart(digits + 1, '0');
  return (value < 0 ? '-' : '') + (digits ? `${str.slice(0, -digits)}.${str.slice(-digits)}` : str);
}
