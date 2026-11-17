import { parentPort, workerData } from 'node:worker_threads';
import { bootToolWorker } from '@repo/core/runtime';
import { createNodeImageCodec } from '@repo/core/node';
const {engine}=await import(`@repo/${workerData.tool}/engine`);
bootToolWorker(engine,{port:parentPort,image:createNodeImageCodec()});
