import { GIFEncoder, applyPalette, quantize } from 'gifenc/dist/gifenc.esm.js';

type Frame = { width: number; height: number; data: Uint8Array };
type Options = { delayMs: number };

export function encodeGif(frames: Frame[], options: Options): Uint8Array;
export function encodeGif(frames: AsyncIterable<Frame>, options: Options): Promise<Uint8Array>;
export function encodeGif(frames: Frame[] | AsyncIterable<Frame>, { delayMs }: Options) {
  const gif = GIFEncoder();
  let index = 0;
  function write({ width, height, data }: Frame) {
    // gifenc reads the backing buffer directly. Give sliced views their own buffer.
    const rgba = data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? data : data.slice();
    const palette = quantize(rgba, 256);
    // GIF delays have centisecond precision. Round cumulative time to avoid drift.
    const start = Math.round(index * delayMs / 10);
    const end = Math.round(++index * delayMs / 10);
    gif.writeFrame(applyPalette(rgba, palette), width, height, {
      palette, delay: (end - start) * 10, repeat: 0,
    });
  }
  function finish() {
    if (!index) throw { code: 'decode-unavailable' };
    gif.finish();
    return gif.bytes();
  }
  if (Array.isArray(frames)) {
    frames.forEach(write);
    return finish();
  }
  return (async () => {
    for await (const frame of frames) write(frame);
    return finish();
  })();
}
