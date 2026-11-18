// Core logic of the Xiaohongshu photo mini tool (minitools/xhs-photo-kb/core.js).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// The tool ships as a classic browser script; load it the way a page would, onto a global object.
const scope: { PhotoCore?: any } = {};
new Function('self', 'module', readFileSync('minitools/xhs-photo-kb/core.js', 'utf8'))(scope, undefined);
const core = scope.PhotoCore;

function jpegWithOrientation(value: number, little: boolean): Uint8Array {
  const u16 = (n: number) => little ? [n & 255, n >> 8] : [n >> 8, n & 255], u32 = (n: number) => little ? [n & 255, (n >> 8) & 255, 0, 0] : [0, 0, (n >> 8) & 255, n & 255];
  const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(value), 0, 0, ...u32(0)];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
}

describe('photo mini tool core', () => {
  it('reads whole numbers only, inside the allowed range', () => {
    expect(core.readInt(' 295 ', 20, 5000)).toBe(295);
    for (const bad of ['', '12.5', '-3', '1e3', 'abc', '19', '5001', '9999999']) expect(core.readInt(bad, 20, 5000)).toBeNull();
  });
  it('keeps the image covering the frame however it is dragged or zoomed', () => {
    const v = core.clampOffset({ scale: 0.01, x: 9999, y: -9999 }, 3000, 4000, 150, 210);
    expect(v.scale).toBeCloseTo(210 / 4000 > 150 / 3000 ? 210 / 4000 : 150 / 3000);
    expect(Math.abs(v.x)).toBeLessThanOrEqual((3000 * v.scale - 150) / 2 + 1e-9);
    expect(Math.abs(v.y)).toBeLessThanOrEqual((4000 * v.scale - 210) / 2 + 1e-9);
  });
  it('gives a source rectangle inside the image with the frame ratio', () => {
    for (const view of [{ scale: 0, x: 0, y: 0 }, { scale: 0.2, x: 40, y: -60 }, { scale: 5, x: -9999, y: 9999 }]) {
      const r = core.sourceRect(view, 3024, 4032, 295, 413);
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(3024 + 1e-6); expect(r.y + r.height).toBeLessThanOrEqual(4032 + 1e-6);
      expect(r.width / r.height).toBeCloseTo(295 / 413, 6);
    }
    const centred = core.sourceRect({ scale: 0, x: 0, y: 0 }, 1000, 1000, 100, 200);
    expect(centred).toEqual({ x: 250, y: 0, width: 500, height: 1000 });
  });
  it('shrinks by halves and always ends on the exact target', () => {
    expect(core.shrinkSteps(2360, 3304, 295, 413)).toEqual([{ width: 1180, height: 1652 }, { width: 590, height: 826 }, { width: 295, height: 413 }]);
    expect(core.shrinkSteps(400, 500, 295, 413)).toEqual([{ width: 295, height: 413 }]);
    expect(core.shrinkSteps(200, 200, 295, 413)).toEqual([{ width: 295, height: 413 }]);
  });
  it('reads the EXIF orientation in both byte orders and ignores other files', () => {
    for (const little of [true, false]) for (const value of [1, 3, 6, 8]) expect(core.readJpegOrientation(jpegWithOrientation(value, little))).toBe(value);
    expect(core.readJpegOrientation(jpegWithOrientation(9, true))).toBe(1);
    expect(core.readJpegOrientation(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(1);
    expect(core.readJpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBe(1);
    expect(core.readJpegOrientation(new Uint8Array(0))).toBe(1);
  });
  it('finds the best quality that fits and says so when nothing fits', async () => {
    const encode = async (q: number) => Math.round(4000 + q * q * 60000);
    const hit = await core.searchQuality(encode, 20 * 1024);
    expect(hit.fits).toBe(true); expect(hit.bytes).toBeLessThanOrEqual(20 * 1024);
    expect(await encode(hit.quality + 0.02)).toBeGreaterThan(20 * 1024);
    expect(await core.searchQuality(encode, 100 * 1024)).toMatchObject({ quality: 0.95, fits: true });
    expect(await core.searchQuality(encode, 1024)).toMatchObject({ fits: false });
  });
  it('pads a JPEG to a minimum size with valid comment segments and leaves the picture bytes alone', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 3, 7, 0xff, 0xd9]);
    for (const min of [10, 13, 14, 500, 65545, 140000]) {
      const out = core.padJpeg(jpeg, min) as Uint8Array;
      expect(out.length).toBeGreaterThanOrEqual(min); expect(out.length).toBeLessThanOrEqual(min + 4);
      let at = 2;
      while (out[at] === 0xff && out[at + 1] === 0xfe) at += 2 + ((out[at + 2]! << 8) | out[at + 3]!);
      expect(Array.from(out.subarray(at))).toEqual(Array.from(jpeg.subarray(2)));
    }
    expect(core.padJpeg(jpeg, 5)).toBe(jpeg);
  });
  it('never shows a size smaller than the real one', () => {
    expect(core.formatBytes(19046)).toBe('18.6 KB');
    expect(core.formatBytes(20 * 1024)).toBe('20.0 KB');
    expect(core.formatBytes(20 * 1024 + 1)).toBe('20.1 KB');
    expect(core.formatBytes(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });
});
