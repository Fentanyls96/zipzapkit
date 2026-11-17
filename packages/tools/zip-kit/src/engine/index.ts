import type { OperationRequest, EngineContext, ToolEngine } from '@repo/core/contract';
import { Archive, Sink, check, chunks, entryChunks, readArchive, safePath, ARCHIVE_LIMIT } from '@repo/core/archive';
import { manifest } from '../manifest.js';
function validate(request: OperationRequest, zip = false) {
  if (!request.inputs.length || request.inputs.length > (zip ? 1 : 500) || request.inputs.some(ref => ref.bytes < 0 || ref.bytes > manifest.accepts.maxBytes) || (zip && request.inputs[0]!.type !== 'application/zip')) throw { code: 'intake-invalid' };
}
export const engine: ToolEngine = { operations: {
  async zip(request, ctx) {
    validate(request); check(ctx);
    const level = Number(request.params.level ?? 6), keep = request.params.keepFolders ?? true;
    if (![0,1,6,9].includes(level) || typeof keep !== 'boolean') throw {code:'invalid-options'};
    if (request.inputs.reduce((sum, ref) => sum + ref.bytes, 0) > ARCHIVE_LIMIT) throw {code:'archive-size'};
    const owned = new Set<string>(), archive = await new Archive(ctx, 'files.zip', owned, level as 0|1|6|9).open(), names = new Set<string>();
    try {
      for (let i=0; i<request.inputs.length; i++) {
        const ref = request.inputs[i]!, path = safePath(ref.name), original = keep ? path : path.split('/').at(-1)!;
        let name = original, suffix = 2;
        while (names.has(name)) { const slash = original.lastIndexOf('/'), dot = original.lastIndexOf('.'), at = dot > slash ? dot : original.length; name = `${original.slice(0,at)} (${suffix++})${original.slice(at)}`; }
        names.add(name); await archive.entry(name, chunks(ctx, ref)); ctx.report({stage:'zip',done:i+1,total:request.inputs.length});
      }
      const output = await archive.finish(); check(ctx); return {outputs:[output]};
    } catch(error) { for(const id of owned)await ctx.files.remove(id); throw error; } finally { archive.stop(); }
  },
  async inspect(request, ctx) {
    validate(request,true); const { entries, skippedEntries } = await readArchive(ctx,request.inputs[0]!,ARCHIVE_LIMIT,{skipUnsafe:true});
    const page=Number(request.params.page??0);if(!Number.isInteger(page)||page<0||page>Math.max(0,Math.ceil(entries.length/100)-1))throw {code:'invalid-options'};
    return {outputs:[],summary:{entries:entries.slice(page*100,(page+1)*100).map((entry,index)=>({index:page*100+index,name:entry.name,size:entry.size,compressed:entry.compressed,directory:entry.directory})),totalEntries:entries.length,fileIndices:entries.flatMap((entry,index)=>entry.directory?[]:[index]),skippedEntries}};
  },
  async extract(request, ctx) {
    validate(request,true); const ref=request.inputs[0]!, {entries,skippedEntries}=await readArchive(ctx,ref,ARCHIVE_LIMIT,{skipUnsafe:true});
    let selected: unknown; try {selected=JSON.parse(String(request.params.selected ?? '[]'));} catch {throw {code:'invalid-options'};}
    if (!Array.isArray(selected) || !selected.length || selected.length>10_000 || new Set(selected).size!==selected.length || selected.some(n=>!Number.isInteger(n)||n<0||n>=entries.length||entries[n]!.directory)) throw {code:'invalid-options'};
    const owned=new Set<string>();
    try {
      const outputs=[];
      for(const index of selected as number[]) {
        const entry=entries[index]!,sink=await new Sink(ctx,{name:entry.name,type:'application/octet-stream'},owned).open();
        for await(const part of entryChunks(ctx,ref,entry))await sink.push(part);
        outputs.push(await sink.finish());ctx.report({stage:'extract',done:outputs.length,total:selected.length});
      }
      check(ctx);return {outputs,summary:{skippedEntries}};
    } catch(error) {for(const id of owned)await ctx.files.remove(id);throw error;}
  },
} };
