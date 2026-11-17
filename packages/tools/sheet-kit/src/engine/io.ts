import type { ArtifactRef, EngineContext } from '@repo/core/contract';
import { hasChunks } from '@repo/core/runtime';
import { Zip, ZipDeflate } from 'fflate';
export const CHUNK=65_536;
export function check(ctx:EngineContext){if(ctx.signal.aborted)throw {code:'cancelled'};}
export async function range(ctx:EngineContext,ref:ArtifactRef,offset:number,length:number):Promise<Uint8Array>{
  check(ctx);
  if(hasChunks(ctx.files))return ctx.files.readRange(ref,offset,length);
  if(ref.bytes>8_000_000)throw {code:'storage-required'};
  return (await ctx.files.read(ref)).slice(offset,offset+length);
}
export async function* textChunks(ctx:EngineContext,ref:ArtifactRef,encoding:string){
  const decoder=new TextDecoder(encoding,{fatal:true});
  try{
    for(let offset=0;offset<ref.bytes;offset+=CHUNK){
      check(ctx);const data=await range(ctx,ref,offset,CHUNK);
      ctx.report({stage:'read',done:Math.min(offset+data.length,ref.bytes),total:ref.bytes});
      yield decoder.decode(data,{stream:true});
    }
    yield decoder.decode();
  }catch(error){if((error as {code?:string}).code&&!String((error as {code:string}).code).startsWith('ERR_'))throw error;throw {code:'invalid-encoding'};}
}
/** A backpressured artifact sink. Unfinished files are always owned and removable. */
export class Sink {
  private parts:Uint8Array[]=[];private bytes=0;private ref:ArtifactRef|undefined;
  constructor(readonly ctx:EngineContext,readonly meta:{type:string;name:string},private owned:Set<string>){}
  async open(){check(this.ctx);if(hasChunks(this.ctx.files)){this.ref=await this.ctx.files.begin(this.meta);this.owned.add(this.ref.id);}return this;}
  async push(data:Uint8Array){check(this.ctx);if(!data.length)return;
    if(this.ref && hasChunks(this.ctx.files))await this.ctx.files.append(this.ref,data);
    else{if(this.bytes+data.length>8_000_000)throw {code:'storage-required'};this.parts.push(data.slice());}this.bytes+=data.length;
  }
  async text(text:string){await this.push(new TextEncoder().encode(text));}
  async finish(){check(this.ctx);if(this.ref && hasChunks(this.ctx.files))return this.ctx.files.finish(this.ref);
    const data=new Uint8Array(this.bytes);let offset=0;for(const part of this.parts){data.set(part,offset);offset+=part.length;}
    const ref=await this.ctx.files.write(data,this.meta);this.owned.add(ref.id);this.parts=[];return ref;
  }
}
export class Archive {
  private pending:Uint8Array[]=[];private error:unknown;private zip:Zip;
  private sink:Sink;
  constructor(ctx:EngineContext,name:string,type:string,owned:Set<string>){
    this.sink=new Sink(ctx,{name,type},owned);
    this.zip=new Zip((error,data)=>{if(error)this.error=error;else this.pending.push(data);});
  }
  async open(){await this.sink.open();return this;}
  async drain(){if(this.error)throw this.error;const pending=this.pending.splice(0);for(const chunk of pending)await this.sink.push(chunk);}
  async entry(name:string,source:AsyncIterable<Uint8Array>){
    const file=new ZipDeflate(name,{level:1});this.zip.add(file);
    for await(const chunk of source){file.push(chunk,false);await this.drain();}
    file.push(new Uint8Array(),true);await this.drain();
  }
  async finish(){this.zip.end();await this.drain();return this.sink.finish();}
  stop(){this.zip.terminate();}
}
export async function* one(data:Uint8Array){yield data;}
export async function* artifactChunks(ctx:EngineContext,ref:ArtifactRef){for(let offset=0;offset<ref.bytes;offset+=CHUNK)yield await range(ctx,ref,offset,CHUNK);}
