import type { StatementRow, StatementTable } from './types.js';

export function detectRowOrder(rows: readonly Pick<StatementRow,'date'>[]): StatementTable['rowOrder'] {
  let up = 0, down = 0, previous: string | null = null;
  for (const row of rows) {
    if (!row.date) continue;
    if (previous) { if (row.date > previous) up++; if (row.date < previous) down++; }
    previous = row.date;
  }
  return down > up ? 'reverse' : 'chronological';
}
/** Prefer printed boundary candidates that agree with the chronological ends.
 * Without row balances, a matching opening/closing pair can prove the net sum. */
export function selectBoundaryBalances(table:StatementTable,candidates:readonly {kind:'opening'|'closing';value:number}[]):Pick<StatementTable,'openingBalance'|'closingBalance'> {
  const openings=candidates.filter(c=>c.kind==='opening').map(c=>c.value);
  const closings=candidates.filter(c=>c.kind==='closing').map(c=>c.value);
  let openingBalance=openings[0] ?? null,closingBalance=closings.at(-1) ?? null;
  const ordered=table.rowOrder==='reverse' ? table.rows.slice().reverse() : table.rows;
  const direction=table.accountKind==='card' ? -1 : 1;
  function movement(rows:readonly StatementRow[]) {
    let known=0,magnitude=0;
    for(const row of rows) {
      if(row.debit!==null || row.credit!==null)known+=(row.credit ?? 0)-(row.debit ?? 0);
      else if(row.signSource==='balance' && row.amount!==null)magnitude+=row.amount;
      else return null;
    }
    return {known,magnitude};
  }
  const reconciles=(from:number,to:number,delta:ReturnType<typeof movement>)=>delta!==null && Math.abs((to-from)*direction-delta.known)===delta.magnitude;
  let first=-1,last=-1;
  ordered.forEach((row,i)=>{if(row.balance!==null) {if(first<0)first=i;last=i;}});
  if(first>=0) {
    const delta=movement(ordered.slice(0,first+1));
    openingBalance=openings.find(value=>reconciles(value,ordered[first]!.balance!,delta)) ?? openingBalance;
    const tail=movement(ordered.slice(last+1));
    closingBalance=closings.slice().reverse().find(value=>reconciles(ordered[last]!.balance!,value,tail)) ?? closingBalance;
  } else {
    const delta=movement(ordered),ends=new Set(closings);
    if(delta)for(const opening of openings) {
      const end=[opening+direction*(delta.known+delta.magnitude),opening+direction*(delta.known-delta.magnitude)].find(value=>ends.has(value));
      if(end!==undefined) {openingBalance=opening;closingBalance=end;break;}
    }
  }
  return {openingBalance,closingBalance};
}
/** Pure, linear, and independent of PDF.js, a worker, and platform ports.
 * A printed end-of-day balance proves the group total, not its internal order.
 * An ambiguous group remains unchecked; it is never reported as passed.
 */
