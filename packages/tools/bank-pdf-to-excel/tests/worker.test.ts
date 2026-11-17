import {it,expect,vi} from 'vitest';
import {Worker,MessageChannel} from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import {MemoryFileStore} from '@repo/core/memory';
import {bootToolWorker,createEngineClient,exposeFileStore} from '@repo/core/runtime';
it('parses and exports in a real worker using generic boot and entitlement updates',async()=>{
  const worker=new Worker(new URL('./worker.mjs',import.meta.url),{execArgv:['--import','tsx']});
  const {port1,port2}=new MessageChannel();const files=new MemoryFileStore();
  const stop=exposeFileStore(files,port1),client=createEngineClient(port1);
  worker.postMessage({port:port2},[port2]);
  try {
    const ready=new Promise<void>((resolve,reject)=>{port1.on('message',message=>{if(message.kind==='ready')resolve();});worker.once('error',reject);});
    port1.postMessage({kind:'init',features:[],capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1}});await ready;
    const input=await files.write(new Uint8Array(await readFile(new URL('../fixtures/statement.pdf',import.meta.url))),{type:'application/pdf',name:'fictional.pdf'});
    const parsed=await client.run('parse',{inputs:[input],params:{}});
    expect(parsed.summary).toMatchObject({rowCount:12,checkStatus:'passed'});
    const free=await client.run('export',{inputs:parsed.outputs,params:{format:'xlsx'}});
    expect(free.summary).toEqual({exportedRows:6,totalRows:12,truncated:true});
    expect([...(await files.read(free.outputs[0]!)).slice(0,2)]).toEqual([80,75]);
    port1.postMessage({kind:'entitlements',features:['export-all-pages','redact']});
    const full=await client.run('export',{inputs:parsed.outputs,params:{format:'csv',redact:true}});
    expect(full.summary).toEqual({exportedRows:12,totalRows:12,truncated:false});
    const data=JSON.parse(new TextDecoder().decode(await files.read(parsed.outputs[0]!)));
    const manual={version:1,width:data.pages[0].width,columns:data.pages[0].columns.map((column:{role:string;xMin:number;xMax:number})=>({role:column.role==='debit' ? 'credit' : column.role==='credit' ? 'debit' : column.role,xMin:column.xMin,xMax:column.xMax}))};
    const layout=await files.write(new TextEncoder().encode(JSON.stringify(manual)),{type:'application/x-statement-columns+json',name:'columns.json'});
    const corrected=await client.run('parse',{inputs:[input,layout],params:{}});
    const table=JSON.parse(new TextDecoder().decode(await files.read(corrected.outputs[0]!)));
    expect(table.rows.map((row:{debit:number|null;credit:number|null})=>[row.debit,row.credit])).toEqual(data.rows.map((row:{debit:number|null;credit:number|null})=>[row.credit,row.debit]));
    const preview=await client.run('inspect',{inputs:[input],params:{}});
    expect(JSON.parse(new TextDecoder().decode(await files.read(preview.outputs[0]!)))).toHaveLength(2);

  }finally{client.dispose();stop();port1.close();await worker.terminate();}
},15000);
it('waits for dependencies, handles updates during boot, ignores duplicate init and disposes',async()=>{
  const {port1,port2}=new MessageChannel();let release!:()=>void;
  const ready=new Promise<void>(resolve=>{release=resolve;});
  const stop=bootToolWorker({operations:{async probe(_,ctx){return {outputs:[],summary:{unlocked:ctx.entitlements.has('all')}};}}},{port:port2,ready});
  const client=createEngineClient(port1);let readyCount=0;
  const observed=new Promise<void>(resolve=>port1.on('message',message=>{if(message.kind==='ready'){readyCount++;resolve();}}));
  try {
    port1.postMessage({kind:'init',features:[],capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1}});
    port1.postMessage({kind:'entitlements',features:['all']});
    port1.postMessage({kind:'init',features:[]});
    await new Promise(resolve=>setTimeout(resolve,10));expect(readyCount).toBe(0);release();await observed;
    expect((await client.run('probe',{inputs:[],params:{}})).summary).toEqual({unlocked:true});expect(readyCount).toBe(1);
  }finally{client.dispose();stop();port1.close();port2.close();}
});
it('reports initialization failure without disclosing dependency error text',async()=>{
  const {port1,port2}=new MessageChannel();
  const stop=bootToolWorker({operations:{}},{port:port2,ready:Promise.reject(new Error('private dependency detail'))});
  try {
    const result=new Promise(resolve=>port1.once('message',resolve));
    port1.postMessage({kind:'init',features:[],capabilities:{}});
    expect(await result).toEqual({kind:'boot-error',code:'internal-error'});
  }finally{stop();port1.close();port2.close();}
});

it('enforces token expiry inside the worker even when the host sends no expiry update',async()=>{
  const {port1,port2}=new MessageChannel();
  let now=1_800_000_000_000;
  const clock=vi.spyOn(Date,'now').mockImplementation(()=>now);
  const stop=bootToolWorker({operations:{async probe(_,ctx){return {outputs:[],summary:{unlocked:ctx.entitlements.has('redact')}};}}},{port:port2});
  const client=createEngineClient(port1);
  try{
    const ready=new Promise<void>(resolve=>port1.once('message',()=>resolve()));
    port1.postMessage({kind:'init',features:['redact'],expiresAt:now/1000+60,capabilities:{}});await ready;
    expect((await client.run('probe',{inputs:[],params:{}})).summary).toEqual({unlocked:true});
    now+=60000;
    expect((await client.run('probe',{inputs:[],params:{}})).summary).toEqual({unlocked:false});
    port1.postMessage({kind:'entitlements',features:['redact'],expiresAt:now/1000+60});
    expect((await client.run('probe',{inputs:[],params:{}})).summary).toEqual({unlocked:true});
    port1.postMessage({kind:'entitlements',features:['redact'],expiresAt:'invalid'});
    expect((await client.run('probe',{inputs:[],params:{}})).summary).toEqual({unlocked:false});
  }finally{clock.mockRestore();client.dispose();stop();port1.close();port2.close();}
});
