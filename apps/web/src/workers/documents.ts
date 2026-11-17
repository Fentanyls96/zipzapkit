import { engine } from '@repo/doc-text/engine';
import { bootToolWorker } from '@repo/core/runtime';
bootToolWorker(engine,{port:self});
