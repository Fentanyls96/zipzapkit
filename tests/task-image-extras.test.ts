// Planner's acceptance test for image extras (watermark, black and white, pad/border, combine, split).
// Inputs are built here pixel by pixel and encoded with the Node test codec; nothing comes from the code under test.
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { engine } from '../packages/tools/image-convert/src/engine';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import { createNodeImageCodec } from '@repo/core/node';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue, RasterImage } from '../packages/core/src/contract';

const codec = createNodeImageCodec();
const svgSeen: string[] = [];
function context(mask = { width: 10, height: 4 }): EngineContext {
  const image = { ...codec, async decode(bytes: Uint8Array, type: string) {
    if (type !== 'image/svg+xml') return codec.decode(bytes, type);
    svgSeen.push(new TextDecoder().decode(bytes));
    return { width: mask.width, height: mask.height, data: new Uint8Array(mask.width * mask.height * 4).fill(255) };
  } };
  return { files: new MemoryFileStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {}, image } as unknown as EngineContext;
}
function solid(width: number, height: number, rgba: [number, number, number, number]): RasterImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}
function paint(width: number, height: number, at: (x: number, y: number) => [number, number, number, number]): RasterImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { width, height, data };
}
const px = (img: RasterImage, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
async function png(ctx: EngineContext, img: RasterImage, name: string) {
  return ctx.files.write(await codec.encode(img, { type: 'image/png' }), { type: 'image/png', name });
}
async function run(ctx: EngineContext, operation: string, images: [RasterImage, string][], params: Record<string, JsonValue>) {
  const inputs = [];
  for (const [img, name] of images) inputs.push(await png(ctx, img, name));
  return engine.operations[operation]!({ inputs, params }, ctx);
}
async function decoded(ctx: EngineContext, ref: { type: string } & Parameters<EngineContext['files']['read']>[0]) {
  return codec.decode(await ctx.files.read(ref), ref.type);
}

describe('black and white', () => {
  it('uses BT.709 weights and keeps alpha; running twice changes nothing', async () => {
    const ctx = context();
    const once = await run(ctx, 'grayscale', [[solid(2, 2, [255, 0, 0, 128]), 'red.png']], { outputFormat: 'image/png' });
    const out = await decoded(ctx, once.outputs[0]!);
    expect(px(out, 1, 1)).toEqual([54, 54, 54, 128]);
    const twice = await run(ctx, 'grayscale', [[out, 'grey.png']], { outputFormat: 'image/png' });
    expect(Array.from((await decoded(ctx, twice.outputs[0]!)).data)).toEqual(Array.from(out.data));
  });
});

describe('fit to a ratio and border', () => {
  const source = paint(400, 300, (x, y) => [x % 256, y % 256, 100, 255]);
  it('1:1 adds equal bands and leaves the picture untouched', async () => {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'pad', [[source, 'p.png']], { padMode: 'ratio', padRatio: '1:1', padFill: 'colour', padColor: '#00ff00', outputFormat: 'image/png' })).outputs[0]!);
    expect([out.width, out.height]).toEqual([400, 400]);
    expect(px(out, 0, 0)).toEqual([0, 255, 0, 255]);
    expect(px(out, 399, 399)).toEqual([0, 255, 0, 255]);
    for (const [x, y] of [[0, 0], [123, 45], [399, 299]]) expect(px(out, x!, y! + 50)).toEqual(px(source, x!, y!));
  });
  it.each([['4:5', 400, 500], ['9:16', 400, 712], ['16:9', 534, 300]])('%s', async (ratio, w, h) => {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'pad', [[source, 'p.png']], { padMode: 'ratio', padRatio: ratio, outputFormat: 'image/png' })).outputs[0]!);
    expect([out.width, out.height]).toEqual([w, h]);
  });
  it('a 5% border adds 15 px on every side of a 400×300 picture', async () => {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'pad', [[source, 'p.png']], { padMode: 'border', borderSize: 5, padColor: '#000000', outputFormat: 'image/png' })).outputs[0]!);
    expect([out.width, out.height]).toEqual([430, 330]);
    expect(px(out, 15, 15)).toEqual(px(source, 0, 0));
    expect(px(out, 14, 14)).toEqual([0, 0, 0, 255]);
  });
  it('transparent fill with JPEG output is refused', async () => {
    const ctx = context();
    await expect(run(ctx, 'pad', [[source, 'p.png']], { padMode: 'ratio', padRatio: '1:1', padFill: 'transparent', outputFormat: 'image/jpeg' })).rejects.toMatchObject({ code: 'invalid-options' });
  });
});

