import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createNodeImageCodec } from '@repo/core/node';
import type { ArtifactRef, EngineContext, JsonValue, RasterImage } from '@repo/core/contract';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import { engine } from '../packages/tools/image-convert/src/engine';

const png = async (width: number, height: number, background = '#000000') =>
  sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();

class TrackedFiles extends MemoryFileStore {
  active = new Set<string>();
  async write(...args: Parameters<MemoryFileStore['write']>) {
    const ref = await super.write(...args);
    this.active.add(ref.id);
    return ref;
  }
  async remove(id: string) {
    this.active.delete(id);
    await super.remove(id);
  }
}

const codec = createNodeImageCodec();
function setup() {
  const files = new TrackedFiles();
  const signal = { aborted: false };
  const ctx: EngineContext = {
    files, signal,
    assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(),
    capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 },
    report() {},
    image: {
      ...codec,
      async decode(bytes, type) {
        if (type !== 'image/svg+xml') return codec.decode(bytes, type);
        const width = 27, height = 17, data = new Uint8Array(width * height * 4);
        for (let y = 3; y < 13; y++) data.fill(255, (y * width + 3) * 4, (y * width + 23) * 4);
        return { width, height, data };
      },
    },
  };
  const store = (bytes: Uint8Array, name: string) => files.write(bytes, { type: 'image/png', name });
  const decode = async (ref: ArtifactRef) => codec.decode(await files.read(ref), ref.type);
  return { ctx, files, signal, store, decode };
}

function bounds(image: RasterImage) {
  let left = image.width, top = image.height, right = 0, bottom = 0;
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    if (image.data[(y * image.width + x) * 4] === 0) continue;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);
  return [left / image.width, top / image.height, right / image.width, bottom / image.height];
}

describe('image extras batches and previews', () => {
  const modes: [string, Record<string, JsonValue>][] = [
    ['watermark', { markText: 'Private' }], ['grayscale', {}], ['pad', {}],
  ];
  it.each(modes)('%s keeps valid files and identifies the corrupt file', async (mode, params) => {
    const { ctx, store } = setup();
    const valid = await png(40, 30);
    const inputs = await Promise.all([
      store(valid, 'first.png'), store(valid.subarray(0, 16), 'corrupt.png'), store(valid, 'last.png'),
    ]);
    const result = await engine.operations[mode]!({ inputs, params }, ctx);
    expect(result.outputs.map(ref => ref.name)).toEqual(['first.png', 'last.png']);
    expect(result.warnings).toEqual([{ code: 'image-invalid', detail: { inputId: inputs[1]!.id } }]);
  });

  it.each(modes)('%s discards partial outputs on cancellation', async (mode, params) => {
    const { ctx, files, signal, store } = setup();
    const valid = await png(40, 30);
    const inputs = await Promise.all(['first.png', 'middle.png', 'last.png'].map(name => store(valid, name)));
    ctx.report = progress => {
      if (progress.stage === 'file-complete' && progress.done === 1) {
        expect(files.active.size).toBe(4);
        signal.aborted = true;
      }
    };
    await expect(engine.operations[mode]!({ inputs, params }, ctx)).rejects.toEqual({ code: 'cancelled' });
    expect([...files.active]).toEqual(inputs.map(ref => ref.id));
  });

  it.each(['bottom-right', 'centre', 'tiled'])('matches the %s watermark bounds in preview and export', async markPosition => {
    const { ctx, store, decode } = setup();
    const input = await store(await png(1537, 1049), 'frame.png');
    const params = { markText: 'Private', markSize: 8, markPosition };
    const full = await engine.operations.watermark!({ inputs: [input], params }, ctx);
    const preview = await engine.operations.preview!({ inputs: [input], params: { ...params, mode: 'watermark' } }, ctx);
    const fullBox = bounds(await decode(full.outputs[0]!));
    const thumb = await decode(preview.outputs[0]!);
    expect(thumb.width * thumb.height).toBeLessThanOrEqual(1_000_000);
    for (const [index, edge] of bounds(thumb).entries()) {
      expect(Math.abs(edge - fullBox[index]!)).toBeLessThan(0.01);
    }
  });
});
