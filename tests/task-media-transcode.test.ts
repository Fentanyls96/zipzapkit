// Planner's acceptance test for media part 2. Node has no WebCodecs, so re-encoding must refuse cleanly here;
// the GIF writer is checked with an independent parser written in this file.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { engine } from '../packages/tools/media-kit/src/engine/index';
import { encodeGif } from '../packages/tools/media-kit/src/engine/gif';
import { manifest } from '../packages/tools/media-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue } from '../packages/core/src/contract';

class CountingStore extends MemoryFileStore { written = 0; override async write(...args: Parameters<MemoryFileStore['write']>) { this.written++; return super.write(...args); } }
function ctx() { return { files: new CountingStore(), assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext & { files: CountingStore }; }
const fixture = (name: string) => new Uint8Array(readFileSync(`packages/tools/media-kit/fixtures/${name}`));

function parseGif(bytes: Uint8Array) {
  const text = String.fromCharCode(...bytes.slice(0, 6));
  const width = bytes[6]! | (bytes[7]! << 8), height = bytes[8]! | (bytes[9]! << 8);
  let at = 13; if (bytes[10]! & 0x80) at += 3 * (2 << (bytes[10]! & 7));
  const delays: number[] = []; let frames = 0;
  while (at < bytes.length) {
    const b = bytes[at]!;
    if (b === 0x3b) break;
    if (b === 0x21) { const label = bytes[at + 1]!; if (label === 0xf9) delays.push(bytes[at + 4]! | (bytes[at + 5]! << 8)); at += 2; while (bytes[at]) at += bytes[at]! + 1; at++; continue; }
    if (b === 0x2c) { frames++; const packed = bytes[at + 9]!; at += 10; if (packed & 0x80) at += 3 * (2 << (packed & 7)); at++; while (bytes[at]) at += bytes[at]! + 1; at++; continue; }
    throw new Error(`unexpected block 0x${b.toString(16)} at ${at}`);
  }
  return { text, width, height, frames, delays, trailer: bytes[bytes.length - 1] === 0x3b };
}

describe('GIF writer', () => {
  it('writes GIF89a with the right size, frame count and delays', () => {
    const frame = (r: number) => ({ width: 8, height: 6, data: new Uint8Array(8 * 6 * 4).map((_, i) => i % 4 === 3 ? 255 : i % 4 === 0 ? r : 30) });
    const gif = encodeGif([frame(200), frame(100), frame(10)], { delayMs: 100 });
    expect(parseGif(gif)).toEqual({ text: 'GIF89a', width: 8, height: 6, frames: 3, delays: [10, 10, 10], trailer: true });
  });
});

describe('re-encoding refuses cleanly without a browser codec', () => {
  it.each([
    ['convert', { videoFormat: 'mp4' }],
    ['convert', { videoFormat: 'webm' }],
    ['compress', { maxHeight: '720', quality: 'medium' }],
    ['trim', { mode: 'exact', start: 1.5, end: 3 }],
    ['gif', { start: 0, end: 2, width: 480, fps: 10 }],
  ])('%s %j', async (operation, params) => {
    const c = ctx();
    const input = await c.files.write(fixture('gop.mp4'), { type: 'video/mp4', name: 'gop.mp4' });
    const before = c.files.written;
    await expect(engine.operations[operation]!({ inputs: [input], params: params as Record<string, JsonValue> }, c)).rejects.toMatchObject({ code: expect.stringMatching(/^(?:video-encode-unavailable|codec-unavailable|decode-unavailable|audio-encode-unavailable)$/) });
    expect(c.files.written).toBe(before);
  });
  it('GIF limits are checked before any decoding', async () => {
    for (const params of [{ start: 0, end: 16, width: 480, fps: 10 }, { start: 0, end: 2, width: 641, fps: 10 }, { start: 0, end: 2, width: 480, fps: 16 }]) {
      const c = ctx();
      const input = await c.files.write(fixture('gop.mp4'), { type: 'video/mp4', name: 'gop.mp4' });
      await expect(engine.operations.gif!({ inputs: [input], params }, c)).rejects.toMatchObject({ code: 'gif-limit' });
    }
  });
});

describe('manifest', () => {
  it.each(['convert-video-to-mp4', 'convert-video-to-webm', 'compress-video', 'video-to-gif'])('landing page %s', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    expect(preset!.content.en!.faq!.length).toBeGreaterThanOrEqual(3);
  });
  it('declares gifenc', () => expect(manifest.dependencies.map(d => d.name)).toContain('gifenc'));
});
