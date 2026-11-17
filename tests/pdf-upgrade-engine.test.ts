import { readFile } from 'node:fs/promises';
import { describe,expect,it,vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, decodeFromBase64, encodeToBase64, decodePDFRawStream } from '@cantoo/pdf-lib';
import { unzipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { MemoryFileStore, StaticEntitlements } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
import { runEach } from '@repo/core/runtime';
import type { EngineContext,JsonValue,ArtifactRef } from '@repo/core/contract';
import { engine } from '../packages/tools/pdf-kit/src/engine';
import { visiblePage } from '../packages/tools/pdf-kit/src/engine/upgrades';
import { rawPdf,stream,independentPages,nodePages,pdfAssets,fullImageCodec } from './helpers/pdf-independent';
const modes=['protect','unlock','numbers','watermark','sign','clean','compress'];
const signaturePNG=encodeToBase64(new Uint8Array(await readFile('packages/tools/pdf-kit/fixtures/pixel.png')));
const codec=await fullImageCodec();
function context():EngineContext{return {files:new MemoryFileStore(),assets:pdfAssets,image:{...codec},pages:nodePages,entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};}
async function input(ctx:EngineContext,bytes=independentPages(),name='independent.pdf'){return ctx.files.write(bytes,{name,type:'application/pdf'});}
const run=(mode:string,ref:ArtifactRef,ctx:EngineContext,params:Record<string,JsonValue>={})=>engine.operations[mode]!({inputs:[ref],params},ctx);
async function readOutput(ctx:EngineContext,result:Awaited<ReturnType<typeof run>>){return ctx.files.read(result.outputs[0]!);}
async function texts(bytes:Uint8Array,password?:string){const task=getDocument({data:bytes.slice(),verbosity:0,...(password===undefined?{}:{password})});try{const doc=await task.promise,out=[];for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);out.push((await page.getTextContent()).items.filter(v=>'str'in v).map(v=>v.str));page.cleanup();}return out;}finally{await task.destroy();}}
const opts=(mode:string):Record<string,JsonValue>=>mode==='protect'?{password:'test secret'}:mode==='sign'?{signatureData:signaturePNG}:{};
it('protects independently written pages with AES-256 R6; PDF.js requires the password and keeps text and geometry',async()=>{
  const ctx=context(),ref=await input(ctx),before=await texts(await ctx.files.read(ref));
  const bytes=await readOutput(ctx,await run('protect',ref,ctx,{password:'test secret'}));
  const raw=await PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false}),dict=raw.context.lookup(raw.context.trailerInfo.Encrypt) as import('@cantoo/pdf-lib').PDFDict;
  expect(dict.lookup(PDFName.of('R'),PDFNumber).asNumber()).toBe(6);expect(dict.lookup(PDFName.of('Length'),PDFNumber).asNumber()).toBe(256);
  const task=getDocument({data:bytes.slice(),verbosity:0});await expect(task.promise).rejects.toMatchObject({name:'PasswordException'});await task.destroy();
  expect(await texts(bytes,'test secret')).toEqual(before);
  const decoded=await PDFDocument.load(bytes,{password:'test secret',updateMetadata:false});expect(decoded.getPage(1).getRotation().angle).toBe(90);
  for(const password of ['', 'é'.repeat(64)])await expect(run('protect',ref,ctx,{password})).rejects.toEqual({code:'password-required'});
});
it('unlocks the pre-existing independently encrypted fixture, rejects a wrong password, and leaves ordinary PDFs usable',async()=>{
  const ctx=context(),ref=await input(ctx,new Uint8Array(await readFile('packages/tools/pdf-kit/fixtures/locked.pdf')));
  await expect(run('unlock',ref,ctx,{password:'wrong'})).rejects.toEqual({code:'wrong-password'});
  const bytes=await readOutput(ctx,await run('unlock',ref,ctx,{password:'fixture'}));expect(await texts(bytes)).toHaveLength(1);expect((await PDFDocument.load(bytes)).isEncrypted).toBe(false);
  const plain=await input(ctx);expect(await texts(await readOutput(ctx,await run('unlock',plain,ctx,{password:''})))).toEqual(await texts(await ctx.files.read(plain)));
});
it('removes owner restrictions with an explicit empty password and preserves AES text through protect then unlock',async()=>{
  const ctx=context(),source=await PDFDocument.load(independentPages(),{updateMetadata:false});source.encrypt({userPassword:'',ownerPassword:'owner',algorithm:'AES-256',permissions:{copying:false}});
  const restricted=await input(ctx,await source.save()),clear=await readOutput(ctx,await run('unlock',restricted,ctx,{password:''}));expect((await PDFDocument.load(clear)).isEncrypted).toBe(false);expect(await texts(clear)).toEqual(await texts(independentPages()));
  const ref=await input(ctx),protectedRef=(await run('protect',ref,ctx,{password:'secret'})).outputs[0]!,roundtrip=await readOutput(ctx,await run('unlock',protectedRef,ctx,{password:'secret'}));expect(await texts(roundtrip)).toEqual(await texts(independentPages()));
});
it.each(['top-left','top-centre','top-right','bottom-left','bottom-centre','bottom-right'])('adds page numbers at %s on every rotation, preserving crops and original text',async position=>{
  const ctx=context(),ref=await input(ctx),result=await run('numbers',ref,ctx,{position,startNumber:5,firstPage:2,numberFormat:'fraction',fontSize:12}),bytes=await readOutput(ctx,result);
  const extracted=await texts(bytes);expect(extracted[0]).toEqual(['Independent page 1']);expect(extracted.slice(1).map(t=>t.at(-1))).toEqual(['5 / 7','6 / 7','7 / 7']);
  const task=getDocument({data:bytes.slice(),verbosity:0});try{const doc=await task.promise;
    for(let i=2;i<=4;i++){const page=await doc.getPage(i),viewport=page.getViewport({scale:1}),items=(await page.getTextContent()).items.filter(v=>'str'in v),last=items.at(-1)!;
      const [a,b,c,d,e,f]=viewport.transform,t=last.transform,x=a!*t[4]!+c!*t[5]!+e!,y=b!*t[4]!+d!*t[5]!+f!;
      expect(x).toBeGreaterThanOrEqual(0);expect(x).toBeLessThan(viewport.width);expect(position.startsWith('top')?y:viewport.height-y).toBeLessThan(50);
    }
  }finally{await task.destroy();}
  const doc=await PDFDocument.load(bytes);expect(doc.getPages().map(p=>p.getRotation().angle)).toEqual([0,90,180,270]);expect(doc.getPage(1).getCropBox()).toMatchObject({x:10,y:20});
});
it('uses running and Page formats, validates first page, and normalises visible geometry',async()=>{
  const ctx=context(),ref=await input(ctx);expect((await texts(await readOutput(ctx,await run('numbers',ref,ctx,{numberFormat:'page-label',startNumber:0})))).map(t=>t.at(-1))).toEqual(['Page 0','Page 1','Page 2','Page 3']);
  await expect(run('numbers',ref,ctx,{firstPage:5})).rejects.toEqual({code:'invalid-options'});
  const page=(await PDFDocument.load(independentPages())).getPage(1),visible=visiblePage(page);expect(visible).toMatchObject({width:370,height:300,matrix:[0,1,-1,0,310,20]});
});
it.each(['diagonal','centred'])('writes real vector watermark text in chosen ranges with %s placement',async watermarkStyle=>{
  const ctx=context(),ref=await input(ctx),before=await texts(await ctx.files.read(ref)),bytes=await readOutput(ctx,await run('watermark',ref,ctx,{ranges:'2,4',watermarkText:'PRIVATE',watermarkStyle,opacity:0.3,watermarkSize:24})),after=await texts(bytes);
  expect(after[0]).toEqual(before[0]);expect(after[2]).toEqual(before[2]);expect(after[1]).toContain('PRIVATE');expect(after[3]).toContain('PRIVATE');
  const doc=await PDFDocument.load(bytes);expect(doc.context.enumerateIndirectObjects().some(([,o])=>o instanceof PDFRawStream&&o.dict.lookup(PDFName.of('Subtype'))===PDFName.of('Image'))).toBe(false);
  await expect(run('watermark',ref,ctx,{watermarkText:'坏'})).rejects.toEqual({code:'unsupported-text'});
  await expect(run('watermark',ref,ctx,{ranges:'4,4'})).rejects.toEqual({code:'invalid-ranges'});
});
it('builds cropped transparent PNG signatures for drawing, typing and JPEG/PNG pictures; PDF.js decodes every output',async()=>{
  const ctx=context();
  const rgb=await ctx.image!.encode({width:20,height:10,data:Uint8Array.from({length:20*10*4},(_,i)=>i%4===3?255:(Math.floor(i/4)%20<10?0:255))},{type:'image/jpeg',quality:0.9});
  for(const params of [{signatureKind:'draw',signatureStrokes:JSON.stringify([[{x:10,y:30},{x:100,y:60},{x:180,y:20}]])},{signatureKind:'type',signatureText:'Ada Lovelace'},{signatureKind:'upload',signatureUpload:encodeToBase64(rgb)},{signatureKind:'upload',signatureUpload:signaturePNG}]){
    const built=await engine.operations.signature!({inputs:[],params},ctx),summary=built.summary as {png:string;width:number;height:number};
    expect(built.outputs).toEqual([]);const pixels=await ctx.image!.decode(decodeFromBase64(summary.png),'image/png');expect(pixels.width).toBe(summary.width);expect(pixels.data.some((n,i)=>i%4===3&&n>0)).toBe(true);
    if(params.signatureKind==='draw'||params.signatureKind==='type')expect(pixels.data.some((n,i)=>i%4===3&&n===0)).toBe(true);
    const ref=await input(ctx),bytes=await readOutput(ctx,await run('sign',ref,ctx,{signatureData:summary.png,ranges:'2,4',signatureX:0.2,signatureY:0.3,signatureWidth:0.4}));expect(await texts(bytes)).toEqual(await texts(independentPages()));
    const session=await nodePages.open(bytes,ctx.signal);try{const image=await session.render(2,0.5);expect(image.data.length).toBe(image.width*image.height*4);}finally{await session.close();}
    const doc=await PDFDocument.load(bytes),images=doc.context.enumerateIndirectObjects().filter(([,o])=>o instanceof PDFRawStream&&o.dict.lookup(PDFName.of('Subtype'))===PDFName.of('Image'));expect(images.length).toBeGreaterThan(0);
  }
},10000);
it('rejects empty, malformed, oversized and hostile signature sources before writing anything',async()=>{
  const ctx=context(),write=vi.spyOn(ctx.files,'write');
  for(const params of [{signatureKind:'draw',signatureStrokes:'[]'},{signatureKind:'draw',signatureStrokes:'broken'},{signatureKind:'draw',signatureStrokes:'[[{"x":1e99,"y":0}]]'},{signatureKind:'type',signatureText:''},{signatureKind:'upload',signatureUpload:'a'.repeat(14000001)}])await expect(engine.operations.signature!({inputs:[],params},ctx)).rejects.toBeDefined();
  expect(write).not.toHaveBeenCalled();
});
function privatePdf(){return rawPdf([
  '<< /Type /Catalog /Pages 2 0 R /Metadata 6 0 R /Names << /JavaScript << /Names [(script) 7 0 R] >> /EmbeddedFiles << /Names [(hidden) 8 0 R] >> >> /OpenAction 7 0 R /AF [8 0 R] >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F 5 0 R >> >> /Contents 4 0 R /Thumb 10 0 R /Annots [11 0 R 12 0 R] >>',
  stream('BT /F 12 Tf 30 50 Td (Visible stays) Tj ET'),'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',stream('PRIVATE_XMP_SENTINEL','/Type /Metadata /Subtype /XML'),
  '<< /S /JavaScript /JS (PRIVATE_SCRIPT_SENTINEL) >>','<< /Type /Filespec /F (hidden.txt) /EF << /F 9 0 R >> >>',stream('PRIVATE_ATTACHMENT_SENTINEL','/Type /EmbeddedFile'),stream('THUMBNAIL_SENTINEL','/Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8'),
  '<< /Type /Annot /Subtype /Text /Rect [0 0 1 1] /Contents (COMMENT_SENTINEL) >>','<< /Type /Annot /Subtype /FileAttachment /Rect [0 0 1 1] /FS 8 0 R >>',
  '<< /Title (PRIVATE_TITLE_SENTINEL) /Author (Author) /Subject (Subject) /Keywords (Words) /Creator (Creator) /Producer (Producer) /CreationDate (D:20200101) /ModDate (D:20200101) >>',
],'/Info 13 0 R');}
it.each([false,true])('removes Info, XMP, JS, attachments and thumbnails physically, with comments=%s',async removeComments=>{
  const ctx=context(),ref=await input(ctx,privatePdf()),result=await run('clean',ref,ctx,{removeComments}),bytes=await readOutput(ctx,result),raw=new TextDecoder().decode(bytes);
  expect(result.summary).toMatchObject({removed:{infoFields:['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate'],xmp:1,javascript:1,attachments:1,thumbnails:1,comments:removeComments?2:0}});
  expect(raw).not.toMatch(/PRIVATE_|THUMBNAIL_SENTINEL/);expect(await texts(bytes)).toEqual([['Visible stays']]);
  const task=getDocument({data:bytes.slice(),verbosity:0});try{const doc=await task.promise,metadata=await doc.getMetadata();expect((metadata.info as {Title?:string}).Title).toBeUndefined();expect(metadata.metadata).toBeNull();expect(await doc.getAttachments()).toBeNull();expect(await doc.getJSActions()).toBeNull();expect(await (await doc.getPage(1)).getAnnotations()).toHaveLength(removeComments?0:1);}finally{await task.destroy();}
  const second=await run('clean',result.outputs[0]!,ctx,{removeComments});expect(second.summary).toMatchObject({removed:{infoFields:[],xmp:0,javascript:0,attachments:0,thumbnails:0,comments:0}});
});
async function jpegPdf(ctx:EngineContext,options:{color?:string;extra?:string;width?:number;height?:number;draw?:number;gray?:boolean;repeat?:number}={}){
  const w=options.width??800,h=options.height??800,draw=options.draw??72;
  const pixels={width:800,height:800,data:Uint8Array.from({length:800*800*4},(_,i)=>i%4===3?255:((i*17+Math.floor(i/3200)*13)%256))};
  const jpg=await ctx.image!.encode(pixels,{type:'image/jpeg',quality:1});
  return rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /XObject << /Photo 5 0 R >> /Font << /F 6 0 R >> >> /Contents 4 0 R >>`,stream(`q ${draw} 0 0 ${draw} 0 0 cm /Photo Do Q\n${options.repeat?'q 400 0 0 400 0 0 cm /Photo Do Q\n':''}BT /F 12 Tf 10 350 Td (Sharp text stays) Tj ET 0 0 m 200 200 l S`),stream(jpg,`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace ${options.color??'/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode ${options.extra??''}`),'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']);
}
it.each(['light','balanced','strong'])('compresses eligible JPEG streams at %s, checks real sizes, retains page stream bytes and independently decodes',async compression=>{
  const ctx=context(),ref=await input(ctx,await jpegPdf(ctx)),original=await PDFDocument.load(await ctx.files.read(ref)),content=original.context.lookup(original.getPage(0).node.Contents()) as PDFRawStream;
  const result=await run('compress',ref,ctx,{compression}),bytes=await readOutput(ctx,result);expect(result.summary).toMatchObject({before:ref.bytes,after:bytes.length,smaller:true,imagesChanged:1});expect(bytes.length).toBeLessThan(ref.bytes);
  const doc=await PDFDocument.load(bytes),out=doc.context.lookup(doc.getPage(0).node.Contents()) as PDFRawStream;expect(out.contents).toEqual(content.contents);expect(await texts(bytes)).toEqual([['Sharp text stays']]);
  const image=doc.context.enumerateIndirectObjects().map(([,o])=>o).find(o=>o instanceof PDFRawStream&&o.dict.lookup(PDFName.of('Subtype'))===PDFName.of('Image')) as PDFRawStream;
  const decoded=await ctx.image!.decode(image.contents,'image/jpeg');expect(decoded.width).toBe({light:200,balanced:144,strong:96}[compression]);
  const session=await nodePages.open(bytes,ctx.signal);try{expect((await session.render(1,0.5)).width).toBe(200);}finally{await session.close();}
});
it.each([{color:'/DeviceCMYK'},{color:'[/Indexed /DeviceRGB 1 <000000ffffff>]'},{extra:'/SMask 7 0 R'},{extra:'/Mask [0 0 0 0 0 0]'},{extra:'/Decode [1 0 1 0 1 0]'},{width:100000,height:100000}])('skips unsafe JPEGs: %j',async options=>{
  const ctx=context(),ref=await input(ctx,await jpegPdf(ctx,options)),decode=vi.spyOn(ctx.image!,'decode'),result=await run('compress',ref,ctx);expect(result.summary).toMatchObject({imagesChanged:0});expect(decode).not.toHaveBeenCalled();
});
it.each([{draw:800},{repeat:1}])('re-encodes low density JPEGs without changing their pixel size: %j',async options=>{
  const ctx=context(),source=await jpegPdf(ctx,options),ref=await input(ctx,source),resize=vi.spyOn(ctx.image!,'resize'),result=await run('compress',ref,ctx);
  expect(resize).not.toHaveBeenCalled();const summary=result.summary as {imagesChanged:number;imagesSkipped:number;before:number;after:number};
  expect(summary.imagesChanged+summary.imagesSkipped).toBeGreaterThan(0);if(summary.imagesChanged)expect(summary.after).toBeLessThan(summary.before);
  const sizes=async(bytes:Uint8Array)=>(await PDFDocument.load(bytes)).context.enumerateIndirectObjects().map(([,o])=>o).filter((o):o is PDFRawStream=>o instanceof PDFRawStream&&o.dict.get(PDFName.of('Subtype'))===PDFName.of('Image')).map(o=>[o.dict.get(PDFName.of('Width'))!.toString(),o.dict.get(PDFName.of('Height'))!.toString()]);
  expect(await sizes(await readOutput(ctx,result))).toEqual(await sizes(source));
});
it('offers byte-identical originals when neither image replacement nor structural save is smaller',async()=>{
  const ctx=context(),doc=await PDFDocument.create({updateMetadata:false});doc.addPage([100,100]);const ref=await input(ctx,await doc.save({useObjectStreams:true})),original=await ctx.files.read(ref),result=await run('compress',ref,ctx),bytes=await readOutput(ctx,result);
  expect(result.summary).toMatchObject({smaller:false,before:original.length,after:original.length});expect(bytes).toEqual(original);expect(result.outputs[0]!.name).toBe('original.pdf');
});
it.each(modes)('isolates batch failures for %s, validates PDFs with PDF.js and ZIPs with fflate',async mode=>{
  const ctx=context(),a=await input(ctx),bad=await input(ctx,new Uint8Array(),'empty.pdf'),b=await input(ctx,independentPages([0]),'other.pdf');
  const result=await runEach(engine,{inputs:[a,bad,b],params:{operation:mode,options:opts(mode)}},ctx);expect(result.summary).toMatchObject({completed:2,failed:1});
  const zip=unzipSync(await ctx.files.read(result.outputs.at(-1)!));expect(Object.keys(zip)).toHaveLength(2);for(const bytes of Object.values(zip))expect(await texts(bytes,mode==='protect'?'test secret':undefined)).toBeTruthy();
},10000);
it.each(modes)('rejects malformed, empty, oversized, excessive page and cancelled inputs for %s',async mode=>{
  const ctx=context();
  for(const bytes of [new Uint8Array(),new TextEncoder().encode('%PDF-1.7\nbroken')]){const ref=await input(ctx,bytes);await expect(run(mode,ref,ctx,opts(mode))).rejects.toEqual({code:'invalid-pdf'});}
  const ref=await input(ctx);await expect(run(mode,{...ref,bytes:200000001},ctx,opts(mode))).rejects.toEqual({code:'file-too-large'});
  const tooMany=await input(ctx,independentPages(Array(2001).fill(0),40));await expect(run(mode,tooMany,ctx,opts(mode))).rejects.toEqual({code:'page-limit'});
  (ctx.signal as {aborted:boolean}).aborted=true;await expect(run(mode,ref,ctx,opts(mode))).rejects.toEqual({code:'cancelled'});
},15000);
it.each(['numbers','watermark','sign'])('renders %s live previews through the page machinery and returns the first affected page',async mode=>{
  const ctx=context(),ref=await input(ctx),result=await run('preview',ref,ctx,{mode,firstPage:2,ranges:'3-4',...(mode==='sign'?{signatureData:signaturePNG}:{})}),decoded=await ctx.image!.decode(await readOutput(ctx,result),'image/png');expect(decoded.width).toBeGreaterThan(1);expect(result.summary).toMatchObject({page:mode==='numbers'?2:3});
});
it.each(modes)('rejects a cyclic page tree for %s without recursive traversal',async mode=>{
  const ctx=context(),ref=await input(ctx,rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [2 0 R] >>']));
  await expect(run(mode,ref,ctx,opts(mode))).rejects.toEqual({code:'invalid-pdf'});
});
it.each(modes)('cancels %s between chunks and leaves no partial artifacts',async mode=>{
  const ctx=context(),ref=await input(ctx),write=vi.spyOn(ctx.files,'write');ctx.report=progress=>{if(progress.done===1||mode==='protect'||mode==='unlock')(ctx.signal as {aborted:boolean}).aborted=true;};
  await expect(run(mode,ref,ctx,opts(mode))).rejects.toEqual({code:'cancelled'});expect(write).not.toHaveBeenCalled();
});
it('rejects hostile PNG and JPEG signature dimensions before invoking the platform codec',async()=>{
  const ctx=context(),decode=vi.spyOn(ctx.image!,'decode');
  const png=decodeFromBase64(signaturePNG),header=new DataView(png.buffer,png.byteOffset,png.length);header.setUint32(16,100000);header.setUint32(20,100000);
  await expect(engine.operations.signature!({inputs:[],params:{signatureKind:'upload',signatureUpload:encodeToBase64(png)}},ctx)).rejects.toEqual({code:'render-too-large'});
  const jpeg=new Uint8Array([255,216,255,192,0,11,8,255,255,255,255,1,1,17,0,255,217]);
  await expect(engine.operations.signature!({inputs:[],params:{signatureKind:'upload',signatureUpload:encodeToBase64(jpeg)}},ctx)).rejects.toEqual({code:'render-too-large'});expect(decode).not.toHaveBeenCalled();
});
it('watermarking disjoint page sets commutes and compression is stable after its target density is reached',async()=>{
  const ctx=context(),ref=await input(ctx),first=(await run('watermark',ref,ctx,{ranges:'1',watermarkText:'COPY'})).outputs[0]!,both=await readOutput(ctx,await run('watermark',first,ctx,{ranges:'2',watermarkText:'COPY'}));
  const together=await readOutput(ctx,await run('watermark',ref,ctx,{ranges:'1-2',watermarkText:'COPY'}));expect(await texts(both)).toEqual(await texts(together));
  const image=await input(ctx,await jpegPdf(ctx)),compressed=(await run('compress',image,ctx,{compression:'strong'})).outputs[0]!,again=await run('compress',compressed,ctx,{compression:'strong'});expect(again.summary).toMatchObject({imagesChanged:0});expect(await readOutput(ctx,again)).toEqual(await ctx.files.read(compressed));
});
it('preserves ordinary XMP when protecting a PDF',async()=>{
  const ctx=context(),ref=await input(ctx,privatePdf()),bytes=await readOutput(ctx,await run('protect',ref,ctx,{password:'secret'})),task=getDocument({data:bytes.slice(),password:'secret',verbosity:0});
  try{const doc=await task.promise,metadata=await doc.getMetadata();expect((metadata.info as {Title?:string}).Title).toBe('PRIVATE_TITLE_SENTINEL');}finally{await task.destroy();}
  const decrypted=await PDFDocument.load(bytes,{password:'secret',updateMetadata:false});expect(decrypted.catalog.has(PDFName.of('Metadata'))).toBe(true);
});
it('compresses grayscale JPEGs and single-element filter arrays, accounts for form transforms and UserUnit',async()=>{
 const ctx=context(),{default:sharp}=await import('sharp'),jpeg=new Uint8Array(await sharp(Uint8Array.from({length:800*800},(_,i)=>(i*17+Math.floor(i/800)*13)%256),{raw:{width:800,height:800,channels:1}}).greyscale().jpeg({quality:100}).toBuffer());
 const bytes=rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /UserUnit 2 /Resources << /XObject << /Nested 6 0 R >> >> /Contents 4 0 R >>',stream('q 36 0 0 72 0 0 cm /Nested Do Q'),stream(jpeg,'/Type /XObject /Subtype /Image /Width 800 /Height 800 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/DCTDecode]'),stream('q 2 0 0 1 0 0 cm /Photo Do Q','/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Matrix [0 1 -1 0 10 20] /Resources << /XObject << /Photo 5 0 R >> >>')]);
 const result=await run('compress',await input(ctx,bytes),ctx,{compression:'balanced'});expect(result.summary).toMatchObject({imagesChanged:1});
 const doc=await PDFDocument.load(await readOutput(ctx,result)),image=doc.context.enumerateIndirectObjects().map(([,o])=>o).find(o=>o instanceof PDFRawStream&&o.dict.lookup(PDFName.of('Subtype'))===PDFName.of('Image')) as PDFRawStream;
 expect((await ctx.image!.decode(image.contents,'image/jpeg')).width).toBe(576);
});
it('keeps inline-image pages and unsupported image filters untouched without invoking a decoder',async()=>{
 for(const filter of ['/JPXDecode','/JBIG2Decode','/CCITTFaxDecode','/DCTDecode']){
  const ctx=context(),decode=vi.spyOn(ctx.image!,'decode'),jpeg=new Uint8Array(await readFile('packages/tools/pdf-kit/fixtures/pixel.jpg'));
  const bytes=rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /XObject << /Photo 5 0 R >> >> /Contents 4 0 R >>',stream(`${filter==='/DCTDecode'?'BI /W 1 /H 1 /BPC 8 /CS /RGB ID abc EI\n':''}q 1 0 0 1 0 0 cm /Photo Do Q`),stream(jpeg,`/Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${filter}`)]);
  const result=await run('compress',await input(ctx,bytes),ctx);expect(result.summary).toMatchObject({imagesChanged:0,...(filter==='/DCTDecode'?{inlinePages:1}:{})});expect(decode).not.toHaveBeenCalled();
 }
});
it('rejects malformed content and cyclic forms promptly during compression',async()=>{
 const ctx=context();
 for(const body of [')',']','[ '.repeat(100)+' ]'.repeat(100)]){
  const bytes=rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>',stream(body)]);
  await expect(run('compress',await input(ctx,bytes),ctx)).rejects.toBeDefined();
 }
 const cyclic=rawPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /XObject << /Loop 5 0 R >> >> /Contents 4 0 R >>',stream('/Loop Do'),stream('/Loop Do','/Type /XObject /Subtype /Form /BBox [0 0 10 10] /Resources << /XObject << /Loop 5 0 R >> >>')]);
 await expect(run('compress',await input(ctx,cyclic),ctx)).rejects.toEqual({code:'invalid-pdf'});
});

it('drops the PDF/A XMP claim before encryption and keeps the pages readable',async()=>{
 const ctx=context(),source=rawPdf(['<< /Type /Catalog /Pages 2 0 R /Metadata 5 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R >>',stream('0 0 m 100 100 l S'),stream('<x:xmpmeta xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part></x:xmpmeta>','/Type /Metadata /Subtype /XML')]);
 const bytes=await readOutput(ctx,await run('protect',await input(ctx,source),ctx,{password:'secret'}));
 const doc=await PDFDocument.load(bytes,{password:'secret',updateMetadata:false});expect(doc.catalog.has(PDFName.of('Metadata'))).toBe(false);expect(await texts(bytes,'secret')).toHaveLength(1);
});
