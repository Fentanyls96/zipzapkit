import { readFile } from 'node:fs/promises';
import encodeQR from 'qr';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createNodeImageCodec } from '@repo/core/node';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import type { EngineContext } from '@repo/core/contract';
import { engine } from '../packages/tools/qr-code/src/engine/index';
import { manifest } from '../packages/tools/qr-code/src/manifest';

const ctx = (): EngineContext => ({
  files: new MemoryFileStore(),
  assets: { async load(asset) { return readFile(`apps/web/public${asset.url}`); } },
  image: createNodeImageCodec(),
  entitlements: new StaticEntitlements(),
  capabilities: { supported: [], tier: 'minimal', hardwareConcurrency: 1 },
  signal: { aborted: false },
  report() {},
});

describe('QR reader from independent pictures', () => {
  it('reads EAN-13 and filters out QR codes in barcode mode', async () => {
    const context = ctx();
    const barcode = await context.files.write(await readFile('packages/tools/qr-code/fixtures/ean13.png'), {
      name: 'ean13.png', type: 'image/png',
    });
    const qr = await sharp(Buffer.from(encodeQR('二维码', 'svg', { border: 4 })), { density: 384 })
      .flatten({ background: '#fff' }).rotate(90).negate().png().toBuffer();
    const picture = await context.files.write(qr, { name: 'inverted.png', type: 'image/png' });
    const read = async (codeKinds: string) => (await engine.operations.read!({
      inputs: [barcode, picture], params: { codeKinds },
    }, context)).summary;

    const ean = { format: 'EAN13', text: '4006381333931' };
    const cjk = { format: 'QRCode', text: '二维码' };
    await expect(read('all')).resolves.toEqual({ codes: [ean, cjk] });
    await expect(read('qr')).resolves.toEqual({ codes: [cjk] });
    await expect(read('barcodes')).resolves.toEqual({ codes: [ean] });
  });

  it('escapes formula starters in both the source name and decoded value', async () => {
    const context = ctx();
    const text = '=1+2';
    const bytes = await sharp(Buffer.from(encodeQR(text, 'svg', { border: 4 })), { density: 384 })
      .flatten({ background: '#fff' }).png().toBuffer();
    const file = await context.files.write(bytes, { name: '@picture.png', type: 'image/png' });
    const result = await engine.operations.read!({ inputs: [file], params: {} }, context);
    expect(result.summary).toEqual({ codes: [{ format: 'QRCode', text }] });
    expect(new TextDecoder().decode(await context.files.read(result.outputs[0]!)))
      .toBe("file,format,text\r\n'@picture.png,QRCode,'=1+2\r\n");
  });
});

it('rejects a list over the value limit before creating output', async () => {
  const context = ctx();
  const input = await context.files.write(new TextEncoder().encode('value\r\n\r\n'.repeat(manifest.freeLimits.listValues! + 1)), {
    name: 'long.csv', type: 'text/csv',
  });
  await expect(engine.operations['generate-list']!({ inputs: [input], params: {} }, context)).rejects.toMatchObject({ code: 'too-many-lines' });
});
