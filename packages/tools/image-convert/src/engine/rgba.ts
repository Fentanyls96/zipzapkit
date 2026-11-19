import type { RasterImage } from '@repo/core/contract';

export type Size = Pick<RasterImage, 'width' | 'height'>;

export function rgb(hex: string) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)) as [number, number, number];
}

export function surface({ width, height }: Size, colour?: string): RasterImage {
  const data = new Uint8Array(width * height * 4);
  if (colour) {
    data.set([...rgb(colour), 255]);
    for (let written = 4; written < data.length; written *= 2) {
      data.copyWithin(written, 0, Math.min(written, data.length - written));
    }
  }
  return { width, height, data };
}

export function region(source: RasterImage, x: number, y: number, width: number, height: number): RasterImage {
  if (width === source.width && height === source.height) return source;
  const target = surface({ width, height });
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * source.width + x) * 4;
    target.data.set(source.data.subarray(start, start + width * 4), row * width * 4);
  }
  return target;
}

export function composite(target: RasterImage, index: number, source: RasterImage, offset: number, opacity: number) {
  const alpha = source.data[offset + 3]! * opacity / 255;
  if (!alpha) return;
  const retained = target.data[index + 3]! / 255 * (1 - alpha);
  const combined = alpha + retained;
  for (let channel = 0; channel < 3; channel++) {
    target.data[index + channel] = Math.round((target.data[index + channel]! * retained + source.data[offset + channel]! * alpha) / combined);
  }
  target.data[index + 3] = Math.round(combined * 255);
}

export function place(target: RasterImage, source: RasterImage, x: number, y: number, blend = false) {
  const width = Math.min(source.width, target.width - x), height = Math.min(source.height, target.height - y);
  if (width <= 0 || height <= 0) return;
  for (let row = 0; row < height; row++) {
    const start = row * source.width * 4, end = start + width * 4;
    const offset = ((y + row) * target.width + x) * 4;
    if (blend) {
      for (let i = start; i < end; i += 4) composite(target, offset + i - start, source, i, 1);
    } else target.data.set(source.data.subarray(start, end), offset);
  }
}

export function fitScale({ width, height }: Size, pixels: number, side = Infinity) {
  // A rounded output keeps at least one pixel on each side, even at extreme ratios.
  return Math.min(1, Math.sqrt(pixels / width / height), pixels / Math.max(width, height), side / Math.max(width, height));
}

export const scaledSize = ({ width, height }: Size, factor: number): Size => ({
  width: Math.max(1, Math.floor(width * factor)),
  height: Math.max(1, Math.floor(height * factor)),
});
