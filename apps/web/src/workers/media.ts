import { engine, prepareFlacEncoder } from '@repo/media-kit/engine';
import { bootToolWorker } from '@repo/core/runtime';

// A FLAC preset has already selected its output. Prepare it before the drop
// target is enabled, so encoding can start with the network disconnected.
const ready = new Promise<void>(resolve => {
  const prepare = (event: MessageEvent) => {
    if (event.data?.kind !== 'init') return;
    self.removeEventListener('message', prepare);
    if (event.data.prepareFlac) void prepareFlacEncoder().then(resolve, () => resolve());
    else resolve();
  };
  self.addEventListener('message', prepare);
});
bootToolWorker(engine, { port: self, ready });
