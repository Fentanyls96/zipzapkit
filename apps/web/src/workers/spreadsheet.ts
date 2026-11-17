import type { ToolEngine } from '@repo/core/contract';

/** Browser asset preparation is separate from the portable, network-free engine. */
export function prepareSpreadsheetAfterParse(engine: ToolEngine, prepare: () => Promise<void>): ToolEngine {
  let ready: Promise<void> | undefined;
  return { operations: { ...engine.operations, async parse(request, ctx) {
    const result = await engine.operations.parse!(request, ctx);
    try {
      ready ??= prepare().catch(() => { ready = undefined; throw { code: 'asset-unavailable' }; });
      await ready;
      if (ctx.signal.aborted) throw { code: 'cancelled' };
      return result;
    } catch (error) {
      await Promise.all(result.outputs.map(ref => ctx.files.remove(ref.id)));
      throw error;
    }
  } } };
}