describe('combine', () => {
  const red = solid(200, 100, [255, 0, 0, 255]), blue = solid(100, 150, [0, 0, 255, 255]);
  it('vertical, scaled to the narrowest, with a gap, in the order given', async () => {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'stitch', [[red, 'a.png'], [blue, 'b.png']], { stitchDirection: 'vertical', stitchFit: 'smallest', gap: 10, background: '#ffffff', outputFormat: 'image/png' })).outputs[0]!);
    expect([out.width, out.height]).toEqual([100, 210]);
    expect(px(out, 50, 25)).toEqual([255, 0, 0, 255]);
    expect(px(out, 50, 55)).toEqual([255, 255, 255, 255]);
    expect(px(out, 50, 100)).toEqual([0, 0, 255, 255]);
    const reversed = await decoded(ctx, (await run(ctx, 'stitch', [[blue, 'b.png'], [red, 'a.png']], { stitchDirection: 'vertical', stitchFit: 'smallest', gap: 0, outputFormat: 'image/png' })).outputs[0]!);
    expect(px(reversed, 50, 10)).toEqual([0, 0, 255, 255]);
    expect(px(reversed, 50, reversed.height - 5)).toEqual([255, 0, 0, 255]);
  });
  it('horizontal, scaled to the shortest', async () => {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'stitch', [[red, 'a.png'], [blue, 'b.png']], { stitchDirection: 'horizontal', stitchFit: 'smallest', gap: 0, outputFormat: 'image/png' })).outputs[0]!);
    expect(out.height).toBe(100);
    expect([266, 267]).toContain(out.width);
    expect(px(out, 100, 50)).toEqual([255, 0, 0, 255]);
    expect(px(out, 240, 50)).toEqual([0, 0, 255, 255]);
  });
  it('needs two to thirty pictures', async () => {
    const ctx = context();
    await expect(run(ctx, 'stitch', [[red, 'a.png']], { outputFormat: 'image/png' })).rejects.toMatchObject({ code: 'intake-invalid' });
    const tiny = solid(2, 2, [0, 0, 0, 255]);
    await expect(run(ctx, 'stitch', Array.from({ length: 31 }, (_, i) => [tiny, `${i}.png`] as [RasterImage, string]), { outputFormat: 'image/png' })).rejects.toMatchObject({ code: 'intake-invalid' });
  });
});

describe('split into a grid', () => {
  const colours: [number, number, number, number][] = Array.from({ length: 9 }, (_, i) => [i * 25, 255 - i * 25, (i * 70) % 256, 255]);
  const nine = paint(300, 300, (x, y) => colours[Math.floor(y / 100) * 3 + Math.floor(x / 100)]!);
  it('3×3 gives nine tiles in reading order, numbered, plus a ZIP', async () => {
    const ctx = context();
    const result = await run(ctx, 'split', [[nine, 'photo.png']], { grid: '3x3', outputFormat: 'image/png' });
    const zipRef = result.outputs.find(ref => ref.name.endsWith('.zip'))!;
    expect(zipRef.name).toBe('photo-tiles.zip');
    const entries = unzipSync(await ctx.files.read(zipRef));
    const names = Object.keys(entries).sort();
    expect(names).toEqual(Array.from({ length: 9 }, (_, i) => `photo-0${i + 1}.png`));
    for (const [i, name] of names.entries()) {
      const tile = await codec.decode(entries[name]!, 'image/png');
      expect([tile.width, tile.height]).toEqual([100, 100]);
      expect(px(tile, 0, 0)).toEqual(colours[i]);
      expect(px(tile, 99, 99)).toEqual(colours[i]);
    }
  });
  it('uneven sizes differ by at most one pixel and add up', async () => {
    const ctx = context();
    const result = await run(ctx, 'split', [[solid(301, 299, [9, 9, 9, 255]), 'odd.png']], { grid: '3x3', outputFormat: 'image/png' });
    const entries = unzipSync(await ctx.files.read(result.outputs.find(ref => ref.name.endsWith('.zip'))!));
    const tiles = await Promise.all(Object.keys(entries).sort().map(name => codec.decode(entries[name]!, 'image/png')));
    expect(tiles.slice(0, 3).map(t => t.width)).toEqual([101, 100, 100]);
    expect([tiles[0]!, tiles[3]!, tiles[6]!].map(t => t.height)).toEqual([100, 100, 99]);
  });
  it('more than 100 tiles is refused', async () => {
    const ctx = context();
    await expect(run(ctx, 'split', [[nine, 'photo.png']], { grid: 'custom', gridRows: 11, gridCols: 10, outputFormat: 'image/png' })).rejects.toMatchObject({ code: 'invalid-options' });
  });
});

