import type { AssetLoader, Capabilities, ImageCodec, PageRasterizer, ToolEngine } from '../contract.js';
import { RejectingAssetLoader } from '../platform/memory.js';
import { exposeEngine } from './index.js';
import { createRemoteFileStore } from './files.js';
import { listen, type MessagePortLike } from './port.js';

/** Shared worker lifecycle. The host owns the store and sends init once. */
export function bootToolWorker(engine: ToolEngine, options: {port: MessagePortLike; ready?: Promise<unknown>; assets?: AssetLoader; image?: ImageCodec; pages?: PageRasterizer}): () => void {
  const {port} = options;
  const ready = Promise.resolve(options.ready);
  // Dependency loading may fail before the host has sent init.
  void ready.catch(() => {});
  const features = new Set<string>();
  let expiresAt: number | null = null;
  const update = (message: { features?: unknown; expiresAt?: unknown }) => {
    features.clear();
    if (Array.isArray(message.features)) for (const id of message.features) if (typeof id === 'string') features.add(id);
    expiresAt = message.expiresAt === null || message.expiresAt === undefined ? null :
      typeof message.expiresAt === 'number' && Number.isSafeInteger(message.expiresAt) ? message.expiresAt : 0;
  };
  let initialized = false, disposed = false;
  let files: ReturnType<typeof createRemoteFileStore> | undefined;
  let stopEngine: (() => void) | undefined;
  const stop = listen(port, message => {
    if (message?.kind === 'entitlements' && initialized && Array.isArray(message.features)) {
      update(message);
    }
    if (message?.kind !== 'init' || initialized) return;
    initialized = true;
    update(message);
    void (async () => {
      try {
        await ready;
        if (disposed) return;
        files = createRemoteFileStore(port);
        stopEngine = exposeEngine(engine,port,{files,assets:options.assets ?? new RejectingAssetLoader(), ...(options.image ? { image: options.image } : {}), ...(options.pages ? { pages: options.pages } : {}),
          entitlements:{has:id => (expiresAt === null || Date.now() < expiresAt * 1000) && features.has(id)},capabilities:message.capabilities as Capabilities});
        port.postMessage({kind:'ready'});
      } catch { if (!disposed) port.postMessage({kind:'boot-error',code:'internal-error'}); }
    })();
  });
  return () => {disposed = true; stop(); stopEngine?.(); files?.dispose();};
}
