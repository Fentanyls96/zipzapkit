// Planner's acceptance test. A statement in a layout common to Chinese retail banks (invented data): bilingual headings
// on several lines, a currency column, one signed amount column, a running balance, a one-line summary.
// A real statement in this layout has an unbroken balance chain on every row; the engine must find it.
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

const folder = 'packages/tools/bank-pdf-to-excel/fixtures/layouts/cn-signed-bilingual';
interface Row { date: string; description: string; debit: number | null; credit: number | null; balance: number | null; check: string }
interface Expected { rows: { date: string; currency: string; amount: number; balance: number; summary: string }[] }

async function parse() {
  const ctx: EngineContext = { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
  const input = await ctx.files.write(new Uint8Array(await readFile(`${folder}/statement.pdf`)), { type: 'application/pdf', name: 'statement.pdf' });
  const result = await engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx);
  const data = JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))) as { rows: Row[]; checkSummary: { status: string; mismatch: number } };
  const expected = JSON.parse(await readFile(`${folder}/expected.json`, 'utf8')) as Expected;
  return { ...data, expected };
}

describe('signed single-column statement with bilingual headings', () => {
  it('reads every row once, in order, with its date and balance', async () => {
    const { rows, expected } = await parse();
    expect(rows).toHaveLength(expected.rows.length);
    expect(rows.map(row => row.date)).toEqual(expected.rows.map(row => row.date));
    expect(rows.map(row => row.balance)).toEqual(expected.rows.map(row => row.balance));
  });
  it('takes the direction of every amount from its sign', async () => {
    const { rows, expected } = await parse();
    const signed = rows.map(row => row.credit !== null ? row.credit : row.debit !== null ? -row.debit : null);
    expect(signed).toEqual(expected.rows.map(row => row.amount));
    expect(rows.every(row => (row.debit === null) !== (row.credit === null))).toBe(true);
  });
  it('uses the summary column as the description, not the currency column', async () => {
    const { rows, expected } = await parse();
    expect(rows.map(row => row.description)).toEqual(expected.rows.map(row => row.summary));
  });
  it('finds the balance chain unbroken across page breaks', async () => {
    const { rows, checkSummary } = await parse();
    expect(checkSummary.mismatch).toBe(0);
    expect(checkSummary.status).toBe('passed');
    expect(rows.filter(row => row.check === 'mismatch')).toHaveLength(0);
  });
});
