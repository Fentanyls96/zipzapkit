import { engine } from '@repo/sheet-kit/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';

bootBrowserToolWorker(engine, { port: self });
