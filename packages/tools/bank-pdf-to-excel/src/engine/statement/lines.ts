import { isDate, leadingDate } from './dates.js';
import { isMoney } from './amounts.js';
import type { Line, TextItem } from './types.js';

/** Sort once, then scan a bounded baseline neighbourhood: O(n log n). */
export function groupLines(items: readonly TextItem[]): Line[] {
  const sorted = items.filter(i => i.str.trim()).slice().sort((a, b) => b.y - a.y || a.x - b.x);
  const bands: { y: number; h: number; items: TextItem[] }[] = [];
  for (const item of sorted) {
    const last = bands[bands.length - 1];
    if (last && Math.abs(last.y - item.y) <= Math.max(1, Math.min(last.h, item.h) * .2)) {
      last.items.push(item); last.h = Math.max(last.h, item.h);
    } else bands.push({ y: item.y, h: item.h, items: [item] });
  }
  return bands.map(band => {
    const cells: TextItem[] = [];
    for (const item of band.items.sort((a, b) => a.x - b.x)) {
      const previous = cells[cells.length - 1];
      const gap = previous ? item.x - previous.x - previous.w : Infinity;
      if (previous && gap >= -1 && Math.max(previous.h,item.h)<=Math.min(previous.h,item.h)*1.5 && gap <= Math.max(2, Math.min(previous.h, item.h) * .65)) {
        const separator = gap > Math.min(previous.h, item.h) * .12 ? ' ' : '';
        previous.str += separator + item.str;
        previous.w = Math.max(previous.x + previous.w, item.x + item.w) - previous.x;
        previous.h = Math.max(previous.h, item.h);
      } else cells.push({ ...item });
    }
    // Some statements print date and narrative in the same PDF text run.
    const first=cells[0], prefix=first && !isDate(first.str) && cells.some(c=>isMoney(c.str)) ? leadingDate(first.str) : null;
    if(first && prefix && !/^(?:to|through|until|[-–—])(?:\s|$)/i.test(first.str.slice(prefix.length).trimStart())) {
      const rest=first.str.slice(prefix.length).trimStart();
      const offset=first.w*(first.str.length-rest.length)/first.str.length;
      cells.splice(0,1,{...first,str:prefix,w:first.w*prefix.length/first.str.length},{...first,str:rest,x:first.x+offset,w:first.w-offset});
    }
    return { y: band.y, h: band.h, cells, text: cells.map(c => c.str).join(' ') };
  });
}
