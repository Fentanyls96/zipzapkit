import type { DateOrder } from './types.js';

// Month aliases are shared across detection, periods and row resolution.
const monthNames = [
  ['jan','january','januari','janv','janvier'], ['feb','february','februari','fev','fevr','fevrier'],
  ['mar','march','mrt','maart','mars'], ['apr','april','avr','avril'], ['may','mei','mai'],
  ['jun','june','juni','juin'], ['jul','july','juli','juil','juillet'], ['aug','august','augustus','aout'],
  ['sep','sept','september','septembre'], ['oct','october','okt','oktober','octobre'],
  ['nov','november','novembre'], ['dec','december','decembre'],
];
const normalize = (text:string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const monthPattern = `(?:${monthNames.flat().sort((a,b)=>b.length-a.length).join('|')})\\.?`;
const datePattern = `(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[/.]\\d{1,2}(?:[/.](?:\\d{4}|\\d{2}))?|\\d{1,2}\\s+${monthPattern}(?:\\s+(?:\\d{4}|\\d{2}))?|${monthPattern}\\s+\\d{1,2}(?:,?\\s+(?:\\d{4}|\\d{2}))?)`;
interface Parts { year: number | null; month: number; day: number }
function year(raw: string | undefined): number | null { return raw ? +raw + (raw.length === 2 ? 2000 : 0) : null; }
function month(raw: string): number { return monthNames.findIndex(names => names.includes(normalize(raw).replace(/\.$/,''))) + 1; }
function parts(text: string, order: Exclude<DateOrder,'auto'>): Parts | null {
  const raw = normalize(text.trim());
  if (!new RegExp(`^${datePattern}$`,'i').test(raw)) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (m) return {year:+m[1]!,month:+m[2]!,day:+m[3]!};
  m = /^(\d{1,2})([/.])(\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(raw);
  if (m) {
    const dmy = m[2] === '.' || order === 'dmy';
    return {year:year(m[4]),month:+(dmy ? m[3]! : m[1]!),day:+(dmy ? m[1]! : m[3]!)};
  }
  m = /^(\d{1,2})\s+([a-z]+\.?)(?:\s+(\d{2}|\d{4}))?$/.exec(raw);
  if (m) return {year:year(m[3]),month:month(m[2]!),day:+m[1]!};
  m = /^([a-z]+\.?)\s+(\d{1,2})(?:,?\s+(\d{2}|\d{4}))?$/.exec(raw);
  return m ? {year:year(m[3]),month:month(m[1]!),day:+m[2]!} : null;
}
function valid(p: Parts, y: number): boolean {
  const days = [31,y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  return p.month >= 1 && p.month <= 12 && p.day >= 1 && p.day <= days[p.month-1]!;
}
export function isDate(text: string): boolean {
  return (['mdy','dmy'] as const).some(order => {const p = parts(text,order); return p !== null && valid(p,p.year ?? 2000);});
}
export interface StatementPeriod { start: Parts & {year:number}; end: Parts & {year:number} }
const ordinal = (p: Parts & {year:number}) => p.year * 10000 + p.month * 100 + p.day;
/** Recognise a date range wherever it appears, without needing a heading or bank template. */
export function detectPeriod(text: string, order: Exclude<DateOrder,'auto'>): StatementPeriod | null {
  const range = new RegExp(`\\b(${datePattern})\\s*(?:through|to|until|[-–—])\\s*(${datePattern})(?![\\d/])`,'gi');
  for (const m of normalize(text).matchAll(range)) {
    const a = parts(m[1]!,order), b = parts(m[2]!,order);
    if (!a || !b || (a.year === null && b.year === null)) continue;
    const wraps = a.month * 32 + a.day > b.month * 32 + b.day;
    const start = {...a,year:a.year ?? b.year! - (wraps ? 1 : 0)};
    const end = {...b,year:b.year ?? a.year! + (wraps ? 1 : 0)};
    if (valid(start,start.year) && valid(end,end.year) && ordinal(start) <= ordinal(end)) return {start,end};
  }
  return null;
}
/** Vote using invalid candidates and monotonicity, allowing a year boundary. */
export function detectDateOrder(raws: readonly string[], requested: DateOrder, periodText = ''): Exclude<DateOrder,'auto'> {
  if (requested !== 'auto') return requested;
  function score(order: 'mdy' | 'dmy'): number {
    let invalid = 0, up = 0, down = 0, previous: number | null = null;
    for (const raw of [...raws,...periodText.split('\n').map(s=>s.trim()).filter(isDate)]) {
      const p = parts(raw,order);
      if (!p || !valid(p,p.year ?? 2000)) {invalid++; continue;}
      const next = p.month * 32 + p.day;
      if (previous !== null) {let diff = next-previous; if(diff < -300)diff+=400; if(diff > 300)diff-=400; if(diff>0)up++; if(diff<0)down++;}
      previous = next;
    }
    return invalid * 1000 + Math.min(up,down) + (periodText && !detectPeriod(periodText,order) && detectPeriod(periodText,order === 'mdy' ? 'dmy' : 'mdy') ? 100 : 0);
  }
  return score('dmy') < score('mdy') ? 'dmy' : 'mdy';
}
/** Never borrow a year from the machine clock. Out-of-period partial dates stay unresolved. */
export function resolveDates(raws: readonly string[], text: string, order: Exclude<DateOrder,'auto'>): (string | null)[] {
  const period = detectPeriod(text,order);
  const ps = raws.map(raw => parts(raw,order));
  const statementMatch=new RegExp(`\\bstatement\\s+date\\s*:?\\s*(${datePattern})`,'i').exec(text);
  const datedLines=text.split('\n').map(line=>line.trim());
  // A date printed alone (often repeated in the page header) is stronger
  // statement evidence than a historical date range inside a notice.
  const standalone=datedLines.map(line=>parts(line,order)).filter((p):p is Parts=>p?.year!==null && p!==null);
  const standaloneKeys=[...new Set(standalone.map(p=>`${p.year}-${p.month}-${p.day}`))];
  const asAt=new RegExp(`(?:as at|as of)\\s+(${datePattern})`,'i').exec(normalize(text));
  const statementDate=statementMatch ? parts(statementMatch[1]!,order) : standaloneKeys.length===1 ? standalone[0]! : asAt ? parts(asAt[1]!,order) : null;
  const periodYears = text.split('\n').filter(line => /period|statement|\bfrom\b|download date|balance as of/i.test(line)).flatMap(line => line.match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number);
  const fallbackYears = [...new Set(periodYears.length ? periodYears : ps.flatMap(p => p?.year === null || !p ? [] : [p.year]))];
  return ps.map(p => {
    if (!p) return null;
    let y = p.year;
    if(y===null && statementDate?.year && valid(statementDate,statementDate.year)) {
      y=statementDate.year-(p.month>statementDate.month ? 1 : 0);
    } else if (y === null && period) {
      const candidates = [];
      if (period.end.year-period.start.year <= 2) for(let candidate=period.start.year;candidate<=period.end.year;candidate++) {
        const date = {...p,year:candidate};
        if(valid(date,candidate) && ordinal(date)>=ordinal(period.start) && ordinal(date)<=ordinal(period.end))candidates.push(candidate);
      }
      y = candidates.length === 1 ? candidates[0]! : null;
    } else if (y === null && fallbackYears.length === 1) y = fallbackYears[0]!;
    if (y === null || !valid(p,y)) return null;
    return `${y}-${String(p.month).padStart(2,'0')}-${String(p.day).padStart(2,'0')}`;
  });
}

/** Only used at the leading edge of a transaction line, never inside narrative. */
export function leadingDate(text:string):string|null {
  const match=new RegExp(`^(${datePattern})(?=\\s+\\S)`,'i').exec(normalize(text));
  return match && isDate(match[1]!) ? text.slice(0,match[1]!.length) : null;
}
