import { engine } from '@repo/zip-kit/engine';
import { bootToolWorker } from '@repo/core/runtime';
bootToolWorker(engine,{port:self});
