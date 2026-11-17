import { expect, it, vi } from 'vitest';
import { Worker } from 'node:worker_threads';
import { createEngineClient, exposeFileStore, type MessagePortLike } from '@repo/core/runtime';
import { MemoryFileStore } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';

it('passes the image codec through generic boot and converts over an actual worker boundary',async()=>{
  const worker=new Worker(new URL('./helpers/image-worker.mjs',import.meta.url),{execArgv:['--import','tsx']});
  const port:MessagePortLike={postMessage:message=>worker.postMessage(message),addEventListener:(_type,listener)=>worker.on('message',listener as never),removeEventListener:()=>{}};
  // Node Worker uses raw message values; adapt its EventEmitter to the shared port.
  const listeners=new Map<Function,(data:unknown)=>void>();
  port.addEventListener=(_type,listener)=>{const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);};
  port.removeEventListener=(_type,listener)=>{const fn=listeners.get(listener);if(fn)worker.off('message',fn);};
  const files=new MemoryFileStore(),stop=exposeFileStore(files,port),client=createEngineClient(port),codec=createNodeImageCodec();
  try {
    const ready=new Promise<void>((resolve,reject)=>{worker.on('message',value=>{if(value.kind==='ready')resolve();});worker.once('error',reject);});
    worker.postMessage({kind:'init',capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},features:[]});await ready;
    const png=await codec.encode({width:2,height:1,data:new Uint8Array([1,2,3,255,4,5,6,128])},{type:'image/png'});
    const input=await files.write(png,{type:'image/png',name:'worker.png'});
    const support=await client.run('capabilities',{inputs:[],params:{}});expect(support.summary).toEqual({decodes:['image/png'],encodes:['image/png']});
    const result=await client.run('convert',{inputs:[input],params:{format:'image/png',resize:true,maxWidth:1,maxHeight:1}});
    expect(await codec.decode(await files.read(result.outputs[0]!),'image/png')).toMatchObject({width:1,height:1});
    const writes=vi.spyOn(files,'write');
    const cancelled=new Promise<void>(resolve=>{worker.on('message',value=>{if(value.channel==='engine'&&value.kind==='error'&&value.error.code==='cancelled')resolve();});});
    const task=client.run('convert',{inputs:Array(20).fill(input),params:{format:'image/png'}},value=>{if(value.stage==='file-complete')task.cancel();});
    await expect(task).rejects.toEqual({code:'cancelled'});await cancelled;
    expect(writes).toHaveBeenCalled();
    for(const call of writes.mock.results)if(call.type==='return'){const ref=await call.value;await expect(files.read(ref)).rejects.toEqual({code:'file-not-found'});}
  }finally{client.dispose();stop();await worker.terminate();}
},10000);
