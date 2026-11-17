import { parentPort } from 'node:worker_threads';
import { engine } from '@repo/bank-pdf-to-excel/engine';
import { createRemoteFileStore, exposeEngine } from '@repo/core/runtime';
import { RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
parentPort.once('message',({port})=>{
  exposeEngine(engine,port,{
    files:createRemoteFileStore(port),assets:new RejectingAssetLoader(),
    entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},
  });
  parentPort.postMessage({kind:'ready'});
});
