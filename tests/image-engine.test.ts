import { expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import type { EngineContext, ImageCodec, Progress, RasterImage } from '@repo/core/contract';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
import { engine, flattenAlpha, resizeDimensions, type ConvertParams } from '../packages/tools/image-convert/src/engine';
import { manifest, engineErrorCodes } from '../packages/tools/image-convert/src/manifest';
import { validateManifest, resolveParams } from '@repo/core';

const pixels:RasterImage={width:4,height:2,data:Uint8Array.from({length:32},(_,i)=>[40,80,120,128][i%4]!)};
const defaults=resolveParams(manifest.operations[0]!.params,{},{});
function setup(image:ImageCodec=createNodeImageCodec()) {
  const files=new MemoryFileStore(),signal={aborted:false},progress:Progress[]=[];
  const ctx:EngineContext={files,image,signal,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},report:value=>progress.push(value)};
  return {ctx,files,signal,progress};
}
async function input(h:ReturnType<typeof setup>,name='source.png') {return h.files.write(await h.ctx.image!.encode(pixels,{type:'image/png'}),{name,type:'image/png'});}
it('has a valid, entirely free manifest and distinct presets',()=>{
  expect(validateManifest(manifest,engineErrorCodes)).toEqual([]);expect(manifest.features).toEqual([]);expect(manifest.network).toBe('none');expect(manifest.assets).toEqual([]);
  expect(new Set(manifest.presets.map(p=>p.content.en?.title)).size).toBe(manifest.presets.length);expect(new Set(manifest.presets.map(p=>p.content.en?.description)).size).toBe(manifest.presets.length);
});
it('converts a real PNG from pixels, preserving alpha and omitting source metadata',async()=>{
  const h=setup(),source=new Uint8Array(await readFile(new URL('../packages/tools/image-convert/fixtures/rgba-metadata.png',import.meta.url)));
  expect(new TextDecoder().decode(source)).toContain('eXIf');
  const ref=await h.files.write(source,{name:'source.png',type:'image/png'});
  const result=await engine.operations.convert!({inputs:[ref],params:{...defaults,format:'image/png'}},h.ctx);
  expect(result.outputs[0]).toMatchObject({type:'image/png',name:'source.png'});
  const bytes=await h.files.read(result.outputs[0]!);
  expect(await h.ctx.image!.decode(bytes,'image/png')).toEqual(pixels);
  const chunkNames=[];for(let i=8;i<bytes.length;) {chunkNames.push(new TextDecoder().decode(bytes.subarray(i+4,i+8)));i+=new DataView(bytes.buffer,bytes.byteOffset+i,4).getUint32(0)+12;}
  expect(chunkNames).toEqual(['IHDR','IDAT','IEND']);expect(result.summary).toMatchObject({files:[{originalWidth:4,originalHeight:2,width:4,height:2}]});
  expect(h.progress).toContainEqual({stage:'file-complete',done:1,total:1});
});
it('resizes a PNG and never upscales in either aspect mode',async()=>{
  const h=setup(),ref=await input(h);
  const result=await engine.operations.convert!({inputs:[ref],params:{...defaults,format:'image/png',resize:true,maxWidth:2,maxHeight:2}},h.ctx);
  const resized=await h.ctx.image!.decode(await h.files.read(result.outputs[0]!),'image/png');
  expect([resized.width,resized.height]).toEqual([2,1]);expect([...resized.data]).toEqual([...pixels.data.slice(0,8)]);
  const p={...defaults,resize:true,maxWidth:50,maxHeight:50} as unknown as ConvertParams;
  expect(resizeDimensions(4,2,p)).toEqual({width:4,height:2});expect(resizeDimensions(4,2,{...p,keepAspect:false,maxHeight:1})).toEqual({width:4,height:1});
  expect(resizeDimensions(4000,1,{...p,maxWidth:1,maxHeight:1})).toEqual({width:1,height:1});
});
it('flattens pixels onto the chosen JPEG background and forwards lossy quality',async()=>{
  const h=setup(),ref=await input(h),base=h.ctx.image!;
  const encode=vi.fn(async(image:RasterImage)=>base.encode(image,{type:'image/png'}));
  h.ctx.image={...base,encodes:['image/jpeg'],encode};
  await engine.operations.convert!({inputs:[ref],params:{...defaults,format:'image/jpeg',background:'#ffffff',quality:0.42}},h.ctx);
  expect(encode.mock.calls[0]![0].data.slice(0,4)).toEqual(new Uint8Array([147,167,187,255]));
  expect(encode).toHaveBeenCalledWith(expect.anything(),{type:'image/jpeg',quality:0.42});
  expect(flattenAlpha({width:1,height:1,data:new Uint8Array([255,0,0,0])},'#123456').data).toEqual(new Uint8Array([18,52,86,255]));
  expect(pixels.data[3]).toBe(128);
});
it('reports a bad file and an unsupported decoder and continues the batch sequentially',async()=>{
  const h=setup(),one=await input(h,'one.png'),bad=await h.files.write(new Uint8Array([1,2,3]),{name:'bad.png',type:'image/png'}),two=await input(h,'two.png');
  const empty=await h.files.write(new Uint8Array(),{name:'empty.png',type:'image/png'});
  const avif={...bad,id:'avif',type:'image/avif'};
  const result=await engine.operations.convert!({inputs:[one,bad,empty,avif,two],params:{...defaults,format:'image/png'}},h.ctx);
  expect(result.outputs.map(ref=>ref.name)).toEqual(['one.png','two.png']);
  expect(result.warnings).toEqual([{code:'image-invalid',detail:{inputId:bad.id}},{code:'image-invalid',detail:{inputId:empty.id}},{code:'decode-unsupported',detail:{inputId:'avif'}}]);
  expect(h.progress.filter(p=>p.stage==='file-complete').map(p=>p.done)).toEqual([1,2,3,4,5]);
});
it('cleans completed outputs on cancellation and never starts the next file',async()=>{
  const h=setup(),one=await input(h),two=await input(h),decode=vi.spyOn(h.ctx.image!,'decode'),remove=vi.spyOn(h.files,'remove');
  h.ctx.report=value=>{if(value.stage==='file-complete')h.signal.aborted=true;};
  await expect(engine.operations.convert!({inputs:[one,two],params:{...defaults,format:'image/png'}},h.ctx)).rejects.toEqual({code:'cancelled'});
  expect(decode).toHaveBeenCalledTimes(1);expect(remove).toHaveBeenCalledTimes(1);expect(await h.files.read(one)).toBeTruthy();
  await expect(h.files.read({ ...one,id:remove.mock.calls[0]![0] })).rejects.toMatchObject({code:'file-not-found'});
});
it('cancels after an awaited encoder and before writing its output',async()=>{
  const h=setup(),ref=await input(h),base=h.ctx.image!;
  h.ctx.image={...base,async encode(image,opts){const result=await base.encode(image,opts);h.signal.aborted=true;return result;}};
  const write=vi.spyOn(h.files,'write');
  await expect(engine.operations.convert!({inputs:[ref],params:{...defaults,format:'image/png'}},h.ctx)).rejects.toEqual({code:'cancelled'});expect(write).not.toHaveBeenCalled();
});
it('rejects unavailable codecs, unsupported outputs, invalid options and intake limits',async()=>{
  const h=setup(),ref=await input(h),request={inputs:[ref],params:{...defaults,format:'image/png'}};
  delete h.ctx.image;await expect(engine.operations.convert!(request,h.ctx)).rejects.toEqual({code:'codec-unavailable'});
  h.ctx.image=createNodeImageCodec();
  await expect(engine.operations.convert!({...request,params:{...request.params,format:'image/webp'}},h.ctx)).rejects.toEqual({code:'encode-unsupported'});
  for(const params of [{quality:2},{maxWidth:0},{background:'red'},{maxHeight:1.2}])await expect(engine.operations.convert!({...request,params:{...request.params,...params}},h.ctx)).rejects.toEqual({code:'invalid-options'});
  for(const inputs of [[],Array(51).fill(ref),[{...ref,bytes:40*1048576+1}]])await expect(engine.operations.convert!({...request,inputs},h.ctx)).rejects.toEqual({code:'intake-invalid'});
});
it('bundles all outputs without overwriting duplicate or unsafe names and supports cancellation',async()=>{
  const h=setup(),one=await input(h,'../same.png'),two=await input(h,'../same.png');
  const result=await engine.operations.bundle!({inputs:[one,two],params:{}},h.ctx);
  const entries=unzipSync(await h.files.read(result.outputs[0]!));expect(Object.keys(entries)).toEqual(['1-_same.png','2-_same.png']);
  expect(entries['1-_same.png']).toEqual(await h.files.read(one));
  h.signal.aborted=true;await expect(engine.operations.bundle!({inputs:[one],params:{}},h.ctx)).rejects.toEqual({code:'cancelled'});
});
