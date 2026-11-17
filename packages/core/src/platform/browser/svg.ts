import type { RasterImage } from '../../contract.js';
import { listen, type MessagePortLike } from '../../runtime/port.js';
import { MAX_IMAGE_PIXELS } from './image.js';

export type SvgRasterizer = (sanitized: Uint8Array) => Promise<RasterImage>;

/** Only worker-sanitized SVG reaches this port. No original file is opened here. */
export const rasterizeSvg: SvgRasterizer = async sanitized => {
  const url = URL.createObjectURL(new Blob([new Uint8Array(sanitized)], { type: 'image/svg+xml' }));
  const image = new Image();
  let canvas: HTMLCanvasElement | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject({ code: 'image-invalid' });
      image.src = url;
    });
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS) throw { code: 'image-too-large' };
    canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw { code: 'codec-unavailable' };
    context.drawImage(image, 0, 0, width, height);
    return { width, height, data: new Uint8Array(context.getImageData(0, 0, width, height).data) };
  } finally {
    image.onload = image.onerror = null;
    image.src = '';
    URL.revokeObjectURL(url);
    if (canvas) canvas.width = canvas.height = 0;
  }
};

export function exposeSvgRasterizer(port: MessagePortLike, rasterize: SvgRasterizer = rasterizeSvg): () => void {
  let disposed = false;
  const stop = listen(port, message => {
    if (message?.channel !== 'svg' || message.kind !== 'request') return;
    void (async () => {
      try {
        const result = await rasterize(message.bytes);
        if (!disposed) port.postMessage({ channel: 'svg', kind: 'response', id: message.id, result });
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (!disposed) port.postMessage({ channel: 'svg', kind: 'response', id: message.id, error: { code: code === 'image-too-large' || code === 'codec-unavailable' ? code : 'image-invalid' } });
      }
    })();
  });
  return () => { disposed = true; stop(); };
}

export function createRemoteSvgRasterizer(port: MessagePortLike): { rasterize: SvgRasterizer; dispose(): void } {
  const pending = new Map<string, { resolve(image: RasterImage): void; reject(error: unknown): void }>();
  let disposed = false;
  const stop = listen(port, message => {
    if (message?.channel !== 'svg' || message.kind !== 'response') return;
    const task = pending.get(message.id);
    if (!task) return;
    pending.delete(message.id);
    if (message.error) task.reject(message.error); else task.resolve(message.result);
  });
  return {
    rasterize(bytes) {
      if (disposed) return Promise.reject({ code: 'cancelled' });
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        port.postMessage({ channel: 'svg', kind: 'request', id, bytes });
      });
    },
    dispose() { disposed = true; stop(); for (const task of pending.values()) task.reject({ code: 'cancelled' }); pending.clear(); },
  };
}
