// The example shown on the statement page must be what the engine really reads from the bundled sample.
import { expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { engine } from '../packages/tools/bank-pdf-to-excel/src/engine/index';
import { manifest } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext } from '../packages/core/src/contract';

const money = (minor: number | null) => minor === null ? '' : (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
it('shows the first three rows of the sample exactly as parsed', async () => {
  const ctx: EngineContext = { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} };
  const input = await ctx.files.write(new Uint8Array(await readFile('packages/tools/bank-pdf-to-excel/fixtures/statement.pdf')), { type: 'application/pdf', name: 'sample.pdf' });
  const result = await engine.operations.parse!({ inputs: [input], params: { dateOrder: 'auto' } }, ctx);
  const data = JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))) as { rows: { date: string; dateRaw: string; description: string; debit: number | null; credit: number | null; balance: number | null }[]; checkSummary: { status: string } };
  const ui = manifest.content.en!.ui, rows = data.rows.slice(0, 3);
  expect(ui['example.after']!.split('\n').slice(1)).toEqual(rows.map(row => [row.date, row.description, money(row.debit), money(row.credit), money(row.balance)].join('|')));
  // The left side shows the same rows as printed in the PDF: date as written, description, amount, balance.
  expect(ui['example.before']!.split('\n').map(line => line.trim().split(/\s{2,}/))).toEqual(rows.map(row => [row.dateRaw, row.description, money(row.debit ?? row.credit), money(row.balance)]));
  expect(data.checkSummary.status).toBe('passed'); expect(ui['example.note']).toBe(manifest.content.en!.ui.passed ?? ui['example.note']);
});
