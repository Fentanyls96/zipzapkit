// Planner's acceptance test for the first media task (no re-encoding). The WAV input is written here byte by byte.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { engine } from '../packages/tools/media-kit/src/engine/index';
import { manifest } from '../packages/tools/media-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { EngineContext, JsonValue } from '../packages/core/src/contract';

/** 2.0 s, 48 kHz, stereo, signed 16-bit; 440 Hz left, 880 Hz right. */
function tone(seconds = 2, rate = 48000): Uint8Array {
  const frames = seconds * rate, bytes = new Uint8Array(44 + frames * 4), view = new DataView(bytes.buffer);
  const ascii = (at: number, text: string) => [...text].forEach((ch, i) => { bytes[at + i] = ch.charCodeAt(0); });
  ascii(0, 'RIFF'); view.setUint32(4, 36 + frames * 4, true); ascii(8, 'WAVE'); ascii(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true); ascii(36, 'data'); view.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i++) {
    view.setInt16(44 + i * 4, Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 12000), true);
    view.setInt16(46 + i * 4, Math.round(Math.sin(2 * Math.PI * 880 * i / rate) * 12000), true);
  }
  return bytes;
}
function wavInfo(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
  let at = 12, info = { channels: 0, rate: 0, bits: 0, frames: 0 };
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.slice(at, at + 4)), size = view.getUint32(at + 4, true);
    if (id === 'fmt ') info = { ...info, channels: view.getUint16(at + 10, true), rate: view.getUint32(at + 12, true), bits: view.getUint16(at + 22, true) };
    if (id === 'data') { info.frames = size / (info.channels * info.bits / 8); break; }
    at += 8 + size + (size % 2);
  }
  return info;
}
function flacInfo(bytes: Uint8Array) {
  expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('fLaC');
  const b = bytes.slice(8, 8 + 34); // STREAMINFO body
  const rate = (b[10]! << 12) | (b[11]! << 4) | (b[12]! >> 4);
  const channels = ((b[12]! >> 1) & 0x7) + 1;
  const samples = ((b[13]! & 0x0f) * 2 ** 32) + ((b[14]! << 24) >>> 0) + (b[15]! << 16) + (b[16]! << 8) + b[17]!;
  return { rate, channels, samples };
}

class SpyStore extends MemoryFileStore { reads: string[] = []; override async read(ref: Parameters<MemoryFileStore['read']>[0]) { this.reads.push(ref.id); return super.read(ref); } }
function context(files = new SpyStore()): EngineContext & { files: SpyStore } {
  return { files, assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {} } as unknown as EngineContext & { files: SpyStore };
}
async function run(operation: string, bytes: Uint8Array, params: Record<string, JsonValue> = {}, type = 'audio/wav', name = 'tone.wav') {
  const ctx = context(), input = await ctx.files.write(bytes, { type, name });
  ctx.files.reads.length = 0;
  const result = await engine.operations[operation]!({ inputs: [input], params }, ctx);
  const outputs = await Promise.all(result.outputs.map(async ref => ({ ref, bytes: await ctx.files.read(ref) })));
  return { result, outputs, inputId: input.id, readsOfInput: ctx.files.reads.filter(id => id === input.id).length };
}

describe('audio without a codec', () => {
  it('inspect reports duration, rate and channels', async () => {
    const { result } = await run('inspect', tone());
    expect(result.summary).toMatchObject({ duration: 2, tracks: [expect.objectContaining({ kind: 'audio', sampleRate: 48000, channels: 2 })] });
  });
  it('WAV to mono 16 kHz WAV has 32,000 frames', async () => {
    const { outputs } = await run('audio-convert', tone(), { audioFormat: 'wav', sampleRate: '16000', channels: 'mono' });
    expect(outputs[0]!.ref.name).toBe('tone.wav');
    expect(wavInfo(outputs[0]!.bytes)).toMatchObject({ channels: 1, rate: 16000, frames: 32000 });
  });
  it('WAV to FLAC keeps 48 kHz stereo and every sample', async () => {
    const { outputs } = await run('audio-convert', tone(), { audioFormat: 'flac', sampleRate: 'keep', channels: 'keep' });
    expect(outputs[0]!.ref.name).toBe('tone.flac');
    expect(flacInfo(outputs[0]!.bytes)).toEqual({ rate: 48000, channels: 2, samples: 96000 });
  });
  it('codec-dependent outputs are refused in Node with a specific code and leave nothing behind', async () => {
    const ctx = context(), input = await ctx.files.write(tone(), { type: 'audio/wav', name: 'tone.wav' });
    const before = (ctx.files as unknown as { size?: () => number }).size?.();
    await expect(engine.operations['audio-convert']!({ inputs: [input], params: { audioFormat: 'aac', sampleRate: 'keep', channels: 'keep' } }, ctx)).rejects.toMatchObject({ code: expect.stringMatching(/^(?:audio-encode-unavailable|codec-unavailable)$/) });
    if (before !== undefined) expect((ctx.files as unknown as { size: () => number }).size()).toBe(before);
  });
  it('a file that is not media is refused', async () => {
    await expect(run('inspect', new TextEncoder().encode('just text, not audio'), {}, 'audio/wav', 'fake.wav')).rejects.toMatchObject({ code: 'input-unsupported' });
  });
});

describe('streaming', () => {
  it('inputs are read in ranges, never whole, when the store offers ranges', async () => {
    const store = new SpyStore();
    if (!('readRange' in store)) return; // the memory store must offer ranges; this guards the engine, not the store
    const { readsOfInput } = await run('audio-convert', tone(), { audioFormat: 'wav', sampleRate: 'keep', channels: 'keep' });
    expect(readsOfInput).toBe(0);
  });
  it('the memory store supports writing at a position before finishing', async () => {
    const store = new MemoryFileStore() as unknown as { begin: Function; append: Function; writeAt: Function; finish: Function; read: Function };
    expect(typeof store.writeAt).toBe('function');
    const ref = await store.begin({ type: 'application/octet-stream', name: 'x.bin' });
    await store.append(ref, new Uint8Array([1, 2, 3, 4]));
    await store.writeAt(ref, 1, new Uint8Array([9, 9]));
    await store.append(ref, new Uint8Array([5]));
    const done = await store.finish(ref);
    expect(Array.from(await store.read(done))).toEqual([1, 9, 9, 4, 5]);
  });
});

describe('manifest and licences', () => {
  it('never pulls in LGPL encoders or FFmpeg', () => {
    const lock = readFileSync('package-lock.json', 'utf8');
    for (const banned of ['@mediabunny/mp3-encoder', '@mediabunny/aac-encoder', '@mediabunny/ac3', '@mediabunny/server', 'node-av', 'ffmpeg']) expect(lock).not.toContain(`"node_modules/${banned}`);
    const names = manifest.dependencies.map(d => d.name);
    expect(names).toEqual(expect.arrayContaining(['mediabunny']));
  });
  it.each(['mov-to-mp4', 'trim-video', 'remove-audio-from-video', 'extract-audio', 'wav-to-flac'])('landing page %s', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    expect(preset!.content.en!.faq!.length).toBeGreaterThanOrEqual(3);
  });
  it('category is media and nothing goes over the network', () => {
    expect(manifest.category).toBe('media');
    expect(manifest.network).toBe('none');
  });
});
