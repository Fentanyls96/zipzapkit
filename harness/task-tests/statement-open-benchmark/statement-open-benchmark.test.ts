// Statements made by someone else (open benchmark, MIT). The engine must read them, not only the fixtures this project generates.
// Expected counts come from each sample's statement-info.json; totals were read from the documents' own summary boxes.
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

const folder = 'packages/tools/bank-pdf-to-excel/fixtures/open-benchmark';
interface Row { date: string; description: string; debit: number | null; credit: number | null; balance: number | null }
async function parse(id: string) {
  const ctx: EngineContext = { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} };
  const info = JSON.parse(await readFile(`${folder}/${id}/statement-info.json`, 'utf8')) as { transactionCount: number };
  const input = await ctx.files.write(new Uint8Array(await readFile(`${folder}/${id}/${id}-statement.pdf`)), { type: 'application/pdf', name: `${id}.pdf` });
  const result = await engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx);
  const data = JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))) as { rows: Row[]; checkSummary: { status: string } };
  return { info, ...data };
}
const sum = (rows: Row[], key: 'debit' | 'credit') => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
const dated = (rows: Row[]) => rows.every(row => /^\d{4}-\d{2}-\d{2}$/.test(row.date));

describe('open benchmark statements', () => {
  it('bsb-001: Singapore, separate withdrawal and deposit columns, multi-line descriptions', async () => {
    const { info, rows, checkSummary } = await parse('bsb-001');
    expect(rows).toHaveLength(info.transactionCount); expect(dated(rows)).toBe(true); expect(checkSummary.status).toBe('passed');
    expect(rows[0]!.date).toBe('2025-01-01'); // DD/MM/YYYY
  });
  it('bsb-002: US credit card, charges printed as negatives, posting and transaction dates, wrapped descriptions', async () => {
    const { info, rows } = await parse('bsb-002');
    expect(rows).toHaveLength(info.transactionCount); expect(dated(rows)).toBe(true);
    expect(rows.every(row => (row.debit === null) !== (row.credit === null))).toBe(true); // each row has exactly one direction
  });
  it('bsb-003: Netherlands, comma decimals, signed amount column with the currency after it, Dutch month names', async () => {
    const { info, rows } = await parse('bsb-003');
    expect(rows).toHaveLength(info.transactionCount); expect(dated(rows)).toBe(true);
    expect(rows[0]).toMatchObject({ date: '2025-05-01', credit: 11483, debit: null });
    expect(sum(rows, 'credit')).toBe(598338); expect(sum(rows, 'debit')).toBe(662842); // "Total incoming" and "Total outgoing" on page 1
  });
  it('bsb-004: Hong Kong, several account tables, bilingual headings, multi-line descriptions', async () => {
    const { info, rows } = await parse('bsb-004');
    expect(rows).toHaveLength(info.transactionCount); expect(dated(rows)).toBe(true);
    expect(rows[0]).toMatchObject({ date: '2025-09-01', debit: 15301, balance: 4242699 });
  });
  it('bsb-005: French Canada, dates inside the description, two-digit years, space as thousands separator', async () => {
    const { info, rows, checkSummary } = await parse('bsb-005');
    expect(rows).toHaveLength(info.transactionCount); expect(dated(rows)).toBe(true); expect(checkSummary.status).toBe('passed');
    expect(sum(rows, 'credit')).toBe(726981); expect(sum(rows, 'debit')).toBe(688621); // "Total Crédits" and "Total Débits" on page 1
    expect(rows.at(-1)).toMatchObject({ date: '2025-01-26', balance: 1113360 });
  });
});
