import type { ArtifactRef, EngineContext, ImageCodec, JsonValue, OperationRequest, OperationResult, ParamsSchema, RasterImage } from '@repo/core/contract';
import { zipSync } from 'fflate';
import { cleanMarkText, extraOptions, imageOutputTypes, isHexColour, type ExtraMode } from '../extra-options.js';
import { manifest } from '../manifest.js';
import { fitScale, place, region, scaledSize, surface, type Size } from './rgba.js';
import { textMask, watermark } from './watermark.js';

const previewPixels = 1_000_000;
const webpSide = 16_383;

function check(ctx: EngineContext) {
  if (ctx.signal.aborted) throw { code: 'cancelled' };
}
async function checkpoint(ctx: EngineContext) {
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  check(ctx);
}

function options<S extends ParamsSchema>(schema: S, params: Record<string, JsonValue>) {
  const result: Record<string, JsonValue> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const value = Object.hasOwn(params, key) ? params[key] : spec.default;
    const valid = (() => {
      switch (spec.type) {
        case 'boolean': return typeof value === 'boolean';
        case 'string': return typeof value === 'string' && value.length <= spec.maxLength;
        case 'enum': return typeof value === 'string' && spec.values.includes(value);
        case 'number': return typeof value === 'number' && Number.isFinite(value) && value >= spec.min && value <= spec.max;
      }
    })();
    if (!valid) throw { code: 'invalid-options' };
    result[key] = value!;
  }
  for (const key of ['markColor', 'padColor', 'background']) {
    if (key in result && !isHexColour(result[key])) throw { code: 'invalid-options' };
  }
  return result as { [K in keyof S]: S[K]['default'] };
}

async function load(ref: ArtifactRef, codec: ImageCodec, ctx: EngineContext) {
  if (!codec.decodes.includes(ref.type)) throw { code: 'decode-unsupported' };
  const bytes = await ctx.files.read(ref);
  check(ctx);
  if (bytes.length > manifest.accepts.maxBytes) throw { code: 'intake-invalid' };
  const image = await codec.decode(bytes, ref.type);
  check(ctx);
  if (!Number.isSafeInteger(image.width) || !Number.isSafeInteger(image.height) || image.width < 1 || image.height < 1
    || image.width * image.height > manifest.freeLimits.maxPixels! || image.data.length !== image.width * image.height * 4) {
    throw { code: 'image-too-large' };
  }
  return image;
}

function outputType(codec: ImageCodec, requested: string, source: string, transparent: boolean) {
  if (transparent && requested === 'image/jpeg') throw { code: 'invalid-options' };
  const supported = imageOutputTypes.includes(source) && codec.encodes.includes(source);
  const type = requested === 'auto' ? supported && !(transparent && source === 'image/jpeg') ? source : 'image/png' : requested;
  if (!codec.encodes.includes(type)) throw { code: 'encode-unsupported' };
  return type;
}

function extension(type: string) { return type === 'image/jpeg' ? 'jpg' : type.slice(6); }
function basename(ref: ArtifactRef) {
  return ref.name.replace(/\.[^.]*$/, '').replace(/[\\/\p{Cc}]/gu, '_').replace(/^\.+/, '') || 'image';
}

async function resize(codec: ImageCodec, image: RasterImage, size: Size) {
  return size.width === image.width && size.height === image.height ? image : codec.resize(image, size);
}

function grayscale(image: RasterImage) {
  for (let i = 0; i < image.data.length; i += 4) {
    const gray = Math.round(0.2126 * image.data[i]! + 0.7152 * image.data[i + 1]! + 0.0722 * image.data[i + 2]!);
    image.data[i] = image.data[i + 1] = image.data[i + 2] = gray;
  }
  return image;
}

type PadOptions = ReturnType<typeof options<typeof extraOptions.pad>>;
async function pad(image: RasterImage, params: PadOptions, codec: ImageCodec, preview: boolean) {
  let { width, height } = image;
  if (params.padMode === 'border') {
    const border = Math.round(Math.min(width, height) * params.borderSize / 100);
    width += 2 * border;
    height += 2 * border;
  } else {
    const [rw, rh] = params.padRatio === 'custom' ? [params.ratioWidth, params.ratioHeight] : params.padRatio.split(':').map(Number) as [number, number];
    if (width * rh > height * rw) height = Math.ceil(width * rh / rw);
    else width = Math.ceil(height * rw / rh);
  }
  if (width * height > manifest.freeLimits.maxPixels!) throw { code: 'image-too-large' };
  const size = { width, height };
  const factor = preview ? fitScale(size, previewPixels) : 1;
  const source = await resize(codec, image, scaledSize(image, factor));
  const target = surface(scaledSize(size, factor), params.padFill === 'colour' ? params.padColor : undefined);
  place(target, source, Math.floor((target.width - source.width) / 2), Math.floor((target.height - source.height) / 2));
  return target;
}

