import {parentPort} from 'node:worker_threads';
import {engine} from '../src/engine/index.ts';
import {bootToolWorker} from '@repo/core/runtime';
parentPort.once('message',({port})=>bootToolWorker(engine,{port}));
