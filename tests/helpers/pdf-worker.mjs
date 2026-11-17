import { parentPort } from 'node:worker_threads';
import { engine } from '@repo/pdf-kit/engine';
import { bootToolWorker } from '@repo/core/runtime';
import { createNodeImageCodec } from '@repo/core/node';
const listeners=new Map();
const port={postMessage:message=>parentPort.postMessage(message),addEventListener(_type,listener){const fn=data=>listener({data});listeners.set(listener,fn);parentPort.on('message',fn);},removeEventListener(_type,listener){parentPort.off('message',listeners.get(listener));}};
bootToolWorker(engine,{port,image:createNodeImageCodec(),pages:{async open(){return {async render(page){return {width:1,height:1,data:new Uint8Array([page,0,0,255])};},async close(){}};}}});