type StitchOptions = ReturnType<typeof options<typeof extraOptions.stitch>>;
async function stitch(inputs: ArtifactRef[], params: StitchOptions, ctx: EngineContext, codec: ImageCodec, type: string, preview: boolean) {
  const vertical = params.stitchDirection === 'vertical';
  const sizes: Size[] = [];
  for (const [index, ref] of inputs.entries()) {
    await checkpoint(ctx);
    ctx.report({ stage: 'decode', done: index, total: inputs.length });
    // Keep only dimensions from this pass. The render pass decodes each image separately.
    const { width, height } = await load(ref, codec, ctx);
    sizes.push({ width, height });
  }
  const sides = sizes.map(size => vertical ? size.width : size.height);
  const cross = params.stitchFit === 'smallest' ? Math.min(...sides) : Math.max(...sides);
  const gap = Math.round(params.gap);
  let length = 0;
  const layout = sizes.map((size, index) => {
    const side = sides[index]!;
    const fitted = params.stitchFit === 'none' ? side : cross;
    const along = Math.max(1, Math.round((vertical ? size.height : size.width) * fitted / side));
    const item = { offset: length, centre: Math.floor((cross - fitted) / 2), fitted, along };
    length += along + gap;
    return item;
  });
  length -= gap;
  const size = vertical ? { width: cross, height: length } : { width: length, height: cross };
  const factor = fitScale(size, manifest.freeLimits.maxPixels!, type === 'image/webp' ? webpSide : Infinity);
  const scale = preview ? Math.min(factor, fitScale(size, previewPixels)) : factor;
  const budget = preview ? previewPixels : manifest.freeLimits.maxPixels!;
  // Preserve at least one scan line per input, even in very thin compositions.
  const outputLength = Math.max(inputs.length, Math.floor(length * scale));
  const outputCross = Math.max(1, Math.min(Math.floor(budget / outputLength), Math.floor(cross * scale)));
  const target = surface(vertical ? { width: outputCross, height: outputLength } : { width: outputLength, height: outputCross }, params.background);
  const alongScale = outputLength / length, crossScale = outputCross / cross;
  let afterPrevious = 0;
  for (const [index, ref] of inputs.entries()) {
    await checkpoint(ctx);
    const { offset, centre, fitted, along } = layout[index]!;
    const limit = outputLength - (inputs.length - index - 1);
    const start = Math.min(limit - 1, Math.max(afterPrevious, Math.round(offset * alongScale)));
    const end = Math.min(limit, Math.max(start + 1, Math.round((offset + along) * alongScale)));
    const run = end - start;
    const span = Math.max(1, Math.round(fitted * crossScale));
    const lane = scale === 1 ? centre : Math.floor((outputCross - span) / 2);
    afterPrevious = end;
    const image = await load(ref, codec, ctx);
    const resized = await resize(codec, image, vertical ? { width: span, height: run } : { width: run, height: span });
    place(target, resized, vertical ? lane : start, vertical ? start : lane, true);
    ctx.report({ stage: 'file-complete', done: index + 1, total: inputs.length });
  }
  return { target, factor };
}

type SplitOptions = ReturnType<typeof options<typeof extraOptions.split>>;
function grid(params: SplitOptions) {
  const [rows, cols] = params.grid === 'custom' ? [params.gridRows, params.gridCols] : params.grid.split('x').map(Number) as [number, number];
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows * cols > 100) throw { code: 'invalid-options' };
  return { rows, cols };
}

function splits(length: number, count: number) {
  const minimum = Math.floor(length / count), extra = length % count;
  return Array.from({ length: count }, (_, index) => ({
    offset: index * minimum + Math.min(index, extra),
    size: minimum + Number(index < extra),
  }));
}

