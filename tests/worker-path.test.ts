import { it, expect } from 'vitest';
import { Worker, MessageChannel } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { createEngineClient, exposeFileStore } from '../packages/core/src/runtime/index';
import { MemoryFileStore } from '../packages/core/src/platform/memory';
it('reads a main-thread PDF and a worker-created result across an actual worker boundary, twice',async()=>{
  const worker=new Worker(new URL('./helpers/engine-worker.mjs',import.meta.url),{execArgv:['--import','tsx']});
  const {port1,port2}=new MessageChannel();
  const files=new MemoryFileStore();const unexpose=exposeFileStore(files,port1);const client=createEngineClient(port1);
  worker.postMessage({port:port2},[port2]);
  try{
    await new Promise<void>((resolve,reject)=>{worker.on('message',message=>{if(message.kind==='ready')resolve();});worker.once('error',reject);});
    const ref=await files.write(new Uint8Array(await readFile(new URL('../packages/tools/bank-pdf-to-excel/fixtures/statement.pdf',import.meta.url))),{type:'application/pdf',name:'synthetic.pdf'});
    for(let run=0;run<2;run++){
      const progress:unknown[]=[];const result=await client.run('parse',{inputs:[ref],params:{dateOrder:'auto'}},value=>progress.push(value));
      expect(result.summary).toMatchObject({pages:2});expect(progress).toContainEqual({stage:'parse',done:2,total:2});
      const text=JSON.parse(new TextDecoder().decode(await files.read(result.outputs[0]!)));
      expect(text.pages).toHaveLength(2);expect(JSON.stringify(text)).toContain('Willow Vale Bank');
    }
  }finally{client.dispose();unexpose();port1.close();await worker.terminate();}
},10000);
