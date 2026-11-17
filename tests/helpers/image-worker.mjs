import { parentPort } from 'node:worker_threads';
import { engine } from '@repo/image-convert/engine';
import { bootToolWorker } from '@repo/core/runtime';
import { createNodeImageCodec } from '@repo/core/node';
bootToolWorker(engine,{port:parentPort,image:createNodeImageCodec()});
