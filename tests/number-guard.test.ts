import { describe, expect, it } from 'vitest';
import { safeCsv } from '../packages/tools/sheet-kit/src/engine/outputs';
import { compareValue, readable } from '../packages/tools/sheet-kit/src/engine/transform';

describe('CSV formula guard leaves plain numbers alone', () => {
  it.each(['-3', '+1.5', '-1,200.50', '-1e3', '+12', '-.5', '-4%', '-0'])('keeps %s as typed', value => expect(safeCsv(value)).toBe(value));
  it.each(['=SUM(A1)', '-cmd|x', '@x', '+1 555 0100', '-', '+', '-1+1', '-3-2', '+A1', '-1,2', '\tx', '\rx', '-e3', '-%'])('guards %s', value => expect(safeCsv(value)).toBe("'" + value));
});
describe('number sort reads separators and exponents', () => {
  it('orders by value', () => {
    const values = ['40', '1e3', '-3', '1,200.50', '2.5e-1', '-1,000', '0.3'];
    expect([...values].sort((a, b) => compareValue(a, b, 'number'))).toEqual(['-1,000', '-3', '2.5e-1', '0.3', '40', '1e3', '1,200.50']);
  });
  it('treats equal values written differently as equal', () => { expect(compareValue('1e3', '1,000.0', 'number')).toBe(0); expect(compareValue('12e-1', '1.2', 'number')).toBe(0); });
  it('marks unreadable cells', () => { for (const v of ['', 'n/a', '1,2', '1e', '.'])expect(readable(v, 'number')).toBe(false); expect(readable('', 'date')).toBe(false); expect(readable('', 'text')).toBe(true); });
});
