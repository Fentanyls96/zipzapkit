// Planner's acceptance test: CSV output can keep text exactly (no apostrophe before + - = @) when the user asks.
import { expect, it } from 'vitest';
import { runEach } from '@repo/core/runtime';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine as sheets } from '../packages/tools/sheet-kit/src/engine';
import { manifest } from '../packages/tools/sheet-kit/src/manifest';

function ctx(): EngineContext {
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext;
}
async function convert(options: Record<string, unknown>) {
  const c = ctx();
  const input = await c.files.write(new TextEncoder().encode('phone\tnote\n+86 138 0013 8000\t=1+1\n-5 apples\t@home\n'), { name: 'contacts.tsv', type: 'text/tab-separated-values' });
  const result = await runEach(sheets, { inputs: [input], params: { operation: 'table-csv', options } } as never, c);
  return new TextDecoder().decode(await c.files.read(result.outputs[0]!));
}

it('protects formula starters by default', async () => {
  const csv = await convert({});
  expect(csv).toContain("'+86 138 0013 8000");
  expect(csv).toContain("'=1+1");
  expect(csv).toContain("'@home");
});
it('keeps text exactly when asked', async () => {
  const csv = await convert({ keepText: true });
  expect(csv).toContain('+86 138 0013 8000');
  expect(csv).not.toContain("'+86");
  expect(csv).not.toContain("'=1+1");
  expect(csv).toContain('-5 apples');
  expect(csv).toContain('@home');
});
it('every operation that writes CSV declares the option, off by default, never in the URL by surprise', () => {
  const csvOps = manifest.operations.filter(op => op.output.some(type => type === 'text/csv'));
  expect(csvOps.length).toBeGreaterThan(3);
  for (const op of csvOps) expect((op.params as Record<string, { type: string; default: unknown }>).keepText, op.id).toMatchObject({ type: 'boolean', default: false });
});
