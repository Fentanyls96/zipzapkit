import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { detectFileType, groupSelection } from '@repo/core';
import type { EngineContext, JsonValue } from '@repo/core/contract';
import { engine } from '../packages/tools/media-kit/src/engine';
import { movieInfo, waveInfo, mkvVideoPackets, mp4VideoPackets } from '../e2e/output-checks.mjs';

const fixture = (name: string) => readFileSync(new URL(`../packages/tools/media-kit/fixtures/${name}`, import.meta.url));
const tagStrings = ['Private fixture title', 'com.apple.quicktime.location.ISO6709'];

function setup(files = new MemoryFileStore(), signal = new AbortController().signal): EngineContext {
  return {
    files, signal, assets: new RejectingAssetLoader(), entitlements: new StaticEntitlements(),
    capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, report() {},
  };
}

async function run(operation: string, name = 'gop-av.mov', params: Record<string, JsonValue> = {}, ctx = setup()) {
  const bytes = fixture(name);
  const input = await ctx.files.write(Uint8Array.from(bytes), { name, type: detectFileType(bytes, name) });
  const result = await engine.operations[operation]!({ inputs: [input], params }, ctx);
  return {
    ...result,
    bytes: result.outputs[0] ? Buffer.from(await ctx.files.read(result.outputs[0])) : Buffer.alloc(0),
  };
}

it('inspects the independent H.264 fixture using header indexes', async () => {
  const { summary } = await run('inspect', 'gop.mp4');
  expect(summary).toEqual({
    duration: 4, container: 'mp4', tracks: [{ kind: 'video', codec: 'avc', width: 64, height: 64 }], keyframes: [0, 1, 2, 3],
  });
});

it.each(['mp4', 'mkv'] as const)('remuxes every video packet into %s byte for byte', async container => {
  const input = fixture('gop-av.mov');
  const { bytes, warnings } = await run('remux', 'gop-av.mov', { container });
  expect(container === 'mp4' ? mp4VideoPackets(bytes) : mkvVideoPackets(bytes)).toEqual(mp4VideoPackets(input));
  for (const tag of tagStrings) {
    expect(input.includes(tag)).toBe(true);
    expect(bytes.includes(tag)).toBe(false);
  }
  const ctx = setup();
  const output = await ctx.files.write(Uint8Array.from(bytes), { name: `gop-av.${container}`, type: detectFileType(bytes) });
  const { summary } = await engine.operations.inspect!({ inputs: [output], params: {} }, ctx);
  expect(summary).toMatchObject({ tracks: [{ kind: 'video' }, { kind: 'audio', codec: 'pcm-s16' }] });
  if (container === 'mp4') expect(warnings).toEqual([{ code: 'pcm-audio' }]);
});

it('rejects incompatible tracks for WebM', async () => {
  await expect(run('remux', 'gop-av.mov', { container: 'webm' })).rejects.toMatchObject({ code: 'codec-not-allowed-in-container' });
});

it('removes the audio track and the input tags', async () => {
  const { bytes } = await run('remove-audio');
  expect(movieInfo(bytes)).toEqual({ duration: 4, tracks: ['vide'] });
  expect(mp4VideoPackets(bytes)).toEqual(mp4VideoPackets(fixture('gop-av.mov')));
  for (const tag of tagStrings) expect(bytes.includes(tag)).toBe(false);
});

it('extracts the entire PCM stream sample for sample', async () => {
  const { bytes } = await run('extract-audio');
  expect(waveInfo(bytes)).toEqual(waveInfo(fixture('tone.wav')));
});

it('copies the requested GOPs and reports the video start and end', async () => {
  const { bytes, summary } = await run('trim', 'gop.mp4', { mode: 'fast', start: 1.5, end: 3 });
  expect(summary).toEqual({ start: 1, end: 3, duration: 2 });
  expect(movieInfo(bytes)).toEqual({ duration: 2, tracks: ['vide'] });
  expect(mp4VideoPackets(bytes)).toEqual(mp4VideoPackets(fixture('gop.mp4')).slice(25, 75));
});

