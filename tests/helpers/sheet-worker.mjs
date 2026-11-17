import { parentPort } from 'node:worker_threads';
import { engine } from '@repo/sheet-kit/engine';
import { bootToolWorker } from '@repo/core/runtime';
const listeners=new Map();
const port={postMessage:message=>parentPort.postMessage(message),addEventListener(_type,listener){const fn=data=>listener({data});listeners.set(listener,fn);parentPort.on('message',fn);},removeEventListener(_type,listener){parentPort.off('message',listeners.get(listener));}};
const measured={operations:Object.fromEntries(Object.entries(engine.operations).map(([id,operation])=>[id,async(request,ctx)=>{
  const start=process.memoryUsage().heapUsed;let peak=start;
  const result=await operation(request,{...ctx,report(progress){peak=Math.max(peak,process.memoryUsage().heapUsed);ctx.report(progress);}});
  parentPort.postMessage({kind:'test-memory',growth:Math.max(0,peak-start)});return result;
}]))};
bootToolWorker(measured,{port});
