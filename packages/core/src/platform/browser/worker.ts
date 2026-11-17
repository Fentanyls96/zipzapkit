import type { ToolEngine } from '../../contract.js';
import { bootToolWorker } from '../../runtime/boot.js';
import { createBrowserImageCodec } from './image.js';
import { createRemoteSvgRasterizer } from './svg.js';

/** Browser adapter supplies the codec without adding DOM types to the shared runtime. */
export function bootBrowserToolWorker(engine: ToolEngine, options: Parameters<typeof bootToolWorker>[1] & { svg?: boolean }): () => void {
  const svg = options.svg ? createRemoteSvgRasterizer(options.port) : undefined;
  const image = createBrowserImageCodec(svg?.rasterize);
  const stop = bootToolWorker(engine, { ...options, image, ready: Promise.all([options.ready, image.ready]) });
  return () => { stop(); svg?.dispose(); };
}
