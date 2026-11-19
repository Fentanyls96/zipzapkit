import type { JsonValue, OperationHandler, ToolEngine } from '@repo/core/contract';
import { capabilities, exportGif, exportMedia, inspect, type AudioSettings, type Container, type Quality, type VideoFormat } from './adapter.js';
import { manifest } from '../manifest.js';
export { prepareFlacEncoder } from './adapter.js';

function options(operation: string, params: Record<string, JsonValue>) {
  const schema = manifest.operations.find(spec => spec.id === operation)!.params;
  if (Object.keys(params).some(key => !Object.hasOwn(schema, key))) throw { code: 'invalid-options' };
  const result: Record<string, JsonValue> = {};
  for (const [key, spec] of Object.entries(schema)) {
    const value = Object.hasOwn(params, key) ? params[key] : spec.default;
    if (spec.type === 'enum' && (typeof value !== 'string' || !spec.values.includes(value)) ||
        spec.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value) || value < spec.min || value > spec.max)) {
      throw { code: operation === 'gif' ? 'gif-limit' : 'invalid-options' };
    }
    result[key] = value!;
  }
  return result;
}

function single(handler: OperationHandler): OperationHandler {
  return (request, ctx) => {
    if (ctx.signal.aborted) throw { code: 'cancelled' };
    if (request.inputs.length !== 1) throw { code: 'input-unsupported' };
    return handler(request, ctx);
  };
}

export const engine: ToolEngine = {
  operations: {
    inspect: single(({ inputs, params }, ctx) => {
      options('inspect', params);
      return inspect(inputs[0]!, ctx);
    }),
    capabilities: async ({ inputs, params }, ctx) => {
      if (ctx.signal.aborted) throw { code: 'cancelled' };
      if (inputs.length > 1) throw { code: 'input-unsupported' };
      const settings = options('capabilities', params) as AudioSettings & { quality: Quality };
      return capabilities(inputs[0], settings, ctx, params.audioFormat === 'flac');
    },
    remux: single(({ inputs, params }, ctx) => {
      const { container } = options('remux', params);
      return exportMedia(inputs[0]!, { operation: 'remux', container: container as Container }, ctx);
    }),
    trim: single(({ inputs, params }, ctx) => {
      const range = options('trim', params) as { mode: 'fast' | 'exact'; start: number; end: number };
      return exportMedia(inputs[0]!, { operation: 'trim', ...range }, ctx);
    }),
    convert: single(({ inputs, params }, ctx) => {
      const { videoFormat } = options('convert', params);
      return exportMedia(inputs[0]!, { operation: 'convert', videoFormat: videoFormat as VideoFormat }, ctx);
    }),
    compress: single(({ inputs, params }, ctx) => {
      const { maxHeight, quality } = options('compress', params);
      return exportMedia(inputs[0]!, { operation: 'compress', maxHeight: Number(maxHeight), quality: quality as Quality }, ctx);
    }),
    gif: single(async ({ inputs, params }, ctx) => {
      const settings = options('gif', params) as { start: number; end: number; width: number; fps: number };
      return exportGif(inputs[0]!, settings, ctx);
    }),
    'remove-audio': single(({ inputs, params }, ctx) => {
      options('remove-audio', params);
      return exportMedia(inputs[0]!, { operation: 'remove-audio' }, ctx);
    }),
    'extract-audio': single(({ inputs, params }, ctx) => {
      const { audioFormat } = options('extract-audio', params);
      return exportMedia(inputs[0]!, { operation: 'extract-audio', audioFormat: audioFormat as 'original' | 'aac' | 'opus' }, ctx);
    }),
    'audio-convert': single(({ inputs, params }, ctx) => {
      const settings = options('audio-convert', params) as AudioSettings;
      return exportMedia(inputs[0]!, { operation: 'audio-convert', ...settings }, ctx);
    }),
  },
};
