import { engine } from '@repo/text-kit/engine';
import { bootToolWorker } from '@repo/core/runtime';
bootToolWorker(engine, { port: self });
