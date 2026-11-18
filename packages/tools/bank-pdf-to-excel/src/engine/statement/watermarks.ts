import { isDate, leadingDate } from './dates.js';
import { isMoney } from './amounts.js';
import type { TextItem, TextPage } from './types.js';

const size = (item:TextItem) => item.fontSize ?? item.h;
const angleDistance = (a:number,b:number) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const median = (values:number[]) => values.sort((a,b)=>a-b)[Math.floor(values.length/2)] ?? 0;

/** Work on original text runs, before baseline grouping can absorb an overlay.
 * Dated rows establish body size and column edges; repetition alone proves nothing.
 * Coordinates and angles are relative to the document's predominant baseline. */
export function withoutWatermarks(pages:readonly TextPage[]):TextPage[] {
  const orientations=new Map<number,number>();
  for(const page of pages)for(const item of page.items) {
    const bucket=Math.round((item.rotation ?? 0)*180/Math.PI/5);
    orientations.set(bucket,(orientations.get(bucket) ?? 0)+1);
  }
  const orientation=[...orientations].sort((a,b)=>b[1]-a[1])[0]?.[0] ?? 0;
  const angled=(item:TextItem)=>angleDistance(item.rotation ?? 0,orientation*5*Math.PI/180)>5*Math.PI/180;
  const repeats=new Map<string,{page:number;item:TextItem}[]>();
  pages.forEach((page,p)=>page.items.forEach(item=>{
    const key=item.str.trim().replace(/\s+/g,' '),items=repeats.get(key) ?? [];
    items.push({page:p,item});repeats.set(key,items);
  }));
  const evidence=pages.map(page=>{
    const horizontal=page.items.filter(item=>!angled(item));
    // Index raw baselines without merging text or building parser lines.
    const baselines=new Map<number,TextItem[]>();
    for(const item of horizontal) {
      const key=Math.round(item.y),band=baselines.get(key) ?? [];
      band.push(item);baselines.set(key,band);
    }
    const rows=[...baselines.values()].filter(items=>items.some(item=>isDate(item.str)||leadingDate(item.str)) && items.some(item=>isMoney(item.str)));
    return {horizontal,rows};
  });
  return pages.map((page,p)=>{
    const {horizontal,rows}=evidence[p]!;
    const body=rows.flat(),bodySize=median(body.map(size));
    if(!bodySize)return {...page,items:horizontal};
    const top=Math.max(...body.map(item=>item.y+item.h)),bottom=Math.min(...body.map(item=>item.y));
    const left=Math.min(...body.map(item=>item.x)),right=Math.max(...body.map(item=>item.x+item.w));
    // A column edge must be supported by more than one dated row.
    const pooled=evidence.flatMap((entry,index)=>pages[index]!.width===page.width ? entry.rows : []);
    const aligned=(item:TextItem)=>pooled.filter(row=>row.some(cell=>
      (Math.abs(cell.x-item.x)<=bodySize*.6 || Math.abs(cell.x+cell.w-item.x-item.w)<=bodySize*.6))).length>=2;
    return {...page,items:page.items.filter(item=>{
      const column=aligned(item);
      const copies=repeats.get(item.str.trim().replace(/\s+/g,' ')) ?? [];
      // Never discard an ordinary row value because its words repeat, or it is large.
      if(!angled(item) && column && copies.length===1)return true;
      if(angled(item))return false;
      const overlaps=item.y+item.h>=bottom && item.y<=top && item.x+item.w>=left && item.x<=right;
      if(!overlaps)return true;
      if(size(item)>bodySize*2)return false;
      if(column || pages.length<2)return true;
      const samePosition=new Set(copies.filter(copy=>Math.abs(copy.item.x-item.x)<=1.5 && Math.abs(copy.item.y-item.y)<=1.5 &&
        Math.abs(size(copy.item)-size(item))<=1).map(copy=>copy.page));
      return samePosition.size!==pages.length || !samePosition.has(p);
    })};
  });
}
