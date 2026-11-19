import { extraModes, isExtraMode } from '../extra-options.js';
import { imageExtra } from './extras.js';
import { imageAction } from './actions.js';
import { photoDetails, removeDetails } from './details.js';
import type { ArtifactRef, EngineContext, ImageCodec, OperationRequest, OperationResult, RasterImage, ToolEngine } from '@repo/core/contract';
import { zipSync } from 'fflate';
import { manifest } from '../manifest.js';

export interface ConvertParams { format: string; quality: number; resize: boolean; maxWidth: number; maxHeight: number; keepAspect: boolean; background: string; }
export interface ConvertedFile { inputId: string; outputId: string; originalWidth: number; originalHeight: number; width: number; height: number; }
function check(ctx: EngineContext) { if (ctx.signal.aborted) throw { code: 'cancelled' }; }
async function yieldTask(ctx: EngineContext) { await new Promise<void>(resolve => setTimeout(resolve,0)); check(ctx); }
function codec(ctx: EngineContext): ImageCodec {
  if (!ctx.image || !ctx.image.decodes.length || !ctx.image.encodes.length) throw { code: 'codec-unavailable' };
  return ctx.image;
}
export function resizeDimensions(width: number, height: number, params: ConvertParams) {
  if (!params.resize) return { width, height };
  if (!params.keepAspect) return { width: Math.min(width,params.maxWidth), height: Math.min(height,params.maxHeight) };
  const scale = Math.min(1, params.maxWidth/width, params.maxHeight/height);
  return { width: Math.max(1,Math.floor(width*scale)), height: Math.max(1,Math.floor(height*scale)) };
}
export function flattenAlpha(image: RasterImage, background: string): RasterImage {
  const rgb = [1,3,5].map(offset => parseInt(background.slice(offset,offset+2),16));
  const data = image.data.slice();
  for (let i=0; i<data.length; i+=4) {
    const alpha = data[i+3]!/255;
    for (let c=0;c<3;c++) data[i+c] = Math.round(data[i+c]!*alpha+rgb[c]!*(1-alpha));
    data[i+3] = 255;
  }
  return { ...image, data };
}
function validateInputs(inputs: ArtifactRef[], types: string[]) {
  if (!inputs.length || inputs.length > manifest.accepts.maxFiles || inputs.some(ref => ref.bytes > manifest.accepts.maxBytes || ref.bytes < 0 || !types.includes(ref.type))) throw { code: 'intake-invalid' };
}
async function convert(request: OperationRequest<Partial<ConvertParams>>, ctx: EngineContext): Promise<OperationResult> {
  check(ctx);
  const imageCodec = codec(ctx);
  validateInputs(request.inputs,manifest.accepts.types.filter(type=>type!=='image/svg+xml'));
  const params = { format: 'image/jpeg', quality: 0.85, resize: false, maxWidth: 1920, maxHeight: 1080, keepAspect: true, background: '#ffffff', ...request.params };
  if (!['image/jpeg','image/png','image/webp'].includes(params.format) || !Number.isFinite(params.quality) || params.quality < 0 || params.quality > 1 || typeof params.resize !== 'boolean' || typeof params.keepAspect !== 'boolean' || !/^#[\da-f]{6}$/i.test(params.background) || [params.maxWidth,params.maxHeight].some(n => !Number.isInteger(n) || n < 1 || n > 20000)) throw { code: 'invalid-options' };
  if (!imageCodec.encodes.includes(params.format)) throw { code: 'encode-unsupported' };
  const outputs: ArtifactRef[] = [], files: ConvertedFile[] = [];
  const warnings: NonNullable<OperationResult['warnings']> = [];
  try {
    for (let index=0; index<request.inputs.length; index++) {
      await yieldTask(ctx);
      const ref = request.inputs[index]!;
      ctx.report({stage:'decode',done:index,total:request.inputs.length});
      try {
        if (!imageCodec.decodes.includes(ref.type)) throw { code: 'decode-unsupported' };
        const bytes = await ctx.files.read(ref); check(ctx);
        if (bytes.length > manifest.accepts.maxBytes) throw {code:'intake-invalid'};
        const original = await imageCodec.decode(bytes,ref.type); check(ctx);
        if (original.width*original.height > manifest.freeLimits.maxPixels! || original.data.length !== original.width*original.height*4) throw { code: 'image-too-large' };
        const size = resizeDimensions(original.width,original.height,params);
        let image = size.width === original.width && size.height === original.height ? original : await imageCodec.resize(original,size);
        check(ctx);
        if (params.format === 'image/jpeg') image = flattenAlpha(image,params.background);
        ctx.report({stage:'encode',done:index,total:request.inputs.length});
        const encoded = await imageCodec.encode(image,{type:params.format,quality:params.quality}); check(ctx);
        const extension = params.format === 'image/jpeg' ? 'jpg' : params.format.split('/')[1]!;
        const output = await ctx.files.write(encoded,{type:params.format,name:`${ref.name.replace(/\.[^.]*$/,'') || 'image'}.${extension}`});
        outputs.push(output); check(ctx);
        files.push({inputId:ref.id,outputId:output.id,originalWidth:original.width,originalHeight:original.height,width:size.width,height:size.height});
      } catch (error) {
        check(ctx);
        const code = (error as {code?:string})?.code;
        warnings.push({code:code && ['decode-unsupported','image-too-large','file-unavailable','file-not-found','intake-invalid'].includes(code) ? code : 'image-invalid',detail:{inputId:ref.id}});
      }
      ctx.report({stage:'file-complete',done:index+1,total:request.inputs.length});
    }
    await yieldTask(ctx);
    return {outputs,summary:{files:files.map(file => ({...file}))},warnings};
  } catch(error) { await Promise.all(outputs.map(ref => ctx.files.remove(ref.id))); throw error; }
}
async function bundle(request: OperationRequest, ctx: EngineContext): Promise<OperationResult> {
  check(ctx);
  // Outputs can be larger than sources; the input file size limit does not apply here.
  if (!request.inputs.length || request.inputs.length > manifest.accepts.maxFiles || request.inputs.some(ref => !['image/jpeg','image/png','image/webp'].includes(ref.type))) throw {code:'intake-invalid'};
  const entries: Record<string, Uint8Array> = Object.create(null);
  for (let i=0;i<request.inputs.length;i++) {
    await yieldTask(ctx);
    const ref = request.inputs[i]!;
    const safe = ref.name.replace(/[\\/\x00-\x1f]/g,'_').replace(/^\.+/,'') || 'image';
    // Prefix guarantees uniqueness, including identical names and reserved object keys.
    entries[`${i+1}-${safe}`] = await ctx.files.read(ref); check(ctx);
    ctx.report({stage:'bundle',done:i+1,total:request.inputs.length});
  }
  const bytes = zipSync(entries,{level:0});
  await yieldTask(ctx);
  const ref = await ctx.files.write(bytes,{name:'images.zip',type:'application/zip'});
  if (ctx.signal.aborted) { await ctx.files.remove(ref.id); check(ctx); }
  return {outputs:[ref]};
}
export const engine: ToolEngine = { operations: {
  'photo-details': photoDetails, 'remove-details': removeDetails,
  convert, bundle,
  crop: (request,ctx)=>imageAction(request,ctx,'crop'),
  rotate: (request,ctx)=>imageAction(request,ctx,'rotate'),
  svg: (request,ctx)=>imageAction(request,ctx,'svg'),
  favicon: (request,ctx)=>imageAction(request,ctx,'favicon'),
  ...Object.fromEntries(extraModes.map(mode => [mode, (request: OperationRequest, ctx: EngineContext) => imageExtra(request, ctx, mode)])),
  preview: (request, ctx) => isExtraMode(request.params.mode)
    ? imageExtra(request, ctx, request.params.mode, true)
    : imageAction(request, ctx, 'preview'),
  async capabilities(_request,ctx) { check(ctx); const image = codec(ctx); return {outputs:[],summary:{decodes:[...image.decodes],encodes:[...image.encodes]}}; },
} };
