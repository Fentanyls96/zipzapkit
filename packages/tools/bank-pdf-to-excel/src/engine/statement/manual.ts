import type { Column, ManualColumns } from './types.js';

export function readManualColumns(value: unknown): ManualColumns {
  const data = value as ManualColumns | undefined;
  if (data?.version !== 1 || !Number.isFinite(data.width) || data.width <= 0 || !Array.isArray(data.columns) || data.columns.length < 2 || data.columns.length > 20) throw { code: 'invalid-columns' };
  const roles = new Set<string>();
  let edge = 0;
  for (const column of data.columns) {
    if (!['date','secondaryDate','reference','description','debit','credit','amount','balance','ignore'].includes(column.role)
      || !Number.isFinite(column.xMin) || !Number.isFinite(column.xMax)
      || Math.abs(column.xMin - edge) > .01 || column.xMax <= column.xMin || column.xMax > data.width
      || !['ignore','description'].includes(column.role) && roles.has(column.role)) throw { code: 'invalid-columns' };
    roles.add(column.role); edge = column.xMax;
  }
  if (Math.abs(edge - data.width) > .01 || !roles.has('date') || !['debit','credit','amount'].some(role => roles.has(role))) throw { code: 'invalid-columns' };
  return data;
}
export function columnsForWidth(manual: ManualColumns, width: number): Column[] {
  return manual.columns.map(column => ({ ...column, xMin: column.xMin / manual.width * width, xMax: column.xMax / manual.width * width, rightEdge: column.xMax / manual.width * width, source: 'manual' }));
}
