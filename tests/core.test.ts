import { describe, it, expect } from 'vitest';
import { MessageChannel } from 'node:worker_threads';
import { createEngineClient, exposeEngine, exposeFileStore, createRemoteFileStore } from '../packages/core/src/runtime/index';
import { MemoryFileStore, StaticEntitlements, RejectingAssetLoader } from '../packages/core/src/platform/memory';
import { resolveContent } from '../packages/core/src/content';
import { resolveParams } from '../packages/core/src/params';
import { validateManifest } from '../packages/core/src/validate-manifest';
import { manifest, engineErrorCodes } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import type { ToolEngine, ToolManifest } from '../packages/core/src/contract';
const deps = () => ({ files: new MemoryFileStore(), assets: new RejectingAssetLoader(), capabilities: { supported: [], tier: 'minimal' as const, hardwareConcurrency: 1 }, entitlements: new StaticEntitlements() });
function setup(engine: ToolEngine) {
  const { port1,port2 }=new MessageChannel();
  const dispose=exposeEngine(engine,port2,deps());
  const client=createEngineClient(port1);
  return {client,close(){client.dispose();dispose();port1.close();port2.close();}};
}
describe('worker RPC over Node MessageChannel',()=>{
  it('round trips results and ordered progress',async()=>{
    const rpc=setup({ operations:{ async parse(_,ctx){ctx.report({stage:'parse',done:1,total:2});ctx.report({stage:'parse',done:2,total:2});return {outputs:[],summary:{pages:2}};} } });
    try { const progress: unknown[]=[]; expect(await rpc.client.run('parse',{inputs:[],params:{}},p=>progress.push(p))).toEqual({outputs:[],summary:{pages:2}});expect(progress).toEqual([{stage:'parse',done:1,total:2},{stage:'parse',done:2,total:2}]); } finally {rpc.close();}
  });
  it('round trips EngineError and sanitizes unexpected failures',async()=>{
    const rpc=setup({operations:{async fail(){throw {code:'no-text-layer',detail:{reason:'empty'}};},async bad(){throw new Error('private file name');}}});
    try { await expect(rpc.client.run('fail',{inputs:[],params:{}})).rejects.toEqual({code:'no-text-layer',detail:{reason:'empty'}});await expect(rpc.client.run('bad',{inputs:[],params:{}})).rejects.toEqual({code:'internal-error'}); } finally {rpc.close();}
  });
  it('cancellation reaches engine signal and rejects the caller',async()=>{
    let cancelled!:()=>void; const observed=new Promise<void>(resolve=>{cancelled=resolve;});
    const rpc=setup({operations:{async wait(_,ctx){ctx.report({stage:'started'});while(!ctx.signal.aborted)await new Promise(resolve=>setTimeout(resolve,1));cancelled();return {outputs:[]};}}});
    try { let cancel=()=>{}; const task=rpc.client.run('wait',{inputs:[],params:{}},()=>cancel());cancel=()=>task.cancel();await expect(task).rejects.toEqual({code:'cancelled'});await observed; } finally {rpc.close();}
  });
  it('shares main and worker ArtifactRefs with memory fallback in both directions',async()=>{
    const {port1,port2}=new MessageChannel();const main=new MemoryFileStore();const stop=exposeFileStore(main,port1);const worker=createRemoteFileStore(port2);
    try { const ref=await main.write(new Uint8Array([1,2]),{type:'x/test',name:'input'});expect(await worker.read(ref)).toEqual(new Uint8Array([1,2]));const output=await worker.write(new Uint8Array([3,4]),{type:'x/test',name:'output'});expect(await main.read(output)).toEqual(new Uint8Array([3,4]));await worker.remove(output.id);await expect(main.read(output)).rejects.toEqual({code:'file-not-found'}); } finally {worker.dispose();stop();port1.close();port2.close();}
  });
});
describe('resolveParams',()=>{
  const schema={n:{type:'number' as const,min:0,max:10,step:2,default:2},b:{type:'boolean' as const,default:false},choice:{type:'enum' as const,values:['a','b'],default:'a'},s:{type:'string' as const,maxLength:3,default:''},private:{type:'boolean' as const,default:false,url:false}};
  it('merges in order, clamps, snaps and excludes unknown / URL-disabled keys',()=>{expect(resolveParams(schema,{n:4,b:true,private:true},new URLSearchParams('n=99&b=false&choice=b&s=abcdef&private=false&unknown=yes'))).toEqual({n:10,b:false,choice:'b',s:'abc',private:true});});
  it('ignores invalid values without losing presets',()=>{expect(resolveParams(schema,{n:6,choice:'b'},{n:'NaN',choice:'c',b:'1'})).toEqual({n:6,b:false,choice:'b',s:'',private:false});expect(resolveParams(schema,{}, {n:'-100'}).n).toBe(0);expect(resolveParams(schema,{}, {n:'5'}).n).toBe(6);});
});
describe('manifest validation',()=>{
  it('accepts the bank manifest',()=>expect(validateManifest(manifest,engineErrorCodes)).toEqual([]));
  it('reports duplicate ids, unknown params and missing labels',()=>{
    const bad=structuredClone(manifest);bad.features.push(bad.features[0]!);bad.content.en.sampleLabels={};bad.content.en.paramLabels={};bad.content.en.featureLabels={};bad.content.en.errorMessages={};bad.presets.push({id:'bad',slug:'bad',params:{unknown:1},content:{}});
    const problems=validateManifest(bad,engineErrorCodes,[manifest.id]).join('\n');expect(problems).toMatch(/Duplicate tool id/);expect(problems).toMatch(/Duplicate features id/);expect(problems).toMatch(/Missing sample label/);expect(problems).toMatch(/Missing param label/);expect(problems).toMatch(/Missing feature label/);expect(problems).toMatch(/Missing error label/);expect(problems).toMatch(/unknown param/);
  });
  it('rejects non-JSON values and missing English content',()=>{
    for(const value of [undefined,NaN,Infinity,()=>{},new Date(),BigInt(1)]) {const bad=structuredClone(manifest);(bad as unknown as Record<string,unknown>).extra=value;expect(validateManifest(bad)).toContain('Manifest is not JSON-serialisable');}
    const bad=structuredClone(manifest);(bad.content as unknown as {en:unknown}).en=undefined;expect(validateManifest(bad as ToolManifest)).toContain('Missing en content');
    const circular=structuredClone(manifest);(circular as unknown as Record<string,unknown>).self=circular;expect(validateManifest(circular)).toContain('Manifest is not JSON-serialisable');
  });
});

