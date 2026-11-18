// Planner's acceptance test: three faults seen on the open benchmark statements (invented data, MIT).
import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

const folder = 'packages/tools/bank-pdf-to-excel/fixtures/open-benchmark';
interface Data { rows: { description: string; debit: number | null; credit: number | null }[]; sections: { title: string; rowIds: string[] }[]; checkSummary: { status: string; aggregateChecks: unknown[] } }
async function parse(id: string): Promise<Data> {
  const ctx = { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
  const input = await ctx.files.write(new Uint8Array(await readFile(`${folder}/${id}/${id}-statement.pdf`)), { type: 'application/pdf', name: `${id}.pdf` });
  const result = await engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx);
  return JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))) as Data;
}

describe('statement follow-ups', () => {
  it.each(['bsb-001', 'bsb-002', 'bsb-003', 'bsb-004', 'bsb-005'])('%s: page watermark text is not part of any description', async id => {
    const { rows } = await parse(id);
    expect(rows.filter(row => /SYNTHETIC|BENCHMARK DOCUMENT/i.test(row.description)).map(row => row.description)).toEqual([]);
    expect(rows.every(row => row.description.trim().length > 0)).toBe(true);
  });
  it('bsb-003: printed totals for money in and money out are used to check the rows when there is no balance column', async () => {
    const { rows, checkSummary } = await parse('bsb-003');
    expect(rows.reduce((total, row) => total + (row.credit ?? 0), 0)).toBe(598338);
    expect(rows.reduce((total, row) => total + (row.debit ?? 0), 0)).toBe(662842);
    expect(checkSummary.status).toBe('totals-verified');
    expect(checkSummary.aggregateChecks.length).toBeGreaterThan(0);
  });
  it('bsb-004: each account table is a section that carries the account heading printed above it', async () => {
    const { rows, sections } = await parse('bsb-004');
    expect(sections).toHaveLength(2);
    expect(sections.every(section => section.title.trim().length > 0)).toBe(true);
    expect(new Set(sections.map(section => section.title)).size).toBe(2);
    expect(sections.reduce((total, section) => total + section.rowIds.length, 0)).toBe(rows.length);
  });
});
