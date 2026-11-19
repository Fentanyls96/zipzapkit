import encodeQR, { type ErrorCorrection } from 'qr';
import { Archive, check, one, pause } from '@repo/core/archive';
import type { EngineContext, JsonValue, OperationHandler } from '@repo/core/contract';
import { manifest } from '../manifest.js';

const levels = { L: 'low', M: 'medium', Q: 'quartile', H: 'high' } as const;
const pngType = 'image/png';
const svgType = 'image/svg+xml';
const hexColor = /^#[\da-f]{6}$/i;
const textLimit = 2000;
const quietZone = 4;
type Color = { hex: string; rgb: [number, number, number] };

function color(value: JsonValue): Color {
  if (typeof value !== 'string' || !hexColor.test(value)) throw { code: 'invalid-options' };
  const n = Number.parseInt(value.slice(1), 16);
  return { hex: value, rgb: [n >>> 16, (n >>> 8) & 255, n & 255] };
}

function luminance({ rgb }: Color) {
  const [r, g, b] = rgb.map(value => {
    const component = value / 255;
    return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function options(id: 'generate' | 'generate-list', params: Record<string, JsonValue>) {
  const schema = manifest.operations.find(operation => operation.id === id)!.params;
  if (Object.keys(params).some(key => !Object.hasOwn(schema, key))) throw { code: 'invalid-options' };
  const { ecc, qrSize, dark, light, qrFormat } = { ...Object.fromEntries(Object.entries(schema).map(([key, spec]) => [key, spec.default])), ...params };
  if (typeof ecc !== 'string' || !Object.hasOwn(levels, ecc) ||
      typeof qrSize !== 'number' || !Number.isInteger(qrSize) || qrSize < 128 || qrSize > 4096 ||
      (qrFormat !== 'png' && qrFormat !== 'svg')) throw { code: 'invalid-options' };
  const foreground = color(dark!);
  const background = color(light!);
  if ((luminance(background) + 0.05) / (luminance(foreground) + 0.05) < 3) throw { code: 'low-contrast' };
  return { ecc: levels[ecc as keyof typeof levels], size: qrSize, foreground, background, format: qrFormat };
}

function matrix(text: string, ecc: ErrorCorrection) {
  if (text.length > textLimit) throw { code: 'too-long' };
  try {
    return encodeQR(text, 'raw', { ecc, border: quietZone });
  } catch (error) {
    if (error instanceof Error && error.message === 'Capacity overflow') throw { code: 'too-long' };
    throw error;
  }
}

/** Visit each horizontal run of dark modules once. */
function runs(row: boolean[], visit: (x: number, width: number) => void) {
  let start = 0;
  while (start < row.length) {
    if (!row[start]) { start++; continue; }
    let end = start + 1;
    while (row[end]) end++;
    visit(start, end - start);
    start = end;
  }
}

function svg(modules: boolean[][], size: number, foreground: Color, background: Color) {
  const dimension = modules.length;
  const path: string[] = [];
  modules.forEach((row, y) => runs(row, (x, width) => path.push(`M${x} ${y}h${width}v1h-${width}z`)));
  return new TextEncoder().encode(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${dimension} ${dimension}" shape-rendering="crispEdges">` +
    `<rect width="${dimension}" height="${dimension}" fill="${background.hex}"/><path fill="${foreground.hex}" d="${path.join('')}"/></svg>`,
  );
}

async function png(ctx: EngineContext, modules: boolean[][], size: number, foreground: Color, background: Color) {
  // Keep modules square and use the remainder as extra background at the edges.
  const scale = Math.floor(size / modules.length);
  if (!scale) throw { code: 'size-too-small' };
  if (!ctx.image) throw { code: 'image-invalid' };
  const offset = Math.floor((size - modules.length * scale) / 2);
  const bytes = new Uint8Array(size * size * 4);
  const pixels = new Uint32Array(bytes.buffer);
  const palette = new Uint32Array(Uint8Array.of(...background.rgb, 255, ...foreground.rgb, 255).buffer);
  pixels.fill(palette[0]!);
  modules.forEach((row, y) => {
    const start = (offset + y * scale) * size;
    runs(row, (x, width) => {
      const left = start + offset + x * scale;
      pixels.fill(palette[1]!, left, left + width * scale);
    });
    for (let dy = 1; dy < scale; dy++) pixels.copyWithin(start + dy * size, start, start + size);
  });
  return ctx.image.encode({ width: size, height: size, data: bytes }, { type: pngType });
}

async function render(ctx: EngineContext, text: string, settings: ReturnType<typeof options>) {
  const { ecc, size, foreground, background, format } = settings;
  const modules = matrix(text, ecc);
  return format === 'svg' ? svg(modules, size, foreground, background) : png(ctx, modules, size, foreground, background);
}

export const generate: OperationHandler = async ({ inputs, params }, ctx) => {
  if (inputs.length) throw { code: 'invalid-input' };
  const text = params.text;
  if (typeof text !== 'string' || !text.length) throw { code: 'invalid-options' };
  const settings = options('generate', params);
  check(ctx);
  const bytes = await render(ctx, text, settings);
  check(ctx);
  const output = await ctx.files.write(bytes, {
    name: `qr-code.${settings.format}`,
    type: settings.format === 'png' ? pngType : svgType,
  });
  return { outputs: [output] };
};

function valuesFromList(contents: string, csv: boolean) {
  const lines = contents.split(/\r\n|\r|\n/);
  if (!lines.at(-1)) lines.pop(); // A final line terminator is not another line.
  const values: string[] = [];
  let skipped = 0;
  for (const line of lines) {
    const quoted = csv && /^"((?:[^"]|"")*)"$/.exec(line);
    const text = quoted ? quoted[1]!.replaceAll('""', '"') : line;
    if (!text.trim()) { skipped++; continue; }
    values.push(text);
    if (values.length > manifest.freeLimits.listValues!) throw { code: 'too-many-lines' };
  }
  if (!values.length) throw { code: 'empty-list' };
  return { values, skipped };
}

export const generateList: OperationHandler = async ({ inputs, params }, ctx) => {
  const action = manifest.actions.find(action => action.operation === 'generate-list')!;
  const file = inputs[0];
  if (inputs.length !== 1 || !file || !action.accepts.includes(file.type) || file.bytes > manifest.accepts.maxBytes) {
    throw { code: 'invalid-input' };
  }
  const settings = options('generate-list', params);
  check(ctx);
  const { values, skipped } = valuesFromList(new TextDecoder().decode(await ctx.files.read(file)), file.type === 'text/csv');
  const owned = new Set<string>();
  const zip = new Archive(ctx, 'qr-codes.zip', owned, settings.format === 'png' ? 0 : 6);
  try {
    await zip.open();
    for (const [index, text] of values.entries()) {
      await pause(ctx);
      const bytes = await render(ctx, text, settings);
      const number = String(index + 1).padStart(3, '0');
      await zip.entry(`qr-code-${number}.${settings.format}`, one(bytes));
      ctx.report({ stage: 'generate-list', done: index + 1, total: values.length });
    }
    return { outputs: [await zip.finish()], summary: { skipped } };
  } catch (error) {
    zip.stop();
    await Promise.allSettled([...owned].map(id => ctx.files.remove(id)));
    throw error;
  }
};