export async function imageExtra(request: OperationRequest, ctx: EngineContext, mode: ExtraMode, preview = false): Promise<OperationResult> {
  check(ctx);
  const { inputs, params } = request;
  const min = mode === 'stitch' ? 2 : 1;
  const max = mode === 'stitch' ? 30 : preview || mode === 'split' ? 1 : manifest.accepts.maxFiles;
  const spec = manifest.operations.find(op => op.id === mode)!;
  if (inputs.length < min || inputs.length > max || inputs.some(ref => ref.bytes < 0 || ref.bytes > manifest.accepts.maxBytes || !spec.input.includes(ref.type))) {
    throw { code: 'intake-invalid' };
  }
  const codec = ctx.image;
  if (!codec) throw { code: 'codec-unavailable' };

  const shared = options(extraOptions.grayscale, params);
  const mark = mode === 'watermark' ? options(extraOptions.watermark, params) : undefined;
  const padding = mode === 'pad' ? options(extraOptions.pad, params) : undefined;
  const combining = mode === 'stitch' ? options(extraOptions.stitch, params) : undefined;
  const splitting = mode === 'split' ? options(extraOptions.split, params) : undefined;
  const tiles = splitting && grid(splitting);
  if (mark) {
    mark.markText = cleanMarkText(mark.markText);
    if (!mark.markText) throw { code: 'invalid-options' };
  }
  const typeFor = (ref: ArtifactRef) => outputType(codec, shared.outputFormat, ref.type, padding?.padFill === 'transparent');
  const firstType = typeFor(inputs[0]!);

  const outputs: ArtifactRef[] = [];
  const files: { inputId: string; outputId: string; width: number; height: number }[] = [];
  const warnings: NonNullable<OperationResult['warnings']> = [];
  const save = async (image: RasterImage, type: string, name: string) => {
    if (type === 'image/jpeg') {
      // JPEG is always opaque white behind clear pixels.
      for (let i = 0; i < image.data.length; i += 4) {
        const a = image.data[i + 3]! / 255;
        for (let c = 0; c < 3; c++) image.data[i + c] = Math.round(image.data[i + c]! * a + 255 * (1 - a));
        image.data[i + 3] = 255;
      }
    }
    const encodedType = preview ? 'image/png' : type;
    const encoded = await codec.encode(image, { type: encodedType, quality: shared.outputQuality });
    check(ctx);
    const ref = await ctx.files.write(encoded, { type: encodedType, name: `${name}.${extension(encodedType)}` });
    outputs.push(ref);
    check(ctx);
    return { ref, encoded };
  };

  try {
    if (combining) {
      const { target, factor } = await stitch(inputs, combining, ctx, codec, firstType, preview);
      await save(target, firstType, 'combined');
      if (factor < 1) warnings.push({ code: 'scaled', detail: { factor } });
      await checkpoint(ctx);
      return { outputs, warnings, summary: { width: target.width, height: target.height } };
    }
    if (splitting && tiles) {
      const ref = inputs[0]!;
      let image = await load(ref, codec, ctx);
      const { rows, cols } = tiles;
      if (image.width < cols || image.height < rows) throw { code: 'invalid-options' };
      if (splitting.squareTiles) {
        const side = Math.floor(Math.min(image.width / cols, image.height / rows));
        const width = side * cols, height = side * rows;
        image = region(image, Math.floor((image.width - width) / 2), Math.floor((image.height - height) / 2), width, height);
      }
      const base = basename(ref);
      if (preview) {
        const scaled = await resize(codec, image, scaledSize(image, fitScale(image, previewPixels)));
        await save(scaled, firstType, base);
        await checkpoint(ctx);
        return { outputs, summary: { width: scaled.width, height: scaled.height, rows, cols } };
      }
      const entries: Record<string, Uint8Array> = Object.create(null);
      let index = 0;
      const total = rows * cols;
      const columns = splits(image.width, cols);
      for (const row of splits(image.height, rows)) {
        for (const column of columns) {
          await checkpoint(ctx);
          const tile = region(image, column.offset, row.offset, column.size, row.size);
          const suffix = String(++index).padStart(total > 99 ? 3 : 2, '0');
          const { ref: output, encoded } = await save(tile, firstType, `${base}-${suffix}`);
          entries[output.name] = encoded;
          ctx.report({ stage: 'encode', done: index, total });
        }
      }
      await checkpoint(ctx);
      outputs.push(await ctx.files.write(zipSync(entries, { level: 0 }), { name: `${base}-tiles.zip`, type: 'application/zip' }));
      await checkpoint(ctx);
      return { outputs, summary: { rows, cols } };
    }

    let mask: RasterImage | undefined;
    for (const [index, ref] of inputs.entries()) {
      await checkpoint(ctx);
      ctx.report({ stage: 'decode', done: index, total: inputs.length });
      try {
        const type = typeFor(ref);
        const original = await load(ref, codec, ctx);
        const small = preview ? scaledSize(original, fitScale(original, previewPixels)) : original;
        let image = padding ? await pad(original, padding, codec, preview) : await resize(codec, original, small);
        if (mark) {
          mask ??= await textMask(codec, mark);
          check(ctx);
          image = await watermark(image, original, mask, codec, mark);
        }
        if (mode === 'grayscale') grayscale(image);
        check(ctx);
        ctx.report({ stage: 'encode', done: index, total: inputs.length });
        const { ref: output } = await save(image, type, basename(ref));
        files.push({ inputId: ref.id, outputId: output.id, width: image.width, height: image.height });
      } catch (problem) {
        check(ctx);
        const code = (problem as { code?: string })?.code ?? 'image-invalid';
        if (preview || code === 'invalid-options' || inputs.length === 1 && mode === 'pad' && code === 'image-too-large') throw { code };
        warnings.push({ code: ['decode-unsupported', 'file-unavailable', 'file-not-found', 'image-too-large', 'intake-invalid', 'encode-unsupported'].includes(code) ? code : 'image-invalid', detail: { inputId: ref.id } });
      }
      ctx.report({ stage: 'file-complete', done: index + 1, total: inputs.length });
    }
    await checkpoint(ctx);
    const size = files[0];
    return { outputs, warnings, summary: { files, ...(preview && size ? { width: size.width, height: size.height } : {}) } };
  } catch (problem) {
    await Promise.all(outputs.map(ref => ctx.files.remove(ref.id)));
    const code = (problem as { code?: string })?.code;
    throw { code: code ?? 'image-invalid' };
  }
}
