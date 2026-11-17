import {Worker} from 'node:worker_threads';
import {expect,it,vi} from 'vitest';
import {createEngineClient,exposeFileStore,type MessagePortLike} from '@repo/core/runtime';
import {MemoryFileStore} from '@repo/core/memory';
import {unzipSync} from 'fflate';
import {imageProbes} from '../packages/core/src/platform/browser/image-probes';
it.each(['hash','remove-details','sort','filter','compare','join'])('executes %s through chunked FileStore RPC in a real worker',async operation=>{
 const tool=operation==='hash'?'file-hash':operation==='remove-details'?'image-convert':'sheet-kit';
 const worker=new Worker(new URL('./helpers/wave3-worker.mjs',import.meta.url),{execArgv:['--import','tsx'],workerData:{tool}}),listeners=new Map<Function,(data:unknown)=>void>();
 const port:MessagePortLike={postMessage:message=>worker.postMessage(message),addEventListener(_type,listener){const fn=(data:unknown)=>listener({data});listeners.set(listener,fn);worker.on('message',fn);},removeEventListener(_type,listener){const fn=listeners.get(listener);if(fn)worker.off('message',fn);}};
 const files=new MemoryFileStore(),stop=exposeFileStore(files,port),client=createEngineClient(port);
 try{const ready=new Promise<void>((resolve,reject)=>{worker.on('message',value=>{if(value.kind==='ready')resolve();});worker.once('error',reject);});worker.postMessage({kind:'init',features:[],capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1}});await ready;
 const data=operation==='remove-details'?new Uint8Array(Buffer.from(imageProbes['image/png']!,'base64')):new TextEncoder().encode(operation==='hash'?'abc':'id,name\n002,Bo\n001,Ada\n'),type=operation==='remove-details'?'image/png':operation==='hash'?'application/octet-stream':'text/csv',a=await files.write(data,{name:'a',type}),inputs=operation==='compare'||operation==='join'?[a,await files.write(data,{name:'b',type})]:[a],read=vi.spyOn(files,'read');
 const params=operation==='sort'?{header:'yes',sortKeys:'[{"column":"#0","type":"text","direction":"asc"}]'}:operation==='filter'?{header:'yes',columns:'["#1"]'}:operation==='compare'||operation==='join'?{header:'yes',key:'#0',rightKey:'#0'}:{};
 const result=await client.run(operation,{inputs,params});expect(read).not.toHaveBeenCalled();expect(result.outputs).toHaveLength(1);
 if(operation==='hash')expect(result.summary).toMatchObject({rows:[{value:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'}]});
 if(operation==='join')expect(Object.keys(unzipSync(await files.read(result.outputs[0]!)))).toEqual(['joined.csv','keys.csv']);
 }finally{client.dispose();stop();await worker.terminate();}
},10000);
