// Planner's acceptance test for QR codes: what the engine makes, the engine must read back; other checks are structural.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { engine } from '../packages/tools/qr-code/src/engine/index';
import { manifest } from '../packages/tools/qr-code/src/manifest';
import { createNodeImageCodec } from '@repo/core/node';
import { MemoryFileStore, StaticEntitlements } from '../packages/core/src/platform/memory';
import type { AssetSpec, EngineContext, JsonValue, RasterImage } from '../packages/core/src/contract';

const codec = createNodeImageCodec();
/** Serves manifest assets from the site's public folder, the way the browser would fetch them, with no network. */
const assets = { async load(asset: AssetSpec) { return new Uint8Array(readFileSync(`apps/web/public${asset.url}`)); } };
function context(): EngineContext {
  return { files: new MemoryFileStore(), assets, entitlements: new StaticEntitlements(), capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 }, signal: { aborted: false }, report() {}, image: codec } as unknown as EngineContext;
}
async function generate(text: string, params: Record<string, JsonValue> = {}) {
  const ctx = context();
  const result = await engine.operations.generate!({ inputs: [], params: { text, ecc: 'M', qrSize: 512, qrFormat: 'png', ...params } }, ctx);
  return { ctx, result, bytes: await ctx.files.read(result.outputs[0]!) };
}
async function read(ctx: EngineContext, bytes: Uint8Array, type = 'image/png') {
  const ref = await ctx.files.write(bytes, { type, name: 'code.png' });
  const result = await engine.operations.read!({ inputs: [ref], params: { codeKinds: 'all' } }, ctx);
  return (result.summary as { codes: { text: string; format: string }[] }).codes;
}

describe('make and read QR codes', () => {
  it.each([
    ['ASCII link', 'https://example.com/path?x=1&y=two'],
    ['Chinese and Japanese text', '你好，世界。二维码测试 こんにちは'],
    ['Wi-Fi string', 'WIFI:T:WPA;S:Cedar House 5G;P:correct horse battery staple;;'],
  ])('%s round-trips through the engine', async (_name, text) => {
    const { ctx, bytes } = await generate(text);
    expect((await read(ctx, bytes)).map(code => code.text)).toEqual([text]);
  });
  it.each(['L', 'M', 'Q', 'H'])('a 1,000-character text round-trips at level %s', async ecc => {
    const text = 'Z'.repeat(1000);
    const { ctx, bytes } = await generate(text, { ecc });
    expect((await read(ctx, bytes))[0]?.text).toBe(text);
  });
  it('text over capacity is refused', async () => {
    await expect(generate('x'.repeat(1900), { ecc: 'H' })).rejects.toMatchObject({ code: 'too-long' });
  });
  it('the PNG has a four-module quiet zone of the light colour', async () => {
    const { bytes } = await generate('quiet zone', { qrSize: 512 });
    const image = await codec.decode(bytes, 'image/png');
    const row = (y: number) => Array.from({ length: image.width }, (_, x) => image.data[(y * image.width + x) * 4]!);
    const firstDarkRow = Array.from({ length: image.height }, (_, y) => y).find(y => row(y).some(v => v < 128))!;
    const firstDarkCol = row(firstDarkRow).findIndex(v => v < 128);
    // The top-left finder pattern starts with a dark run 7 modules wide, which gives the module size.
    let run = 0; while (row(firstDarkRow)[firstDarkCol + run]! < 128) run++;
    const moduleSize = run / 7;
    expect(firstDarkRow / moduleSize).toBeGreaterThanOrEqual(3.9);
    expect(firstDarkCol / moduleSize).toBeGreaterThanOrEqual(3.9);
  });
  it('the SVG is self-contained', async () => {
    const { bytes, result } = await generate('svg check', { qrFormat: 'svg' });
    const svg = new TextDecoder().decode(bytes);
    expect(result.outputs[0]!.name).toMatch(/\.svg$/);
    expect(svg).toMatch(/<svg[^>]*\bwidth="/);
    expect(svg).toMatch(/<svg[^>]*\bheight="/);
    expect(svg).toMatch(/<svg[^>]*\bviewBox="/);
    expect(svg).not.toMatch(/href|url\(|<style|<script|on\w+=/i);
  });
  it('dark must be darker than light', async () => {
    await expect(generate('contrast', { dark: '#dddddd', light: '#ffffff' })).rejects.toMatchObject({ code: 'low-contrast' });
  });
});

describe('reading', () => {
  it('a picture without a code is a result, not an error', async () => {
    const ctx = context();
    const blank: RasterImage = { width: 200, height: 200, data: new Uint8Array(200 * 200 * 4).fill(255) };
    expect(await read(ctx, await codec.encode(blank, { type: 'image/png' }))).toEqual([]);
  });
  it('a damaged file is refused', async () => {
    const ctx = context();
    const ref = await ctx.files.write(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), { type: 'image/png', name: 'broken.png' });
    await expect(engine.operations.read!({ inputs: [ref], params: { codeKinds: 'all' } }, ctx)).rejects.toMatchObject({ code: 'image-invalid' });
  });
  it('codes.csv escapes formula starters', async () => {
    const { ctx, bytes } = await generate('=HYPERLINK("http://x","y")');
    const ref = await ctx.files.write(bytes, { type: 'image/png', name: 'formula.png' });
    const result = await engine.operations.read!({ inputs: [ref], params: { codeKinds: 'all' } }, ctx);
    const csv = new TextDecoder().decode(await ctx.files.read(result.outputs.find(out => out.name.endsWith('.csv'))!));
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
  });
});

describe('codes from a list', () => {
  it('one PNG per non-empty line, in a ZIP, with skipped lines counted', async () => {
    const ctx = context();
    const ref = await ctx.files.write(new TextEncoder().encode('first code\n\nsecond code\n'), { type: 'text/plain', name: 'list.txt' });
    const result = await engine.operations['generate-list']!({ inputs: [ref], params: { ecc: 'M', qrSize: 256, qrFormat: 'png' } }, ctx);
    const zip = unzipSync(await ctx.files.read(result.outputs.find(out => out.name.endsWith('.zip'))!));
    expect(Object.keys(zip)).toHaveLength(2);
    expect(result.summary).toMatchObject({ skipped: 1 });
    const texts = [];
    for (const name of Object.keys(zip).sort()) texts.push((await read(ctx, zip[name]!))[0]?.text);
    expect(texts).toEqual(['first code', 'second code']);
  });
});

describe('manifest', () => {
  it('works without the network and verifies its wasm by hash', () => {
    expect(manifest.network).toBe('none');
    const wasm = manifest.assets.find(asset => asset.url.endsWith('.wasm'))!;
    expect(wasm.url.startsWith('/')).toBe(true);
    expect(wasm.bytes).toBe(readFileSync(`apps/web/public${wasm.url}`).length);
    expect(String((wasm as unknown as { sha256?: string }).sha256 ?? '')).toMatch(/^[a-f\d]{64}$/);
  });
  it('the text param never goes into the URL', () => {
    const op = manifest.operations.find(op => op.id === 'generate')!;
    expect((op.params as Record<string, { url?: boolean }>).text?.url).toBe(false);
  });
  it.each(['qr-code-reader', 'barcode-reader', 'qr-code-generator', 'bulk-qr-code-generator'])('landing page %s', slug => {
    const preset = manifest.presets.find(p => p.slug === slug);
    expect(preset, slug).toBeDefined();
    expect(preset!.content.en!.faq!.length).toBeGreaterThanOrEqual(3);
  });
});
