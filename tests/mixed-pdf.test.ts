import {expect,it,vi} from 'vitest';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {engine} from '../packages/tools/pdf-kit/src/engine';
import {manifest} from '../packages/tools/pdf-kit/src/manifest';
import {imageProbes} from '../packages/core/src/platform/browser/image-probes';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import type {EngineContext} from '@repo/core/contract';
const encode=(s:string)=>new TextEncoder().encode(s);
/** Handwritten PDF objects/xref, independent of the library under test. */
function sourcePdf(){const stream='BT /F1 12 Tf 10 30 Td (Original words) Tj ET',objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Rotate 90 /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];let pdf='%PDF-1.4\n',offsets=[0];for(const [i,object] of objects.entries()){offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;}const at=pdf.length;pdf+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`;return encode(pdf);}
function setup(){const ctx:EngineContext={files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};return ctx;}
async function inspect(data:Uint8Array){const task=getDocument({data,verbosity:0,useSystemFonts:false,disableFontFace:true});try{const doc=await task.promise,rows=[];for(let n=1;n<=doc.numPages;n++){const page=await doc.getPage(n),text=(await page.getTextContent()).items.map(item=>'str'in item?item.str:'').join(' ');rows.push({text,box:page.view,rotation:page.rotate});}return rows;}finally{await task.destroy();}}
it.each(['fit','a4','letter'])('merges PNG, PDF, JPG in listed order with %s sizing; keeps PDF geometry, text and raw JPG',async pageSize=>{
 const ctx=setup(),jpeg=new Uint8Array(Buffer.from(imageProbes['image/jpeg']!,'base64'));
 const inputs=await Promise.all([[new Uint8Array(Buffer.from(imageProbes['image/png']!,'base64')),'image/png','first.png'],[sourcePdf(),'application/pdf','middle.pdf'],[jpeg,'image/jpeg','last.jpg']].map(([data,type,name])=>ctx.files.write(data as Uint8Array,{type:type as string,name:name as string})));
 const result=await engine.operations.merge!({inputs,params:{pageSize,margin:10}},ctx),data=await ctx.files.read(result.outputs[0]!),pages=await inspect(data.slice());
 expect(result.summary).toEqual({files:3,pages:3});expect(pages.map(page=>page.text)).toEqual(['','Original words','']);expect(pages[1]).toMatchObject({box:[0,0,300,400],rotation:90});
 expect(pages[0]!.box[2]).toBeCloseTo(pageSize==='a4'?595.28:pageSize==='letter'?612:22);expect(Buffer.from(data).includes(Buffer.from(jpeg))).toBe(true);
 const reversed=await engine.operations.merge!({inputs:[...inputs].reverse(),params:{pageSize,margin:10}},ctx);expect(await inspect(await ctx.files.read(reversed.outputs[0]!))).toEqual([...pages].reverse());
});
it('inspects mixed files regardless of whether a PDF is first',async()=>{
 const ctx=setup(),inputs=await Promise.all([ctx.files.write(new Uint8Array(Buffer.from(imageProbes['image/png']!,'base64')),{name:'a.png',type:'image/png'}),ctx.files.write(sourcePdf(),{name:'b.pdf',type:'application/pdf'})]);
 expect((await engine.operations.inspect!({inputs,params:{}},ctx)).summary).toMatchObject({total:2,documents:[{id:inputs[0]!.id,pages:[{page:1}]},{id:inputs[1]!.id,pages:[{width:300,height:400}]}]});
});
it('rejects empty/malformed and hostile huge images without partial outputs',async()=>{
 const ctx=setup(),pdf=await ctx.files.write(sourcePdf(),{name:'source.pdf',type:'application/pdf'});
 for(const data of [new Uint8Array(),encode('broken')]){const image=await ctx.files.write(data,{name:'bad.png',type:'image/png'}),write=vi.spyOn(ctx.files,'write');await expect(engine.operations.merge!({inputs:[pdf,image],params:{}},ctx)).rejects.toMatchObject({code:'image-invalid'});expect(write).not.toHaveBeenCalled();write.mockRestore();}
 const large={...pdf,id:'huge',type:'image/png',bytes:manifest.accepts.maxBytes+1};await expect(engine.operations.merge!({inputs:[pdf,large],params:{}},ctx)).rejects.toMatchObject({code:'file-too-large'});
 await expect(engine.operations.merge!({inputs:[],params:{}},ctx)).rejects.toMatchObject({code:'too-many-files'});
 await expect(engine.operations.merge!({inputs:Array(51).fill(pdf),params:{}},ctx)).rejects.toMatchObject({code:'too-many-files'});
 const huge=Buffer.from(imageProbes['image/jpeg']!,'base64');for(let at=0;at<huge.length-8;at++)if(huge[at]===255&&[192,193,194].includes(huge[at+1]!)){huge.writeUInt16BE(65535,at+5);huge.writeUInt16BE(65535,at+7);break;}
 const hostile=await ctx.files.write(huge,{name:'huge.jpg',type:'image/jpeg'});await expect(engine.operations.merge!({inputs:[pdf,hostile],params:{}},ctx)).rejects.toMatchObject({code:expect.stringMatching(/^(image-invalid|render-too-large)$/)});
});
it('checks PNG dimensions before allocating its decoded pixels',async()=>{
 const ctx=setup(),pdf=await ctx.files.write(sourcePdf(),{name:'source.pdf',type:'application/pdf'}),png=Buffer.from(imageProbes['image/png']!,'base64');png.writeUInt32BE(100000,16);png.writeUInt32BE(100000,20);
 const ref=await ctx.files.write(png,{name:'bomb.png',type:'image/png'}),write=vi.spyOn(ctx.files,'write');await expect(engine.operations.merge!({inputs:[ref,pdf],params:{}},ctx)).rejects.toMatchObject({code:'render-too-large'});expect(write).not.toHaveBeenCalled();
});
