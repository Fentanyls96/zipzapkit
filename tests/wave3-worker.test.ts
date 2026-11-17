import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { expect,it,vi } from 'vitest';
import { createEngineClient,exposeFileStore,type MessagePortLike } from '@repo/core/runtime';
import { MemoryFileStore } from '@repo/core/memory';
import { unzipSync } from 'fflate';
it.each(['zip-kit','doc-text','image-convert'])('runs %s unchanged inside a real Node worker',async(tool)=>{
 const worker=new Worker(new URL('./helpers/wave3-worker.mjs',import.meta.url),{execArgv:['--import','tsx'],workerData:{tool}}),listeners=new Map<Function,(data:unknown)=>void>();
 const port:MessagePortLike={postMessage:m=>worker.postMessage(m),addEventListener(_type,listener){const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);},removeEventListener(_type,listener){const fn=listeners.get(listener);if(fn)worker.off('message',fn);}};
 const files=new MemoryFileStore(),stop=exposeFileStore(files,port),client=createEngineClient(port);
 try{
  const ready=new Promise<void>((resolve,reject)=>{worker.on('message',value=>{if(value.kind==='ready')resolve();});worker.once('error',reject);});worker.postMessage({kind:'init',features:[],capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1}});await ready;
  if(tool==='zip-kit'){
   const ref=await files.write(new Uint8Array(200_000).fill(7),{name:'folder/data.bin',type:'application/octet-stream'}),read=vi.spyOn(files,'read');
   const made=await client.run('zip',{inputs:[ref],params:{level:0}});expect(read).not.toHaveBeenCalled();const zipped=await files.read(made.outputs[0]!);expect(unzipSync(zipped)['folder/data.bin']).toHaveLength(200_000);
   const out=await client.run('extract',{inputs:made.outputs,params:{selected:'[0]'}});expect(await files.read(out.outputs[0]!)).toHaveLength(200_000);
   const cleaned:string[]=[],remove=vi.spyOn(files,'remove').mockImplementation(async id=>{cleaned.push(id);MemoryFileStore.prototype.remove.call(files,id);});
   const completed=new Promise<void>(resolve=>worker.on('message',value=>{if(value.channel==='engine'&&value.kind==='error'&&value.error.code==='cancelled')resolve();}));
   const task=client.run('zip',{inputs:Array(20).fill(ref),params:{level:0}},()=>task.cancel());await expect(task).rejects.toMatchObject({code:'cancelled'});await completed;expect(remove).toHaveBeenCalled();for(const id of cleaned)await expect(files.read({id,type:'',name:'',bytes:0})).rejects.toMatchObject({code:'file-not-found'});
  } else if(tool==='doc-text') {
   const ref=await files.write(new Uint8Array(await readFile('packages/tools/doc-text/fixtures/content.docx')),{name:'content.docx',type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),out=await client.run('word',{inputs:[ref],params:{format:'md'}});expect(Object.keys(unzipSync(await files.read(out.outputs[0]!)))).toContain('document.md');
  } else {
   const ref=await files.write(new Uint8Array(await readFile('packages/tools/image-convert/fixtures/rgba-metadata.png')),{name:'image.png',type:'image/png'}),out=await client.run('rotate',{inputs:[ref],params:{mode:'rotate',angle:'90'}});expect(out.summary).toEqual({width:2,height:4});
  }
 }finally{client.dispose();stop();await worker.terminate();}
},10000);

it('executes the shared independent runner inside a real worker, with progress and isolated failures',async()=>{
 const worker=new Worker(new URL('./helpers/wave3-worker.mjs',import.meta.url),{execArgv:['--import','tsx'],workerData:{tool:'doc-text'}}),listeners=new Map<Function,(data:unknown)=>void>();
 const port:MessagePortLike={postMessage:m=>worker.postMessage(m),addEventListener(_type,listener){const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);},removeEventListener(_type,listener){const fn=listeners.get(listener);if(fn)worker.off('message',fn);}};
 const files=new MemoryFileStore(),stop=exposeFileStore(files,port),client=createEngineClient(port);
 try {
  const ready=new Promise<void>((resolve,reject)=>{worker.on('message',value=>{if(value.kind==='ready')resolve();});worker.once('error',reject);});worker.postMessage({kind:'init',features:[],capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1}});await ready;
  const data=new Uint8Array(await readFile('packages/tools/doc-text/fixtures/text.docx')),type='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const inputs=await Promise.all([data,new Uint8Array(),data].map((data,i)=>files.write(data,{name:`${i}.docx`,type}))),progress=vi.fn();
  const result=await client.run('__for-each',{inputs,params:{operation:'word',options:{format:'text'}}},progress);
  expect(result.summary).toMatchObject({completed:2,failed:1});expect(result.outputs).toHaveLength(3);expect(progress).toHaveBeenLastCalledWith({stage:'files',done:3,total:3});expect(Object.keys(unzipSync(await files.read(result.outputs.at(-1)!)))).toEqual(['0.txt','2.txt']);
 }finally {client.dispose();stop();await worker.terminate();}
},10000);
