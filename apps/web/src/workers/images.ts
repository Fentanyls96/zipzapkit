import { engine } from '@repo/image-convert/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';

bootBrowserToolWorker(engine, { port: self, svg: true });
