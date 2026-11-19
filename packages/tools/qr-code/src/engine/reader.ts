import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import { check, pause } from '@repo/core/archive';
import { safeCsv } from '@repo/core/text-formats';
import type { AssetLoader, OperationHandler, RasterImage } from '@repo/core/contract';
import { manifest, readerAsset } from '../manifest.js';

const filters: Record<string, ReaderOptions['formats']> = {
  all: ['AllReadable'],
  qr: ['QRCode'],
  barcodes: ['AllLinear'],
};

let ready: Promise<unknown> | undefined;
export function prepareReader(assets: AssetLoader) {
  ready ??= assets.load(readerAsset).then(bytes => prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(bytes), locateFile: () => '' },
    fireImmediately: true,
  })).catch(() => {
    ready = undefined;
    throw { code: 'reader-unavailable' };
  });
  return ready;
}

function csvCell(text: string) {
  const value = safeCsv(text);
  return /[",\r\n]|^ | $/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function flatten(image: RasterImage) {
  // Composite translucent modules onto white, the background a transparent
  // screenshot normally has when viewed or printed.
  const { data, width, height } = image;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    if (alpha === 1) continue;
    for (let channel = i; channel < i + 3; channel++) {
      data[channel] = Math.round(data[channel]! * alpha + 255 * (1 - alpha));
    }
    data[i + 3] = 255;
  }
  return { width, height, colorSpace: 'srgb' as const,
    data: new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength) };
}

export const read: OperationHandler = async ({ inputs, params }, ctx) => {
  const action = manifest.actions.find(action => action.operation === 'read')!;
  if (!inputs.length || inputs.length > action.maxFiles || inputs.some(file => !action.accepts.includes(file.type) || file.bytes > manifest.accepts.maxBytes)) {
    throw { code: 'invalid-input' };
  }
  const kind = params.codeKinds ?? 'all';
  if (typeof kind !== 'string' || !Object.hasOwn(filters, kind) || Object.keys(params).some(key => key !== 'codeKinds')) {
    throw { code: 'invalid-options' };
  }
  const codec = ctx.image;
  if (!codec) throw { code: 'image-invalid' };
  check(ctx);
  await prepareReader(ctx.assets);
  const codes: { text: string; format: string }[] = [];
  const rows = ['file,format,text'];
  for (const [index, file] of inputs.entries()) {
    await pause(ctx);
    const bytes = await ctx.files.read(file);
    let image: RasterImage;
    try {
      image = await codec.decode(bytes, file.type);
    } catch {
      throw { code: 'image-invalid' };
    }
    check(ctx);
    const found = await readBarcodes(flatten(image), {
      formats: filters[kind]!,
      tryHarder: true, tryInvert: true, tryRotate: true, textMode: 'Plain',
      maxNumberOfSymbols: manifest.freeLimits.codesPerPicture!,
    });
    for (const { text, format } of found) {
      codes.push({ text, format });
      rows.push([file.name, format, text].map(csvCell).join(','));
    }
    ctx.report({ stage: 'read', done: index + 1, total: inputs.length });
  }
  check(ctx);
  const output = await ctx.files.write(new TextEncoder().encode(rows.join('\r\n') + '\r\n'), { name: 'codes.csv', type: 'text/csv' });
  return { outputs: [output], summary: { codes } };
};
