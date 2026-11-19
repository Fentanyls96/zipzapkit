import type { EngineContext, JsonValue, OperationRequest, OperationResult, OperationWarning, ToolEngine } from '../contract.js';
import { ownedFiles } from './chunks.js';
import { Archive, chunks, check, pause } from '../archive.js';

export interface InputResult { input: string; outputs: string[]; error?: string; errorDetail?: JsonValue; summary?: JsonValue; warnings?: OperationWarning[] }
export interface EachSummary { files: InputResult[]; completed: number; failed: number; archive?: string; archiveError?: string }
/** Serial independent jobs; retain successes, isolate failures, and stream a ZIP in the worker. */
export async function runEach(engine: ToolEngine, request: OperationRequest, ctx: EngineContext): Promise<OperationResult> {
  const { operation, options } = request.params;
  if (typeof operation !== 'string' || !Object.hasOwn(engine.operations, operation)) throw {code:'unknown-operation'};
  if (!request.inputs.length || request.inputs.length > 50) throw {code:'too-many-files'};
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw {code:'invalid-options'};
  const outputs: OperationResult['outputs'] = [], files: InputResult[] = [], owned = new Set<string>();
  const names = new Set<string>();
  let archive: Archive | undefined;
  try {
    for (let index=0; index<request.inputs.length; index++) {
      await pause(ctx); const input=request.inputs[index]!;
      ctx.report({stage:'files',done:index,total:request.inputs.length});
      const created = new Set<string>();
      const store=ownedFiles(ctx.files,ref=>{created.add(ref.id);owned.add(ref.id);},id=>{created.delete(id);owned.delete(id);});
      try {
        const result=await engine.operations[operation]!({inputs:[input],params:options as Record<string,JsonValue>},{...ctx,files:store,report:()=>{check(ctx);}});
        check(ctx);
        const ids = new Set(result.outputs.map(ref=>ref.id));
        for (const id of created) if (!ids.has(id)) { await ctx.files.remove(id); owned.delete(id); }
        const renamed: OperationResult['outputs'] = [];
        for (const ref of result.outputs) {
          if (!created.has(ref.id) || ref.id===input.id) throw {code:'invalid-output'};
          owned.add(ref.id);
          // Names never become paths. Suffixes protect equal source/output names.
          const stem=input.name.split(/[\\/]/).at(-1)!.replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\x7f]/g,'_').slice(0,160).replace(/^\.+$/,'')||'file';
          const ext=ref.name.includes('.')?ref.name.slice(ref.name.lastIndexOf('.')).replace(/[^.a-z0-9-]/gi,'').slice(0,16):'';
          let name=`${stem}${ext}`,n=2;while(names.has(name.toLowerCase()))name=`${stem}-${n++}${ext}`;names.add(name.toLowerCase());
          renamed.push({...ref,name});
        }
        outputs.push(...renamed);
        files.push({input:input.id,outputs:result.outputs.map(ref=>ref.id),...(result.summary===undefined?{}:{summary:result.summary}),...(result.warnings?.length?{warnings:result.warnings}:{})});
      } catch (error) {
        for (const id of created) {await ctx.files.remove(id);owned.delete(id);}
        check(ctx);
        const code=(error as {code?:unknown})?.code;
        const detail=(error as {detail?:JsonValue})?.detail;
        files.push({input:input.id,outputs:[],error:typeof code==='string'?code:'internal-error',...(detail===undefined?{}:{errorDetail:detail})});
      }
    }
    check(ctx);
    let archiveRef: OperationResult['outputs'][number] | undefined, archiveError: string | undefined;
    if(outputs.length) {
      const successful = new Set(owned);
      try {
        archive=await new Archive(ctx,'results.zip',owned,0).open();
        for (const ref of outputs) await archive.entry(ref.name,chunks(ctx,ref));
        archiveRef=await archive.finish();outputs.push(archiveRef);
      } catch(error) {
        for(const id of owned)if(!successful.has(id)){await ctx.files.remove(id);owned.delete(id);}
        check(ctx);
        const code=(error as {code?:unknown})?.code;archiveError=typeof code==='string'?code:'internal-error';
      }
    }
    ctx.report({stage:'files',done:request.inputs.length,total:request.inputs.length});
    const summary: EachSummary={files,completed:files.filter(file=>!file.error).length,failed:files.filter(file=>file.error).length,...(archiveRef?{archive:archiveRef.id}:{}),...(archiveError?{archiveError}:{})};
    const warnings=files.filter(file=>file.error).map(file=>({code:'batch-file-failed',detail:{input:file.input,code:file.error!}}));
    if(archiveError)warnings.push({code:'batch-archive-failed',detail:{input:'',code:archiveError}});
    return {outputs,summary:summary as unknown as JsonValue,...(warnings.length?{warnings}:{})};
  } catch(error) {for(const id of owned)await ctx.files.remove(id);throw error;} finally {archive?.stop();}
}
