import { recompute, swapDebitCredit, type StatementRow, type StatementTable } from '../engine/statement/public';
export interface Snapshot { table: StatementTable; edited: ReadonlySet<string> }
export interface History { past: Snapshot[]; present: Snapshot; future: Snapshot[] }
export type HistoryAction = { type: 'replace'; table: StatementTable } | { type: 'change'; rows: StatementRow[]; marks: string[]; sections?: StatementTable['sections'] } | { type: 'swap' } | { type: 'undo' } | { type: 'redo' };
export function historyFor(table: StatementTable): History { return { past: [], present: { table, edited: new Set() }, future: [] }; }
export function historyReducer(history: History, action: HistoryAction): History {
  if (action.type === 'replace') return historyFor(action.table);
  if (action.type === 'undo') {
    const previous = history.past.at(-1);
    return previous ? { past: history.past.slice(0,-1), present: previous, future: [history.present,...history.future] } : history;
  }
  if (action.type === 'redo') {
    const next = history.future[0];
    return next ? { past: [...history.past,history.present], present: next, future: history.future.slice(1) } : history;
  }
  if(action.type==='swap') {
    const table=swapDebitCredit(history.present.table),edited=new Set(history.present.edited);
    for(const row of table.rows)if(row.debit!==row.credit)for(const field of ['debit','credit'])edited.add(`${row.id}:${field}`);
    return {past:[...history.past,history.present].slice(-60),present:{table,edited},future:[]};
  }
  const edited = new Set(history.present.edited);
  action.marks.forEach(key => edited.add(key));
  const table = recompute({ ...history.present.table, rows: action.rows, ...(action.sections ? {sections:action.sections} : {}) });
  return { past: [...history.past,history.present].slice(-60), present: { table, edited }, future: [] };
}
