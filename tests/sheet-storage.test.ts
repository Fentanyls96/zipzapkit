import { expect, it, vi } from 'vitest';
import { MessageChannel } from 'node:worker_threads';
import { OpfsFileStore } from '@repo/core/browser';
import { createRemoteFileStore, exposeFileStore, ownedFiles } from '@repo/core/runtime';
import { MemoryFileStore } from '@repo/core/memory';
class FileHandle {
  kind='file';data=new Uint8Array();fail=false;
  constructor(readonly name:string){}
  async getFile(){return new File([new Uint8Array(this.data)],this.name);}
  async createWritable() {
    let chunks: Uint8Array[] = [];
    let cursor = 0;
    return {
      write: async (chunk: string | Uint8Array | { type: 'write'; position: number; data: Uint8Array }) => {
        if (this.fail) throw Error('quota');
        if (typeof chunk === 'object' && 'position' in chunk) {
          expect(chunk.position).toBe(cursor);
        }
        const data = typeof chunk === 'string' ? new TextEncoder().encode(chunk) :
          chunk instanceof Uint8Array ? chunk : chunk.data;
        chunks.push(data.slice());
        cursor += data.length;
      },
      close: async () => {
        this.data = new Uint8Array(cursor);
        let offset = 0;
        for (const chunk of chunks) { this.data.set(chunk, offset); offset += chunk.length; }
      },
      abort: async () => { chunks = []; },
    };
  }
}
class Directory {
  kind='directory';children=new Map<string,Directory|FileHandle>();
  async getDirectoryHandle(name:string,{create=false}={}){let item=this.children.get(name);if(!item&&create){item=new Directory();this.children.set(name,item);}if(!(item instanceof Directory))throw Error('missing');return item;}
  async getFileHandle(name:string,{create=false}={}){let item=this.children.get(name);if(!item&&create){item=new FileHandle(name);this.children.set(name,item);}if(!(item instanceof FileHandle))throw Error('missing');return item;}
  async *entries(){yield* this.children.entries();}
  async removeEntry(name:string){this.children.delete(name);}
}
it('streams intake slices, remote reads and writes, and downloads a file without reading it into JS memory',async()=>{
  const root=new Directory(),store=new OpfsFileStore({getDirectory:async()=>root as unknown as FileSystemDirectoryHandle}),owned=new Set<string>(),{port1,port2}=new MessageChannel(),remote=createRemoteFileStore(port2),stop=exposeFileStore(ownedFiles(store,ref=>owned.add(ref.id),id=>owned.delete(id)),port1);
  try{
    const file=new File([new Uint8Array(1_500_000).fill(97)],'large.csv'),whole=vi.spyOn(file,'arrayBuffer');Object.defineProperty(file,'webkitRelativePath',{value:'Folder/large.csv'});const ref=await store.importFile(file,'text/csv');expect(ref.name).toBe('Folder/large.csv');expect(whole).not.toHaveBeenCalled();expect(ref.bytes).toBe(1_500_000);
    expect(await remote.readRange(ref,99,7)).toEqual(new Uint8Array(7).fill(97));const out=await remote.begin({name:'out.csv',type:'text/csv'});expect(owned.has(out.id)).toBe(true);
    await remote.append(out,new Uint8Array([1,2]));await remote.append(out,new Uint8Array([3,4]));const done=await remote.finish(out);expect(done.bytes).toBe(4);const read=vi.spyOn(store,'read');expect(new Uint8Array(await (await store.blob(done)).arrayBuffer())).toEqual(new Uint8Array([1,2,3,4]));expect(read).not.toHaveBeenCalled();
    await remote.remove(done.id);expect(owned.has(done.id)).toBe(false);
    await expect(store.importFile(file,'text/csv',()=>true)).rejects.toMatchObject({code:'cancelled'});expect((await (await root.getDirectoryHandle('sessions')).getDirectoryHandle(store.sessionId)).children.size).toBe(2);
  }finally{remote.dispose();stop();port1.close();port2.close();await store.dispose();}
});
it('reports storage exhaustion through the worker channel and removes an unfinished output',async()=>{
  const store=new MemoryFileStore(),{port1,port2}=new MessageChannel(),stop=exposeFileStore(store,port1),remote=createRemoteFileStore(port2);
  try{const ref=await remote.begin({name:'large.csv',type:'text/csv'});await expect(remote.append(ref,new Uint8Array(8_000_001))).rejects.toMatchObject({code:'storage-required'});await remote.remove(ref.id);await expect(remote.finish(ref)).rejects.toMatchObject({code:'file-unavailable'});}
  finally{remote.dispose();stop();port1.close();port2.close();}
});
