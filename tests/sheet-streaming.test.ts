import { expect, it, vi } from 'vitest';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createEngineClient, exposeFileStore, type MessagePortLike } from '@repo/core/runtime';
import { DiskFiles } from './helpers/sheet-disk';
import { CSV } from '../packages/tools/sheet-kit/src/engine/tables';
import { CHUNK } from '../packages/tools/sheet-kit/src/engine/io';
import { engine } from '../packages/tools/sheet-kit/src/engine';
import { RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
async function fixture(files:DiskFiles,rows=80000){const ref=await files.begin({name:'generated.csv',type:CSV});const file=await open(files.path(ref.id),'w');try{await file.write('zip,id,note\r\n');for(let n=0;n<rows;n+=500){const block=Array.from({length:Math.min(500,rows-n)},(_,i)=>`00123,${String(n+i).padStart(16,'0')},${'cell'.repeat(24)}\r\n`).join('');await file.write(block);}}finally{await file.close();}return files.finish(ref);}
it('converts a generated multi-chunk file across a real worker with bounded memory, progress and cancellation',async()=>{
  const directory=await mkdtemp(resolve('.sheet-stream-')),files=new DiskFiles(directory),ref=await fixture(files);
  const worker=new Worker(new URL('./helpers/sheet-worker.mjs',import.meta.url),{execArgv:['--import','tsx'],resourceLimits:{maxOldGenerationSizeMb:96}});
  const listeners=new Map<Function,(data:unknown)=>void>(),port:MessagePortLike={postMessage:message=>worker.postMessage(message),addEventListener(_type,listener){const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);},removeEventListener(_type,listener){const fn=listeners.get(listener);if(fn)worker.off('message',fn);}};
  const client=createEngineClient(port),stop=exposeFileStore(files,port);let peakGrowth=0;
  worker.on('message',message=>{if(message.kind==='test-memory')peakGrowth=message.growth;});
  try{
    const ready=new Promise<void>((resolve,reject)=>{worker.on('message',m=>{if(m.kind==='ready')resolve();});worker.once('error',reject);});worker.postMessage({kind:'init',features:[],capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1}});await ready;
    const progress:number[]=[];const result=await client.run('csv-json',{inputs:[ref],params:{}},p=>progress.push(p.done??0));expect(result.summary).toMatchObject({rows:80000,columns:3});expect(result.outputs[0]!.bytes).toBeGreaterThan(ref.bytes);expect(progress.length).toBeGreaterThan(100);
    expect(files.wholeReads).toBe(0);expect(files.wholeWrites).toBe(0);expect(files.maxRead).toBeLessThanOrEqual(CHUNK);expect(files.maxWrite).toBeLessThan(2*CHUNK);expect(files.maxActiveWrites).toBe(1);expect(peakGrowth).toBeLessThan(32*1024*1024);
    const stopped=new Promise<void>(resolve=>{worker.on('message',m=>{if(m.channel==='engine'&&m.kind==='error'&&m.error.code==='cancelled')resolve();});});
    const task=client.run('csv-json',{inputs:[ref],params:{}},p=>{if((p.done??0)>CHUNK*2)task.cancel();});await expect(task).rejects.toMatchObject({code:'cancelled'});await stopped;expect(files.refs.size).toBe(2);
  }finally{client.dispose();stop();await worker.terminate();await rm(directory,{recursive:true,force:true});}
},20000);
it('streams CSV to XLSX with no whole input read or whole output write',async()=>{
  const directory=await mkdtemp(resolve('.sheet-xlsx-')),files=new DiskFiles(directory),ref=await fixture(files,10000);
  try{
    const result=await engine.operations['csv-xlsx']!({inputs:[ref],params:{}},{files,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()});
    expect(result.summary).toMatchObject({rows:10000});expect(files.wholeReads).toBe(0);expect(files.wholeWrites).toBe(0);expect(files.maxRead).toBeLessThanOrEqual(CHUNK);expect(files.maxWrite).toBeLessThan(2*CHUNK);
  }finally{await rm(directory,{recursive:true,force:true});}
},10000);