export function recompute(table: StatementTable): StatementTable {
  const result: StatementTable = { ...table, rows:table.rows.map(row => ({...row,check:'unchecked'})), checkSummary:{status:'unavailable',ok:0,mismatch:0,inferred:0,unchecked:0,groupsChecked:0,closingBalanceMatches:null,aggregateChecks:[]} };
  const summary=result.checkSummary;
  const balanceDirection=table.accountKind==='card' ? -1 : 1;
  const byId=new Map(result.rows.map(row=>[row.id,row]));
  function sum(rows: readonly StatementRow[]): number | null {
    return rows.length && rows.every(row=>row.debit!==null || row.credit!==null)
      ? rows.reduce((total,row)=>total+(row.credit ?? 0)-(row.debit ?? 0),0) : null;
  }
  for(const section of table.sections ?? [])if(section.total!==null) {
    const rows=section.rowIds.flatMap(id=>byId.has(id) ? [byId.get(id)!] : []);
    const actual=rows.length===section.rowIds.length ? sum(rows) : null;
    const matches=actual===null ? null : actual===section.total;
    summary.aggregateChecks!.push({kind:'section',sectionId:section.id,expected:section.total,actual,matches});
  }
  if(table.balanceGroups?.length) {
    const {balanceGroups,...base}=table;
    const grouped=new Map<string,StatementRow[]>();
    let id=balanceGroups[0]!.id;
    for(const row of result.rows) {
      id=row.balanceGroup ?? id;
      const rows=grouped.get(id) ?? [];rows.push(row);grouped.set(id,rows);
    }
    const checked=new Map<string,StatementRow>();
    let failed=false,totalsVerified=false;
    for(const [key,rows] of grouped) {
      const ids=new Set(rows.map(row=>row.id)),bounds=balanceGroups.find(group=>group.id===key);
      const group=recompute({...base,rows,rowOrder:detectRowOrder(rows),openingBalance:bounds?.openingBalance ?? null,closingBalance:bounds?.closingBalance ?? null,
        sections:(table.sections ?? []).filter(section=>section.rowIds.length && section.rowIds.every(id=>ids.has(id)))});
      for(const row of group.rows)checked.set(row.id,row);
      summary.aggregateChecks!.push(...(group.checkSummary.aggregateChecks ?? []).filter(check=>check.kind==='statement'));
      for(const count of ['ok','mismatch','inferred','unchecked','groupsChecked'] as const)summary[count]+=group.checkSummary[count];
      failed ||= group.checkSummary.status==='failed';totalsVerified ||= group.checkSummary.status==='totals-verified';
      if(group.checkSummary.closingBalanceMatches!==null)summary.closingBalanceMatches=(summary.closingBalanceMatches ?? true) && group.checkSummary.closingBalanceMatches;
    }
    result.rows=result.rows.map(row=>checked.get(row.id)!);
    summary.status=summary.aggregateChecks!.some(check=>check.matches===false) || failed ? 'failed' : summary.ok+summary.inferred>0 ? 'passed' : totalsVerified ? 'totals-verified' : 'unavailable';
    return result;
  }
  if(table.printedTotals)for(const direction of ['credit','debit'] as const) {
    const known=result.rows.length>0 && result.rows.every(row=>row.credit!==null || row.debit!==null);
    const actual=known ? result.rows.reduce((total,row)=>total+(row[direction] ?? 0),0) : null;
    const expected=table.printedTotals[direction];
    summary.aggregateChecks!.push({kind:'statement',expected,actual,matches:actual===null ? null : actual===expected});
  }
  const hasRowBalances=result.rows.some(row=>row.balance!==null);
  if(!hasRowBalances && result.openingBalance!==null && result.closingBalance!==null) {
    const delta=sum(result.rows),actual=delta===null ? null : result.openingBalance+balanceDirection*delta;
    const matches=actual===null ? null : actual===result.closingBalance;
    summary.closingBalanceMatches=matches;
    summary.aggregateChecks!.push({kind:'statement',expected:result.closingBalance,actual,matches});
  }
  const aggregateFailed=summary.aggregateChecks!.some(check=>check.matches===false);
  if(!hasRowBalances) {
    summary.unchecked=result.rows.length;
    summary.status=aggregateFailed ? 'failed' : summary.aggregateChecks!.some(check=>check.matches===true) ? 'totals-verified' : 'unavailable';
    return result;
  }
  const ordered = result.rowOrder === 'reverse' ? result.rows.slice().reverse() : result.rows;
  let previous = result.openingBalance;
  let group: StatementRow[] = [];
  function verify(target: number): void {
    if (previous === null) { previous = target; group = []; return; }
    let known = 0;
    let missing = false;
    const unknown: StatementRow[] = [];
    for (const row of group) {
      if (row.signSource === 'balance' && row.debit === null && row.credit === null) unknown.push(row);
      else if (row.debit === null && row.credit === null) missing = true;
      else known += (row.credit ?? 0) - (row.debit ?? 0);
    }
    const remaining = (target - previous)*balanceDirection - known;
    const magnitude = unknown.reduce((sum,row) => sum + (row.amount ?? 0),0);
    let resolved = !unknown.length;
    if (unknown.length && Math.abs(remaining) === magnitude && unknown.every(row => row.amount !== null)) {
      resolved = true;
      for (const row of unknown) { if (remaining < 0) row.debit = row.amount; else row.credit = row.amount; }
    }
    if (resolved && !missing) {
      const delta = group.reduce((sum,row) => sum+(row.credit ?? 0)-(row.debit ?? 0),0);
      const matches = previous + balanceDirection*delta === target;
      for (const row of group) row.check = !matches ? 'mismatch' : row.signSource === 'balance' ? 'inferred' : 'ok';
      result.checkSummary.groupsChecked++;
    } else if (!missing && (Math.abs(remaining) > magnitude || unknown.length === 1)) {
      for (const row of group) row.check = 'mismatch';
      result.checkSummary.groupsChecked++;
    }
    previous = target; group = [];
  }
  for (const row of ordered) {
    group.push(row);
    if (row.balance !== null) verify(row.balance);
  }
  if (result.closingBalance !== null) {
    if (group.length) verify(result.closingBalance);
    result.checkSummary.closingBalanceMatches = previous === null ? null : previous === result.closingBalance;
  }
  for (const row of result.rows) result.checkSummary[row.check]++;
  summary.status = aggregateFailed || summary.mismatch || summary.closingBalanceMatches === false ? 'failed'
    : summary.ok+summary.inferred>0 ? 'passed'
    : summary.aggregateChecks!.some(check=>check.matches===true) ? 'totals-verified' : 'unavailable';
  return result;
}

/** Manual correction changes row direction, preserving the printed evidence. */
export function swapDebitCredit(table: StatementTable): StatementTable {
  return recompute({...table,rows:table.rows.map(row=>({...row,debit:row.credit,credit:row.debit}))});
}
