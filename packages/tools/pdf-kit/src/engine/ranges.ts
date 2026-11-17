/** One comma-separated range becomes one output. Overlaps are rejected. */
export function parseRanges(value: string, count: number): number[][] {
  if (!Number.isInteger(count) || count < 1 || count > 2000 || !value.trim() || value.length > 20000) throw { code: 'invalid-ranges' };
  const seen = new Set<number>();
  return value.split(',').map(part => {
    const match = /^\s*(\d+)\s*(?:-\s*(\d*)\s*)?$/.exec(part);
    if (!match) throw { code: 'invalid-ranges' };
    const start = Number(match[1]), end = match[2] === undefined ? start : match[2] === '' ? count : Number(match[2]);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || start > end || end > count) throw { code: 'invalid-ranges' };
    return Array.from({ length: end - start + 1 }, (_, i) => {
      const page = start+i;
      if (seen.has(page)) throw { code: 'invalid-ranges' };
      seen.add(page); return page-1;
    });
  });
}
