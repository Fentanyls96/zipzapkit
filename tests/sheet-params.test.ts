import { expect, it, vi } from 'vitest';
import { resolveParams } from '@repo/core';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext, JsonValue } from '@repo/core/contract';
import { manifest } from '../packages/tools/sheet-kit/src/manifest';
import { engine } from '../packages/tools/sheet-kit/src/engine';
import { acceptedParams } from '../packages/tools/sheet-kit/src/ui/Workspace';

const context = (): EngineContext => ({ files: new MemoryFileStore(), entitlements: new StaticEntitlements(), capabilities: { tier: 'minimal', supported: [], hardwareConcurrency: 1 }, signal: { aborted: false }, report: vi.fn() } as unknown as EngineContext);
// What the page does: resolve the union of every operation's options, then hand them to one operation.
const pageParams = (mode: string): Record<string, JsonValue> => ({ ...resolveParams(Object.assign({}, ...manifest.operations.map(operation => operation.params)), { mode }, new URLSearchParams()), mode, previewOnly: false });

it.each(['combine', 'clean', 'split', 'csv-xlsx', 'csv-json', 'table-csv'])('%s runs with the options the page resolves', async mode => {
  const ctx = context(), csv = (text: string, name: string) => ctx.files.write(new TextEncoder().encode(text), { name, type: 'text/csv' });
  const inputs = [await csv('id,name\n1,Ada\n2,Bo\n', 'a.csv'), ...(mode === 'combine' ? [await csv('name,id\nCy,3\n', 'b.csv')] : [])];
  const params = pageParams(mode);
  await expect(engine.operations[mode]!({ inputs, params }, ctx), 'unfiltered page options are rejected, which is why the workspace filters').rejects.toMatchObject({ code: 'invalid-options' });
  const result = await engine.operations[mode]!({ inputs, params: acceptedParams(manifest, mode, params) }, ctx);
  expect(result.outputs).toHaveLength(1);
});
