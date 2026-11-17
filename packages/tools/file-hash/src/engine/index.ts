import {sha256,sha512} from '@noble/hashes/sha2.js';
import {sha1} from '@noble/hashes/legacy.js';
import {hasChunks} from '@repo/core/runtime';
import type {ToolEngine,OperationHandler} from '@repo/core/contract';
import {manifest} from '../manifest.js';
const algorithms={sha256,sha1,sha512};
export const hash:OperationHandler=async(request,ctx)=>{
  const algorithm=request.params.algorithm??'sha256',expected=String(request.params.expected??'').trim().toLowerCase();
  if(typeof algorithm!=='string'||!Object.hasOwn(algorithms,algorithm)||Object.keys(request.params).some(key=>!['algorithm','expected'].includes(key)))throw {code:'invalid-options'};
  const kind=algorithm as keyof typeof algorithms,length={sha256:64,sha1:40,sha512:128}[kind];
  if(expected&&!new RegExp(`^[a-f0-9]{${length}}$`).test(expected))throw {code:'invalid-options'};
  if(!request.inputs.length||request.inputs.length>manifest.accepts.maxFiles||request.inputs.some(ref=>!Number.isSafeInteger(ref.bytes)||ref.bytes<0))throw {code:'intake-invalid'};
  const rows=[];
  for(const ref of request.inputs){
    const state=algorithms[kind].create();let fallback:Uint8Array|undefined;
    try{
      if(!hasChunks(ctx.files)){if(ref.bytes>8_000_000)throw {code:'storage-required'};fallback=await ctx.files.read(ref);}
      for(let at=0;at<ref.bytes;at+=65536){
        if(ctx.signal.aborted)throw {code:'cancelled'};
        const size=Math.min(65536,ref.bytes-at),part=hasChunks(ctx.files)?await ctx.files.readRange(ref,at,size):fallback!.subarray(at,at+size);
        if(part.length!==size)throw {code:'file-unavailable'};state.update(part);
        ctx.report({stage:'hash',done:at+size,total:ref.bytes});await new Promise<void>(resolve=>setTimeout(resolve,0));
      }
      if(ctx.signal.aborted)throw {code:'cancelled'};
      const value=Array.from(state.digest(),n=>n.toString(16).padStart(2,'0')).join('');rows.push({id:ref.id,name:ref.name,value,match:expected?value===expected:null});
    }finally{state.destroy();}
  }
  const list=rows.map(row=>`${row.value}  ${row.name.replace(/[\\/\x00-\x1f\x7f]/g,'_')}`).join('\n')+'\n';
  const output=await ctx.files.write(new TextEncoder().encode(list),{name:manifest.content.en.ui.listName!,type:'text/plain'});
  if(ctx.signal.aborted){await ctx.files.remove(output.id);throw {code:'cancelled'};}
  return {outputs:[output],summary:{algorithm,rows}};
};
export const engine:ToolEngine={operations:{hash}};