describe('content resolution',()=>{
  it('merges fallback, partial locale and preset catalogs without dropping keys',()=>{
    const source=structuredClone(manifest);
    source.content.fr={title:'Locale title',ui:{ready:'Locale ready'},paramLabels:{csv:'Locale CSV'}};
    const preset={id:'sample',slug:'sample',params:{},content:{en:{ui:{working:'Preset working'}},fr:{title:'Preset title',ui:{ready:'Preset ready'}}}};
    const content=resolveContent(source,'fr',preset);
    expect(content.title).toBe('Preset title');expect(content.ui.ready).toBe('Preset ready');expect(content.ui.working).toBe(resolveContent(manifest,'en').ui.working);expect(resolveContent(source,'en',preset).ui.working).toBe('Preset working');expect(content.ui.export).toBe(resolveContent(manifest,'en').ui.export);expect(content.paramLabels.csv).toBe('Locale CSV');
    expect(resolveContent(source,'ja').title).toBe(resolveContent(manifest,'en').title);
    expect(resolveContent(source,'fr').ui.ready).toBe('Locale ready');
  });
  it('requires ui, enum value labels and rejects workspace copy in paramLabels',()=>{
    const bad=structuredClone(manifest);delete (bad.content.en as Partial<typeof bad.content.en>).ui;delete bad.content.en.paramLabels.csv;bad.content.en.paramLabels.workspace='Wrong place';
    const problems=validateManifest(bad).join('\n');expect(problems).toContain('Missing en ui');expect(problems).toContain('Missing param label: csv');expect(problems).toContain('Unexpected param label: workspace');
  });
});
