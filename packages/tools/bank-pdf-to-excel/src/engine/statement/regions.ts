import { accountHeading } from './tables.js';
import { isDate } from './dates.js';
import { isMoney, detectDecimal } from './amounts.js';
import { boundaryBalance } from './labels.js';
import type { Cell, Line } from './types.js';

export interface Candidate { start:number; end:number; date:Cell; money:Cell[]; textX:number }
export interface Region { start:number; end:number; candidates:Candidate[]; rightEdges:number[] }
const textOnly = (line:Line) => !line.cells.some(c=>isDate(c.str) || isMoney(c.str));
/** A numeric lane may be aligned on either edge. Prefer the alignment that
 * explains all cells with fewer lanes; width changes are not new columns. */
export function moneyLanes(cells:readonly Cell[]):{cells:Cell[];edge:number;left:number;alignment:'left'|'right'}[] {
  function cluster(alignment:'left'|'right') {
    const position=(c:Cell)=>c.x+(alignment==='right' ? c.w : 0);
    const groups:Cell[][]=[];
    for(const cell of cells.slice().sort((a,b)=>position(a)-position(b))) {
      const last=groups.at(-1);
      if(last && Math.abs(position(cell)-position(last[0]!))<=cell.h*.8)last.push(cell);
      else groups.push([cell]);
    }
    return groups.map(group=>({cells:group,edge:group.reduce((sum,c)=>sum+c.x+c.w,0)/group.length,left:Math.min(...group.map(c=>c.x)),alignment}));
  }
  const right=cluster('right'),left=cluster('left');
  return left.length<right.length ? left : right;
}
/** An undated label with money away from the observed lanes is summary text. */
export function outsideAmountLine(line:Line,rightEdges:readonly number[]):boolean {
  const money=line.cells.filter(c=>isMoney(c.str));
  return !line.cells.some(c=>isDate(c.str)) && money.length===1 && line.cells.some(c=>!isMoney(c.str))
    && rightEdges.every(edge=>Math.abs(edge-money[0]!.x-money[0]!.w)>money[0]!.h*.8);
}
/** Dates anchor the search. Undated summary amounts can never seed a region. */
export function findRegions(lines:readonly Line[]):Region[] {
  const boundary=(line:Line)=>boundaryBalance(line,detectDecimal(line.cells.map(c=>c.str)));
  const candidates:Candidate[]=[];
  for(let i=0;i<lines.length;i++) {
    const line=lines[i]!,date=line.cells[0];
    if(!date || !isDate(date.str) || boundary(line))continue;
    // A date must precede the narrative and amounts, rather than occur in it.
    const rest=line.cells.slice(1);
    let text=rest.find(c=>!isDate(c.str) && !isMoney(c.str));
    let end=i,money=text ? rest.filter(c=>c.x>=text!.x && isMoney(c.str)) : [];
    while(!money.length && end+1<lines.length) {
      const next=lines[end+1]!;
      if(lines[end]!.y-next.y>Math.max(line.h,next.h)*4 || isDate(next.cells[0]?.str ?? '') || boundary(next) || /^totals?\b/i.test(next.text))break;
      const narrative=next.cells.find(c=>!isDate(c.str)&&!isMoney(c.str));
      text ??= narrative;
      if(!text)break;
      // Continuations stay to the right of the date; a section/header does not.
      if(next.cells.some(c=>c.x<text!.x-line.h))break;
      end++;money=next.cells.filter(c=>c.x>=text!.x && isMoney(c.str));
    }
    if(text && money.length)candidates.push({start:i,end,date,money,textX:text.x});
  }
  const regions:Region[]=[];
  for(const candidate of candidates) {
    const previous=regions.at(-1),anchor=previous?.candidates[0];
    const tolerance=candidate.date.h*1.5;
    const lanes=moneyLanes([...(previous?.candidates.flatMap(c=>c.money) ?? []),...candidate.money]);
    const edges=lanes.map(lane=>lane.edge);
    // Allow exclusive movement lanes, but require a bounded, repeated set of
    // money edges. A changed layout starts another independent region.
    const newAccount=previous && lines.slice(previous.end,candidate.start).some(line=>accountHeading(line));
    const compatible=!newAccount && edges.length<=3 && anchor && Math.abs(anchor.date.x-candidate.date.x)<=tolerance && Math.abs(anchor.textX-candidate.textX)<=tolerance;
    if(previous && compatible) {previous.candidates.push(candidate);previous.end=candidate.end+1;previous.rightEdges=edges;}
    else regions.push({start:candidate.start,end:candidate.end+1,candidates:[candidate],rightEdges:candidate.money.map(c=>c.x+c.w)});
  }
  // Include intervening date-less entries and trailing wrapped narrative, totals
  // and boundary balances, but stop at another layout, metadata, or a large gap.
  for(let r=0;r<regions.length;r++) {
    const region=regions[r]!,limit=regions[r+1]?.start ?? lines.length;
    const left=region.candidates[0]!.date.x,h=region.candidates[0]!.date.h;
    while(region.end<limit) {
      const next=lines[region.end]!,before=lines[region.end-1]!;
      if(accountHeading(next) || before.y-next.y>h*4 || next.cells.some(c=>c.x<left-h) || /^(?:page\s+\d|annual\b)/i.test(next.text))break;
      if(textOnly(next) && next.cells[0] && next.cells[0].x<=left+h)break;
      region.end++;
    }
  }
  return regions;
}
