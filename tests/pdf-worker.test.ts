import { expect, it, vi } from 'vitest';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { createEngineClient, exposeFileStore, type MessagePortLike } from '@repo/core/runtime';
import { MemoryFileStore } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
it('passes the page port through generic boot, renders across a worker, and accepts cancellation',async()=>{
  const worker=new Worker(new URL('./helpers/pdf-worker.mjs',import.meta.url),{execArgv:['--import','tsx']});
  const listeners=new Map<Function,(data:unknown)=>void>();
  const port:MessagePortLike={postMessage:message=>worker.postMessage(message),addEventListener(_type,listener){const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);},removeEventListener(_type,listener){const fn=listeners.get(listener);if(fn)worker.off('message',fn);}};
  const files=new MemoryFileStore(),stop=exposeFileStore(files,port),client=createEngineClient(port);
  try{
    const ready=new Promise<void>((resolve,reject)=>{worker.on('message',message=>{if(message.kind==='ready')resolve();});worker.once('error',reject);});worker.postMessage({kind:'init',capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},features:[]});await ready;
    const ref=await files.write(new Uint8Array(await readFile(new URL('../packages/tools/pdf-kit/fixtures/mixed.pdf',import.meta.url))),{type:'application/pdf',name:'mixed.pdf'});
    const result=await client.run('images',{inputs:[ref],params:{format:'image/png'}}),zip=unzipSync(await files.read(result.outputs[0]!)),codec=createNodeImageCodec();expect(Object.keys(zip)).toHaveLength(4);expect((await codec.decode(zip['pdf-1-page-3.png']!,'image/png')).data[0]).toBe(3);
    const writes=vi.spyOn(files,'write');
    const stopped=new Promise<void>(resolve=>{worker.on('message',message=>{if(message.channel==='engine'&&message.kind==='error'&&message.error.code==='cancelled')resolve();});});
    const task=client.run('merge',{inputs:[ref,ref],params:{}},progress=>{if(progress.done===1)task.cancel();});await expect(task).rejects.toEqual({code:'cancelled'});await stopped;expect(writes).not.toHaveBeenCalled();
  }finally{client.dispose();stop();await worker.terminate();}
},10000);
