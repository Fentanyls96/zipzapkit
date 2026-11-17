import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import type { StatementTable } from '../src/engine/statement/types.js';
import { engine } from '../src/engine/index.js';
export function context(features: string[] = []): EngineContext {return {files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(features),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report(){}};}
export async function parseBytes(bytes: Uint8Array, ctx = context()): Promise<StatementTable> {
  const input=await ctx.files.write(bytes,{type:'application/pdf',name:'local.pdf'});
  const result=await engine.operations.parse!({inputs:[input],params:{dateOrder:'auto'}},ctx);
  return JSON.parse(new TextDecoder().decode(await ctx.files.read(result.outputs[0]!))) as StatementTable;
}