it('cleans up a pending artifact on cancellation while writing', async () => {
  const controller = new AbortController();
  const removed: string[] = [];
  const opened: string[] = [];
  class CancellingFiles extends MemoryFileStore {
    override async begin(meta: { name: string; type: string }) {
      const ref = await super.begin(meta);
      opened.push(ref.id);
      return ref;
    }
    override async append(ref: Parameters<MemoryFileStore['append']>[0], data: Uint8Array) {
      await super.append(ref, data);
      controller.abort();
    }
    override async remove(id: string) {
      removed.push(id);
      await super.remove(id);
    }
  }
  await expect(run('extract-audio', 'gop-av.mov', {}, setup(new CancellingFiles(), controller.signal))).rejects.toMatchObject({ code: 'cancelled' });
  expect(opened).toHaveLength(1);
  expect(removed).toEqual(opened);
});

it('detects media signatures and groups audio with video', () => {
  const headers = [
    [fixture('gop.mp4'), 'video/mp4'], [fixture('gop-av.mov'), 'video/quicktime'], [fixture('tone.wav'), 'audio/wav'],
    [Buffer.from('OggS'), 'audio/ogg'], [Buffer.from('fLaC'), 'audio/flac'],
    [Buffer.from('ID3'), 'audio/mpeg'], [Buffer.from([0xff, 0xfb, 0x90, 0]), 'audio/mpeg'],
    [Buffer.from([0xff, 0xf1, 0x50, 0x80]), 'audio/aac'],
    [Buffer.from('00000014667479704d3441200000000069736f6d', 'hex'), 'audio/mp4'],
    [Buffer.from('1a45dfa3874282847765626d', 'hex'), 'video/webm'],
    [Buffer.from('1a45dfa38b4282886d6174726f736b61', 'hex'), 'video/x-matroska'],
  ] as const;
  for (const [bytes, type] of headers) expect(detectFileType(bytes, 'wrong.pdf')).toBe(type);
  expect(groupSelection(headers.map(([bytes]) => ({ type: detectFileType(bytes) })))).toHaveLength(1);
  expect(groupSelection([{ type: 'video/mp4' }])[0]!.id).toBe('media');
});

it('extracts big-endian PCM to a standard little-endian WAV without changing samples', async () => {
  const bytes = fixture('gop-av.mov');
  const pcm = waveInfo(fixture('tone.wav')).data;
  const offset = bytes.indexOf(pcm);
  expect(offset).toBeGreaterThan(0);
  Buffer.from(pcm).swap16().copy(bytes, offset);
  const sampleEntry = bytes.indexOf('sowt', offset + pcm.length);
  expect(sampleEntry).toBeGreaterThan(0);
  bytes.write('twos', sampleEntry, 'ascii');
  const ctx = setup();
  const input = await ctx.files.write(Uint8Array.from(bytes), { name: 'big-endian.mov', type: 'video/quicktime' });
  const result = await engine.operations['extract-audio']!({ inputs: [input], params: {} }, ctx);
  expect(waveInfo(Buffer.from(await ctx.files.read(result.outputs[0]!))).data).toEqual(pcm);
});

it('patches across memory chunks and appends after an extending write', async () => {
  const files = new MemoryFileStore();
  const ref = await files.begin({ name: 'x.bin', type: 'application/octet-stream' });
  await files.append(ref, Uint8Array.of(1, 2));
  await files.append(ref, Uint8Array.of(3, 4));
  await files.writeAt(ref, 1, Uint8Array.of(7, 8));
  await files.writeAt(ref, 6, Uint8Array.of(9));
  await files.append(ref, Uint8Array.of(5));
  const done = await files.finish(ref);
  expect(done.bytes).toBe(8);
  expect(await files.read(done)).toEqual(Uint8Array.of(1, 7, 8, 4, 0, 0, 9, 5));
});