describe('watermark', () => {
  const base = solid(200, 100, [0, 0, 0, 255]);
  async function marked(params: Record<string, JsonValue>) {
    const ctx = context();
    const out = await decoded(ctx, (await run(ctx, 'watermark', [[base, 'base.png']], { markText: 'Sample', markOpacity: 0.5, markColor: '#ffffff', markOutline: false, outputFormat: 'image/png', ...params })).outputs[0]!);
    const changed: [number, number, number][] = [];
    for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) { const [r] = px(out, x, y); if (r !== 0) changed.push([x, y, r!]); }
    return { out, changed };
  }
  it('bottom-right stays in its corner, inside a 3% margin, blended at the chosen opacity', async () => {
    const { changed } = await marked({ markPosition: 'bottom-right' });
    expect(changed.length).toBeGreaterThan(0);
    for (const [x, y, r] of changed) {
      expect(x).toBeGreaterThanOrEqual(100); expect(y).toBeGreaterThanOrEqual(50);
      expect(x).toBeLessThanOrEqual(199 - 2); expect(y).toBeLessThanOrEqual(99 - 2);
      expect(Math.abs(r - 128)).toBeLessThanOrEqual(1);
    }
  });
  it('top-left stays in its corner', async () => {
    const { changed } = await marked({ markPosition: 'top-left' });
    for (const [x, y] of changed) { expect(x).toBeLessThan(100); expect(y).toBeLessThan(50); expect(x).toBeGreaterThanOrEqual(2); expect(y).toBeGreaterThanOrEqual(2); }
  });
  it('tiled reaches all four quadrants', async () => {
    const { changed } = await marked({ markPosition: 'tiled', markAngle: '-30', markSpacing: 'dense' });
    const quadrants = new Set(changed.map(([x, y]) => `${x < 100 ? 'l' : 'r'}${y < 50 ? 't' : 'b'}`));
    expect([...quadrants].sort()).toEqual(['lb', 'lt', 'rb', 'rt']);
  });
  it('text reaches the drawing step escaped, with nothing that can load anything', async () => {
    svgSeen.length = 0;
    await marked({ markText: `<b>&"'中文`, markPosition: 'centre' });
    const svg = svgSeen.join('\n');
    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).toContain('中文');
    expect(svg).not.toMatch(/<b>|href|url\(|<style|<script/i);
  });
  it('empty or blank text is refused', async () => {
    const ctx = context();
    for (const markText of ['', '   '])
      await expect(run(ctx, 'watermark', [[base, 'base.png']], { markText, outputFormat: 'image/png' })).rejects.toMatchObject({ code: 'invalid-options' });
  });
  it('the text param never goes into the URL', () => {
    const spec = manifest.operations.find(op => op.id === 'watermark')!;
    expect((spec.params as Record<string, { url?: boolean }>).markText?.url).toBe(false);
  });
});

describe('landing pages', () => {
  it.each(['add-watermark-to-image', 'watermark-id-copy', 'black-and-white-image', 'pad-image-to-square', 'add-border-to-image', 'combine-images-vertically', 'split-image-grid'])('%s', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    expect(preset!.content.en!.faq!.length).toBeGreaterThanOrEqual(3);
    expect(preset!.content.en!.answer).toBeTruthy();
  });
});
