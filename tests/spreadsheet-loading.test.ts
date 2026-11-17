import { expect, it, vi } from 'vitest';
import { prepareSpreadsheetAfterParse } from '../apps/web/src/workers/spreadsheet';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext, ToolEngine } from '@repo/core/contract';

const context = (): EngineContext => ({ files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} });
const request = { inputs: [], params: {} };

it('downloads only after a successful parse and waits for cached export bytes before returning the preview', async () => {
  const ctx = context();
  let finish!: () => void;
  const prepare = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const portable: ToolEngine = { operations: {
    parse: vi.fn(async () => ({ outputs: [await ctx.files.write(new Uint8Array([1]), { name: 'table.json', type: 'application/json' })] })),
    inspect: async () => ({ outputs: [] }),
    export: async () => ({ outputs: [] }),
  } };
  const engine = prepareSpreadsheetAfterParse(portable, prepare);
  expect(prepare).not.toHaveBeenCalled();
  await engine.operations.inspect!(request, ctx);
  expect(prepare).not.toHaveBeenCalled();
  vi.mocked(portable.operations.parse!).mockRejectedValueOnce({ code: 'no-table-found' });
  await expect(engine.operations.parse!(request, ctx)).rejects.toMatchObject({ code: 'no-table-found' });
  expect(prepare).not.toHaveBeenCalled();
  let returned = false;
  const parsing = engine.operations.parse!(request, ctx).then(result => { returned = true; return result; });
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  expect(returned).toBe(false);
  finish(); await parsing;
  prepare.mockRejectedValue(new Error('now offline'));
  await engine.operations.parse!(request, ctx);
  await engine.operations.export!(request, ctx);
  expect(prepare).toHaveBeenCalledOnce();
});

it('cleans unpublished parse artifacts and retries a failed export-module download', async () => {
  const ctx = context();
  const remove = vi.spyOn(ctx.files, 'remove');
  const prepare = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const engine = prepareSpreadsheetAfterParse({ operations: { parse: async () => ({ outputs: [await ctx.files.write(new Uint8Array([1]), { name: 'table.json', type: 'application/json' })] }) } }, prepare);
  await expect(engine.operations.parse!(request, ctx)).rejects.toEqual({ code: 'asset-unavailable' });
  expect(remove).toHaveBeenCalledOnce();
  await engine.operations.parse!(request, ctx);
  expect(prepare).toHaveBeenCalledTimes(2);
});
