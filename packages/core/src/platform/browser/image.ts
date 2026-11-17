import type { ImageCodec, RasterImage } from '../../contract.js';
import { imageProbes } from './image-probes.js';

export const MAX_IMAGE_PIXELS = 40_000_000;
function canvas(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS) throw { code: 'image-too-large' };
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext('2d');
  if (!context) throw { code: 'codec-unavailable' };
  return { surface, context };
}
function put(image: RasterImage) {
  const result = canvas(image.width, image.height);
  result.context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  return result;
}

/** Call in a worker. Lists are populated only after real decode/encode probes pass. */
export function createBrowserImageCodec(rasterizeSvg?: (sanitized: Uint8Array) => Promise<RasterImage>): ImageCodec & { ready: Promise<void> } {
  const decodes: string[] = [], encodes: string[] = [];
  let nativeSvg = false;
  const codec: ImageCodec & { ready: Promise<void> } = {
    decodes, encodes, ready: Promise.resolve(),
    async decode(bytes, type) {
      if (!decodes.includes(type)) throw { code: 'decode-unsupported' };
      if (type === 'image/svg+xml' && !nativeSvg && rasterizeSvg) return rasterizeSvg(bytes);
      return decode(bytes, type);
    },
    async encode(image, options) {
      if (!encodes.includes(options.type)) throw { code: 'encode-unsupported' };
      const { surface } = put(image);
      const blob = await surface.convertToBlob(options);
      // Browsers may silently fall back to PNG. Never mislabel those bytes.
      if (blob.type !== options.type) throw { code: 'encode-unsupported' };
      return new Uint8Array(await blob.arrayBuffer());
    },
    async resize(image, size) {
      const input = put(image), output = canvas(size.width, size.height);
      output.context.imageSmoothingEnabled = true;
      output.context.imageSmoothingQuality = 'high';
      output.context.drawImage(input.surface, 0, 0, size.width, size.height);
      return { ...size, data: new Uint8Array(output.context.getImageData(0, 0, size.width, size.height).data) };
    },
  };
  async function decode(bytes: Uint8Array, type: string): Promise<RasterImage> {
    // createImageBitmap returns the default (first) animation frame for GIF/AVIF.
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }));
    try {
      const { context } = canvas(bitmap.width, bitmap.height);
      context.drawImage(bitmap, 0, 0);
      return { width: bitmap.width, height: bitmap.height, data: new Uint8Array(context.getImageData(0, 0, bitmap.width, bitmap.height).data) };
    } finally { bitmap.close(); }
  }
  codec.ready = (async () => {
    if (typeof OffscreenCanvas !== 'function') return;
    for (const [type, sample] of Object.entries(imageProbes)) {
      try {
        const image = await decode(Uint8Array.from(atob(sample), char => char.charCodeAt(0)), type);
        if (image.width === 2 && image.height === 2) decodes.push(type);
      } catch { /* This decoder is unavailable in this running browser. */ }
    }
    try {
      const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="black"/></svg>');
      const image = await decode(svg,'image/svg+xml');
      nativeSvg = image.width===2 && image.height===2;
    } catch { /* SVG rendering depends on the platform. */ }
    if (nativeSvg || rasterizeSvg) decodes.push('image/svg+xml');
    for (const type of ['image/png','image/jpeg','image/webp']) {
      try {
        const { surface } = put({ width: 1, height: 1, data: new Uint8Array([120,80,40,255]) });
        const blob = await surface.convertToBlob({ type });
        if (blob.type === type && blob.size > 0) encodes.push(type);
      } catch { /* No encoder for this MIME type. */ }
    }
  })();
  return codec;
}
