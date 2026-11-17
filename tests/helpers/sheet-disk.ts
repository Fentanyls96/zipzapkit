import { open, readFile, unlink, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ArtifactRef } from '@repo/core/contract';
import type { ChunkedFileStore } from '@repo/core/runtime';
export class DiskFiles implements ChunkedFileStore {
  maxRead=0;maxWrite=0;wholeReads=0;wholeWrites=0;activeWrites=0;maxActiveWrites=0;
  refs=new Map<string,ArtifactRef>();
  constructor(readonly directory:string){}
  path(id:string){if(!/^[a-z\d-]+$/i.test(id))throw Error('invalid-id');return join(this.directory,id);}
  async write(data:Uint8Array,meta:{name:string;type:string}){this.wholeWrites++;const ref={id:crypto.randomUUID(),...meta,bytes:data.length};await writeFile(this.path(ref.id),data);this.refs.set(ref.id,ref);return ref;}
  async read(ref:ArtifactRef){this.wholeReads++;return new Uint8Array(await readFile(this.path(ref.id)));}
  async readRange(ref:ArtifactRef,offset:number,length:number){this.maxRead=Math.max(this.maxRead,length);const handle=await open(this.path(ref.id),'r');try{const buffer=Buffer.alloc(Math.min(length,Math.max(0,ref.bytes-offset)));await handle.read(buffer,0,buffer.length,offset);return new Uint8Array(buffer);}finally{await handle.close();}}
  async begin(meta:{name:string;type:string}){const ref={id:crypto.randomUUID(),...meta,bytes:0};await writeFile(this.path(ref.id),new Uint8Array());this.refs.set(ref.id,ref);return ref;}
  async append(ref:ArtifactRef,data:Uint8Array){this.maxWrite=Math.max(this.maxWrite,data.length);this.maxActiveWrites=Math.max(this.maxActiveWrites,++this.activeWrites);const handle=await open(this.path(ref.id),'a');try{await handle.write(data);}finally{await handle.close();this.activeWrites--;}}
  async finish(ref:ArtifactRef){const ready={...ref,bytes:(await stat(this.path(ref.id))).size};this.refs.set(ref.id,ready);return ready;}
  async remove(id:string){this.refs.delete(id);await unlink(this.path(id)).catch(()=>{});}
}
