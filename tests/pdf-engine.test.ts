import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument } from '@cantoo/pdf-lib';
import { unzipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { engine, parseRanges } from '../packages/tools/pdf-kit/src/engine';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
import type { ArtifactRef, EngineContext, JsonValue, PageRasterizer } from '@repo/core/contract';
const fixture=(name:string)=>readFile(new URL(`../packages/tools/pdf-kit/fixtures/${name}`,import.meta.url)).then(bytes=>new Uint8Array(bytes));
function context() {
  const ctx:EngineContext={files:new MemoryFileStore(),assets:new RejectingAssetLoader(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},entitlements:new StaticEntitlements(),signal:{aborted:false},report:vi.fn(),image:createNodeImageCodec()};
  return ctx;
}
async function input(ctx:EngineContext,name='mixed.pdf'){return ctx.files.write(await fixture(name),{type:name.endsWith('.png')?'image/png':name.endsWith('.jpg')?'image/jpeg':'application/pdf',name});}
const run=(op:string,inputs:ArtifactRef[],ctx:EngineContext,params:Record<string,JsonValue>={})=>engine.operations[op]!({inputs,params},ctx);
async function text(bytes:Uint8Array){const task=getDocument({data:bytes,verbosity:0,useSystemFonts:false,disableFontFace:true});try{const doc=await task.promise;const texts=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);texts.push((await p.getTextContent()).items.map(item=>'str'in item?item.str:'').join(' '));p.cleanup();}return texts;}finally{await task.destroy();}}
describe('PDF page range grammar',()=>{
  it.each([['1-3, 4',[[0,1,2],[3]]],['2-',[[1,2,3]]],['4,1-2',[[3],[0,1]]],[' 1 - 2 , 4 ',[[0,1],[3]]]])('parses %s',(value,expected)=>expect(parseRanges(value as string,4)).toEqual(expected));
  it.each(['','0','5','2-1','1-5','1,1','1-3,3-4','1,,2','-2','1.5','1-2-3','1,','Infinity'])('rejects %s',value=>expect(()=>parseRanges(value,4)).toThrow());
});
it('merges mixed sizes without rasterising and keeps text and rotation',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('merge',[ref,ref],ctx);const bytes=await ctx.files.read(result.outputs[0]!);
  const doc=await PDFDocument.load(bytes);expect(doc.getPageCount()).toBe(8);expect(doc.getPage(0).getSize()).toEqual({width:300,height:400});expect(doc.getPage(1).getRotation().angle).toBe(90);expect(doc.getPage(5).getRotation().angle).toBe(90);
  expect(await text(bytes)).toEqual(Array.from({length:8},(_,i)=>`Fixture page ${i%4+1}`));expect(ctx.report).toHaveBeenLastCalledWith({stage:'pages',done:8,total:8});
});
it('splits ranges, makes ZIP pieces and keeps page geometry',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('split',[ref],ctx,{ranges:'1-2,4'});const files=unzipSync(await ctx.files.read(result.outputs[0]!));expect(Object.keys(files)).toEqual(['pages-1-2.pdf','page-4.pdf']);const doc=await PDFDocument.load(files['pages-1-2.pdf']!);expect(doc.getPage(1).getRotation().angle).toBe(90);expect(await text(files['page-4.pdf']!)).toEqual(['Fixture page 4']);
  const single=await run('split',[ref],ctx,{ranges:'2-'});expect(single.outputs[0]!.type).toBe('application/pdf');expect((await PDFDocument.load(await ctx.files.read(single.outputs[0]!))).getPageCount()).toBe(3);
});
it('splits every N pages including the final partial group',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('split',[ref],ctx,{splitMode:'every',every:3});const files=unzipSync(await ctx.files.read(result.outputs[0]!));expect(Object.keys(files)).toEqual(['pages-1-3.pdf','page-4.pdf']);
});
it('reorders, rotates, duplicates and removes pages while keeping selectable text',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('organise',[ref],ctx,{pages:JSON.stringify([{page:2,rotation:90},{page:1,rotation:0},{page:2,rotation:0}])});const bytes=await ctx.files.read(result.outputs[0]!),doc=await PDFDocument.load(bytes);
  expect(doc.getPages().map(page=>page.getRotation().angle)).toEqual([180,0,90]);expect(result.summary).toEqual({pages:3,removed:2});expect(await text(bytes)).toEqual(['Fixture page 2','Fixture page 1','Fixture page 2']);
  await expect(run('organise',[ref],ctx,{pages:'[]'})).rejects.toEqual({code:'empty-pages'});
  for(const pages of ['bad','{}','[null]','[{"page":5,"rotation":0}]','[{"page":1,"rotation":45}]'])await expect(run('organise',[ref],ctx,{pages})).rejects.toEqual({code:'invalid-options'});
});
it('inspects all page sizes and flags without rendering',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('inspect',[ref],ctx);expect(result.outputs).toEqual([]);expect(result.summary).toMatchObject({total:4,documents:[{pages:[{page:1,width:300,height:400,rotation:0},{page:2,rotation:90},{page:3},{page:4}]}]});
});
it('extracts text with page breaks and reports pages without a text layer plainly',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('text',[ref],ctx);const value=new TextDecoder().decode(await ctx.files.read(result.outputs[0]!));expect(value).toContain('--- Page 2 ---\nFixture page 2');expect(value.split('\f')).toHaveLength(4);await expect(run('text',[await input(ctx,'blank.pdf')],ctx)).rejects.toEqual({code:'no-text-layer'});
});
it('makes image PDFs with fit, A4, Letter, margins and ordered pages',async()=>{
  const ctx=context(),ref=await input(ctx,'pixel.png');
  for(const [pageSize,width,height] of [['fit',21,21],['a4',595.28,841.89],['letter',612,792]] as const){const result=await run('from-images',[ref,ref],ctx,{pageSize,margin:10});const doc=await PDFDocument.load(await ctx.files.read(result.outputs[0]!));expect(doc.getPageCount()).toBe(2);expect(doc.getPage(0).getWidth()).toBeCloseTo(width);expect(doc.getPage(0).getHeight()).toBeCloseTo(height);expect(doc.getPage(0).node.Resources()!.toString()).toContain('Image');}
});
function rasterDouble(){let active=0,max=0;const calls:{page:number;scale:number}[]=[];const close=vi.fn(async()=>{active--;});const port:PageRasterizer={async open(){max=Math.max(max,++active);return {async render(page,scale){calls.push({page,scale});return {width:2,height:1,data:new Uint8Array([255,255,255,255,0,0,0,255])};},close};}};return {port,calls,close,max:()=>max};}
it.each(['image/png','image/jpeg'])('renders %s in page order, only one open session, with deterministic names',async format=>{
  const ctx=context(),ref=await input(ctx),raster=rasterDouble();ctx.pages=raster.port;
  const encode=vi.fn(ctx.image!.encode);ctx.image={...ctx.image!,encode:async(image,options)=>{encode(image,{type:'image/png'});return new Uint8Array([options.type==='image/jpeg'?255:137,options.quality??0]);}};
  const result=await run('images',[ref,ref],ctx,{format,scale:2});const files=unzipSync(await ctx.files.read(result.outputs[0]!));expect(Object.keys(files)).toHaveLength(8);expect(Object.keys(files)[7]).toBe(`pdf-2-page-4.${format==='image/png'?'png':'jpg'}`);expect(raster.calls.map(call=>call.page)).toEqual([1,2,3,4,1,2,3,4]);expect(raster.calls.every(call=>call.scale===2)).toBe(true);expect(raster.max()).toBe(1);expect(raster.close).toHaveBeenCalledTimes(2);
});
it('renders a single thumbnail and closes the raster port',async()=>{
  const ctx=context(),ref=await input(ctx),raster=rasterDouble();ctx.pages=raster.port;const result=await run('thumbnail',[ref],ctx,{page:2});expect(result.outputs[0]!.type).toBe('image/png');expect(raster.calls[0]!.page).toBe(2);expect(raster.calls[0]!.scale).toBeLessThanOrEqual(0.5);expect(raster.close).toHaveBeenCalledOnce();
});
it.each(['inspect','merge','split','organise','images','thumbnail','text'])('refuses locked PDFs for %s',async op=>{
  const ctx=context(),ref=await input(ctx,'locked.pdf');ctx.pages=rasterDouble().port;
  await expect(run(op,op==='merge'?[ref,ref]:[ref],ctx,{ranges:'1'})).rejects.toEqual({code:'locked-pdf'});expect(manifest.content.en.errorMessages['locked-pdf']).toBe('This PDF is locked. Unlock it first.');
});
it('fixture encryption has a real password and opens with its fixture password',async()=>{
  const bytes=await fixture('locked.pdf'),bad=getDocument({data:bytes.slice(),verbosity:0});await expect(bad.promise).rejects.toMatchObject({name:'PasswordException'});await bad.destroy();const good=getDocument({data:bytes.slice(),password:'fixture',verbosity:0});try{expect((await good.promise).numPages).toBe(1);}finally{await good.destroy();}
});
it.each(['merge','split','organise','images','text'])('cancels %s mid-run and leaves no partial artifacts',async op=>{
  const ctx=context(),ref=await input(ctx),write=vi.spyOn(ctx.files,'write');ctx.pages=rasterDouble().port;ctx.report=progress=>{if(progress.done===1)(ctx.signal as {aborted:boolean}).aborted=true;};
  await expect(run(op,op==='merge'?[ref,ref]:[ref],ctx,{ranges:'1-2,3-4'})).rejects.toEqual({code:'cancelled'});expect(write).not.toHaveBeenCalled();
});
it('cleans an output if cancellation arrives during storage write',async()=>{
  const ctx=context(),ref=await input(ctx),write=ctx.files.write.bind(ctx.files),remove=vi.spyOn(ctx.files,'remove');ctx.files.write=async(bytes,meta)=>{const result=await write(bytes,meta);(ctx.signal as {aborted:boolean}).aborted=true;return result;};await expect(run('organise',[ref],ctx)).rejects.toEqual({code:'cancelled'});expect(remove).toHaveBeenCalledOnce();
});
it('enforces byte, total page, output page and count limits before producing outputs',async()=>{
  const ctx=context(),ref=await input(ctx),write=vi.spyOn(ctx.files,'write');await expect(run('merge',[{...ref,bytes:manifest.accepts.maxBytes+1},ref],ctx)).rejects.toEqual({code:'file-too-large'});await expect(run('merge',[ref],ctx)).rejects.toEqual({code:'too-many-files'});await expect(run('images',Array(11).fill(ref),ctx)).rejects.toEqual({code:'too-many-files'});await expect(run('organise',[ref],ctx,{pages:JSON.stringify(Array(2001).fill({page:1,rotation:0}))})).rejects.toEqual({code:'page-limit'});expect(write).not.toHaveBeenCalled();
  const large=await PDFDocument.create();for(let i=0;i<1001;i++)large.addPage([20,20]);const many=await ctx.files.write(await large.save(),{type:'application/pdf',name:'many.pdf'});await expect(run('merge',[many,many],ctx)).rejects.toEqual({code:'page-limit'});
  const tooMany=await PDFDocument.create();for(let i=0;i<2001;i++)tooMany.addPage([20,20]);const over=await ctx.files.write(await tooMany.save(),{type:'application/pdf',name:'over.pdf'});await expect(run('inspect',[over],ctx)).rejects.toEqual({code:'page-limit'});
});
it('fails clearly for unavailable raster ports and invalid options',async()=>{
  const ctx=context(),ref=await input(ctx);await expect(run('images',[ref],ctx)).rejects.toEqual({code:'raster-unavailable'});ctx.pages=rasterDouble().port;for(const scale of [0,5,NaN])await expect(run('images',[ref],ctx,{scale})).rejects.toEqual({code:'invalid-options'});await expect(run('images',[ref],ctx,{format:'image/webp'})).rejects.toEqual({code:'invalid-options'});
});
it('contains only free offline actions and complete labels',()=>{expect(manifest.features).toEqual([]);expect(manifest.network).toBe('none');expect(manifest.benchmarks).toEqual([]);for(const action of manifest.actions)expect(manifest.content.en.ui[`action.${action.id}`]).toBeTruthy();});
it('extracts nonadjacent ranges into one PDF with the requested page order',async()=>{
  const ctx=context(),ref=await input(ctx);const result=await run('split',[ref],ctx,{intent:'extract',ranges:'4,1-2',splitMode:'every',every:1});expect(result.outputs[0]!.name).toBe('extracted.pdf');expect(result.outputs[0]!.type).toBe('application/pdf');expect(await text(await ctx.files.read(result.outputs[0]!))).toEqual(['Fixture page 4','Fixture page 1','Fixture page 2']);
});
it('embeds JPG directly and uses the platform codec for other image formats',async()=>{
  const ctx=context(),jpg=await input(ctx,'pixel.jpg');const first=await run('from-images',[jpg],ctx);expect((await PDFDocument.load(await ctx.files.read(first.outputs[0]!))).getPageCount()).toBe(1);
  const png=await input(ctx,'pixel.png'),decode=vi.fn(async()=>({width:2,height:1,data:new Uint8Array([1,2,3,255,4,5,6,255])}));ctx.image={...ctx.image!,decode};const second=await run('from-images',[{...png,type:'image/webp'}],ctx);expect(decode).toHaveBeenCalledOnce();expect((await PDFDocument.load(await ctx.files.read(second.outputs[0]!))).getPage(0).getWidth()).toBe(2);
});
it.each(['inspect','from-images'])('cancels %s between pages',async op=>{
  const ctx=context(),ref=await input(ctx,op==='from-images'?'pixel.png':'mixed.pdf');ctx.report=progress=>{if(progress.done===1)(ctx.signal as {aborted:boolean}).aborted=true;};await expect(run(op,op==='from-images'?[ref,ref]:[ref],ctx)).rejects.toEqual({code:'cancelled'});
});
it('rejects an excessive rendered page and closes the session without writing a ZIP',async()=>{
  const ctx=context(),ref=await input(ctx),close=vi.fn(async()=>{}),write=vi.spyOn(ctx.files,'write');ctx.pages={async open(){return {async render(){return {width:10000,height:10000,data:new Uint8Array()};},close};}};await expect(run('images',[ref],ctx)).rejects.toEqual({code:'render-too-large'});expect(close).toHaveBeenCalledOnce();expect(write).not.toHaveBeenCalled();
});
