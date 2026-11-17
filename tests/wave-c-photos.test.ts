import {expect,it,vi} from 'vitest';
import sharp from 'sharp';
import {zlibSync,unzipSync} from 'fflate';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import type {EngineContext} from '@repo/core/contract';
import {engine} from '../packages/tools/image-convert/src/engine';
import {photoPlan} from '../packages/tools/image-convert/src/engine/details';
const text=(s:string)=>new TextEncoder().encode(s),join=(...parts:Uint8Array[])=>new Uint8Array(Buffer.concat(parts));
function ctx():EngineContext{return {files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};}
function tiff(orientation=6){
 const data=new Uint8Array(300),v=new DataView(data.buffer);data.set(text('II'));v.setUint16(2,42,true);v.setUint32(4,8,true);v.setUint16(8,7,true);let payload=100;
 const entry=(i:number,tag:number,type:number,value:string|number)=>{const at=10+i*12;v.setUint16(at,tag,true);v.setUint16(at+2,type,true);if(typeof value==='string'){v.setUint32(at+4,value.length+1,true);v.setUint32(at+8,payload,true);data.set(text(value),payload);payload+=value.length+1;}else{v.setUint32(at+4,1,true);if(type===3)v.setUint16(at+8,value,true);else v.setUint32(at+8,value,true);}};
 entry(0,0x112,3,orientation);entry(1,0x10f,2,'Camera Maker');entry(2,0x110,2,'Model One');entry(3,0x9003,2,'2024:03:04 12:30:00');entry(4,0x131,2,'Editor One');entry(5,0x8825,4,230);entry(6,0x927c,7,240);data.set(text('private thumbnail MakerNote'),230);return data;
}
function segment(marker:number,payload:Uint8Array){return join(new Uint8Array([255,marker,(payload.length+2)>>8,(payload.length+2)&255]),payload);}
function pngChunk(type:string,payload:Uint8Array){const result=new Uint8Array(payload.length+12),v=new DataView(result.buffer);v.setUint32(0,payload.length);result.set(text(type),4);result.set(payload,8);let crc=-1;for(const byte of result.subarray(4,-4)){crc^=byte;for(let i=0;i<8;i++)crc=crc&1?crc>>>1^0xedb88320:crc>>>1;}v.setUint32(result.length-4,(crc^-1)>>>0);return result;}
function webpChunk(type:string,payload:Uint8Array){const out=new Uint8Array(8+payload.length+payload.length%2);out.set(text(type));new DataView(out.buffer).setUint32(4,payload.length,true);out.set(payload,8);return out;}
async function strip(c:EngineContext,data:Uint8Array,type:string){const ref=await c.files.write(data,{name:'photo.'+type.split('/')[1],type});const result=await engine.operations['remove-details']!({inputs:[ref],params:{}},c);return {ref,output:result.outputs[0]!,data:await c.files.read(result.outputs[0]!)};}
function jpegScan(data:Uint8Array){const at=Buffer.from(data).indexOf(Buffer.from([255,218]));const size=data[at+2]!*256+data[at+3]!;return data.slice(at+2+size,-2);}
const pixels=Buffer.from([255,0,0,255,0,255,0,255,0,0,255,128,80,90,100,255]);
it('rewrites JPEG without changing pixels or entropy bytes, retaining orientation and rendering APP markers',async()=>{
 const base=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).flatten().jpeg().toBuffer());
 const metadata=[segment(225,join(text('Exif\0\0'),tiff())),segment(225,text('http://ns.adobe.com/xap/1.0/\0<tiff:Software>Private</tiff:Software>')),segment(225,text('http://ns.adobe.com/xmp/extension/\0private')),segment(236,text('private APP12')),segment(237,text('Photoshop 3.0\0private')),segment(254,text('Private comment'))];
 const keep=[segment(224,text('JFIF\0render')),segment(226,text('ICC_PROFILE\0render')),segment(238,join(text('Adobe'),new Uint8Array([0,100,0,0,0,0,1])))];
 const source=join(base.slice(0,2),...metadata,...keep,base.slice(2)),c=ctx();
 const ref=await c.files.write(source,{name:'portrait.jpg',type:'image/jpeg'}),inspection=await engine.operations['photo-details']!({inputs:[ref],params:{}},c);
 expect(inspection.summary).toMatchObject({photos:[{camera:'Camera Maker Model One',date:'2024:03:04 12:30:00',location:true,software:'Editor One',comment:'Private comment',orientation:6}]});
 const result=await strip(c,source,'image/jpeg');expect(jpegScan(result.data)).toEqual(jpegScan(source));
 expect(await sharp(result.data).raw().toBuffer()).toEqual(await sharp(source).raw().toBuffer());expect(await sharp(result.data).autoOrient().raw().toBuffer()).toEqual(await sharp(source).autoOrient().raw().toBuffer());
 expect((await sharp(result.data).metadata()).orientation).toBe(6);for(const part of keep)expect(Buffer.from(result.data).includes(Buffer.from(part))).toBe(true);
 expect(Buffer.from(result.data).includes(Buffer.from(text('private')))).toBe(false);expect((await photoPlan(c,result.output)).details).toMatchObject({orientation:6,camera:'',location:false});
 const twice=await strip(c,result.data,'image/jpeg');expect(twice.data).toEqual(result.data);
});
it('removes PNG text, compressed text, Exif and modification date while keeping colour, alpha and pixels',async()=>{
 const base=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).png().toBuffer()),at=33;
 const pHYs=new Uint8Array(9);new DataView(pHYs.buffer).setUint32(0,3000);new DataView(pHYs.buffer).setUint32(4,3000);
 const source=join(base.slice(0,at),pngChunk('sRGB',new Uint8Array([0])),pngChunk('pHYs',pHYs),pngChunk('tEXt',text('Software\0PNG Editor')),pngChunk('zTXt',join(text('Comment\0'),new Uint8Array([0]),zlibSync(text('A compressed comment')))),pngChunk('iTXt',join(text('XML:com.adobe.xmp\0'),new Uint8Array([0,0,0,0]),text('<exif:GPSLatitude>1</exif:GPSLatitude>'))),pngChunk('eXIf',tiff(1)),pngChunk('tIME',new Uint8Array([7,232,1,1,0,0,0])),base.slice(at));
 const c=ctx(),result=await strip(c,source,'image/png');expect(await sharp(result.data).raw().toBuffer()).toEqual(pixels);expect(Buffer.from(result.data).toString('latin1')).not.toMatch(/tEXt|zTXt|iTXt|eXIf|tIME/);expect(Buffer.from(result.data).toString('latin1')).toContain('pHYs');expect(Buffer.from(result.data).toString('latin1')).toContain('sRGB');
 const info=(await photoPlan(c,result.ref)).details;expect(info).toMatchObject({camera:'Camera Maker Model One',comment:'A compressed comment',location:true});
});
it('copies APNG frame control and compressed image chunks unchanged',async()=>{
 const h=new Uint8Array(13);new DataView(h.buffer).setUint32(0,1);new DataView(h.buffer).setUint32(4,1);h[8]=8;h[9]=6;
 const act=new Uint8Array(8);new DataView(act.buffer).setUint32(0,2);const fc=(seq:number)=>{const b=new Uint8Array(26),v=new DataView(b.buffer);v.setUint32(0,seq);v.setUint32(4,1);v.setUint32(8,1);v.setUint16(20,1);v.setUint16(22,10);return b;};
 const fd=new Uint8Array(4);new DataView(fd.buffer).setUint32(0,2);const chunks=[pngChunk('acTL',act),pngChunk('fcTL',fc(0)),pngChunk('IDAT',zlibSync(new Uint8Array([0,255,0,0,255]))),pngChunk('fcTL',fc(1)),pngChunk('fdAT',join(fd,zlibSync(new Uint8Array([0,0,255,0,255]))))];
 const source=join(new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk('IHDR',h),pngChunk('tEXt',text('Comment\0private')),...chunks,pngChunk('IEND',new Uint8Array())),c=ctx(),result=await strip(c,source,'image/png');for(const part of chunks)expect(Buffer.from(result.data).includes(Buffer.from(part))).toBe(true);expect(await sharp(result.data).raw().toBuffer()).toEqual(Buffer.from([255,0,0,255]));
});
it('clears WebP metadata flags and copies alpha, colour and compressed payload unchanged',async()=>{
 const base=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).webp({lossless:true}).toBuffer()),vp8x=new Uint8Array(10);vp8x[0]=0x1c;vp8x[4]=1;vp8x[7]=1;
 const parts=[webpChunk('VP8X',vp8x),webpChunk('EXIF',tiff(1)),webpChunk('XMP ',text('<exif:GPSLatitude>1</exif:GPSLatitude>')),...[base.slice(12)]];
 const head=join(text('RIFF'),new Uint8Array(4),text('WEBP')),source=join(head,...parts);new DataView(source.buffer).setUint32(4,source.length-8,true);
 const c=ctx(),result=await strip(c,source,'image/webp');expect(result.data[20]!&0x0c).toBe(0);expect(result.data[20]!&0x10).toBe(0x10);expect(new DataView(result.data.buffer).getUint32(4,true)).toBe(result.data.length-8);expect(Buffer.from(result.data).includes(Buffer.from(base.slice(12)))).toBe(true);expect(await sharp(result.data).raw().toBuffer()).toEqual(await sharp(source).raw().toBuffer());
});
it('fails safely for empty, truncated, hostile-length, invalid TIFF and corrupt CRC containers; cleans partial batch outputs',async()=>{
 const c=ctx(),good=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).png().toBuffer()),bad=good.slice();bad[40]=bad[40]!^255;
 for(const [data,type] of [[new Uint8Array(),'image/jpeg'],[new Uint8Array([255,216,255,225,255,255]),'image/jpeg'],[join(good.slice(0,33),pngChunk('eXIf',new Uint8Array([1,2,3])),good.slice(33)),'image/png'],[bad,'image/png'],[good.slice(0,-1),'image/png'],[text('RIFF\xff\xff\xff\xffWEBP'),'image/webp']] as const)await expect(strip(c,data,type)).rejects.toMatchObject({code:'photo-invalid'});
 const a=await c.files.write(good,{name:'a.png',type:'image/png'}),b=await c.files.write(bad,{name:'b.png',type:'image/png'}),remove=vi.spyOn(c.files,'remove');await expect(engine.operations['remove-details']!({inputs:[a,b],params:{}},c)).rejects.toMatchObject({code:'photo-invalid'});expect(remove).toHaveBeenCalled();expect(await c.files.read(a)).toEqual(good);
});
it('bundles many photos and preserves independently decoded pixels in each ZIP entry',async()=>{
 const c=ctx(),data=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).png().toBuffer()),inputs=await Promise.all([0,1,2].map(()=>c.files.write(data,{name:'../same.png',type:'image/png'})));
 const result=await engine.operations['remove-details']!({inputs,params:{}},c),entries=unzipSync(await c.files.read(result.outputs[0]!));expect(Object.keys(entries)).toHaveLength(3);for(const [name,value] of Object.entries(entries)){expect(name).not.toMatch(/\.\.|\//);expect(await sharp(value).raw().toBuffer()).toEqual(pixels);}
});

it('copies a large PNG through bounded range reads and streamed writes without whole-file reads',async()=>{
 const {mkdir,mkdtemp,rm}=await import('node:fs/promises'),{DiskFiles}=await import('./helpers/sheet-disk');await mkdir('.wave-c-tmp',{recursive:true});const directory=await mkdtemp('.wave-c-tmp/photo-');
 try{const raw=Buffer.alloc(1600*1600*4);let seed=17;for(let i=0;i<raw.length;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;raw[i]=seed>>>24;}const source=new Uint8Array(await sharp(raw,{raw:{width:1600,height:1600,channels:4}}).png({compressionLevel:0}).toBuffer()),c=ctx(),disk=new DiskFiles(directory);c.files=disk;
 const ref=await disk.write(source,{name:'large.png',type:'image/png'}),result=await engine.operations['remove-details']!({inputs:[ref],params:{}},c);expect(disk.wholeReads).toBe(0);expect(disk.maxRead).toBeLessThanOrEqual(65536);expect(disk.maxWrite).toBeLessThanOrEqual(65536);expect(await sharp(await disk.read(result.outputs[0]!)).raw().toBuffer()).toEqual(raw);
 }finally{await rm(directory,{recursive:true,force:true});}
},15000);
it('retains WebP animation, alpha and ICC chunks exactly while removing metadata',async()=>{
 // Independent two-frame RIFF with lossless frame bitstreams generated by libwebp.
 const red=await sharp(Buffer.from([255,0,0,255]),{raw:{width:1,height:1,channels:4}}).webp({lossless:true}).toBuffer(),green=await sharp(Buffer.from([0,255,0,128]),{raw:{width:1,height:1,channels:4}}).webp({lossless:true}).toBuffer();
 const flags=new Uint8Array(10);flags[0]=0x3e;const anim=webpChunk('ANIM',new Uint8Array(6));
 const frame=(bytes:Uint8Array)=>{const control=new Uint8Array(16);control[12]=100;return webpChunk('ANMF',join(control,bytes.slice(12)));};
 const frames=[frame(red),frame(green)],icc=webpChunk('ICCP',new Uint8Array([1,2,3,4])),source=join(text('RIFF'),new Uint8Array(4),text('WEBP'),webpChunk('VP8X',flags),icc,anim,...frames,webpChunk('XMP ',text('<exif:GPSLongitude>5</exif:GPSLongitude>')));new DataView(source.buffer).setUint32(4,source.length-8,true);
 const c=ctx(),result=await strip(c,source,'image/webp');for(const chunk of [icc,anim,...frames])expect(Buffer.from(result.data).includes(Buffer.from(chunk))).toBe(true);expect(result.data[20]).toBe(0x32);expect(await sharp(result.data,{animated:true}).raw().toBuffer()).toEqual(await sharp(source,{animated:true}).raw().toBuffer());
});
it('rejects hostile metadata decompression and cyclic Exif offsets before writing a photo',async()=>{
 const base=new Uint8Array(await sharp(pixels,{raw:{width:2,height:2,channels:4}}).png().toBuffer()),bomb=pngChunk('zTXt',join(text('Comment\0'),new Uint8Array([0]),zlibSync(new Uint8Array(1_100_000).fill(65)))),c=ctx();await expect(strip(c,join(base.slice(0,33),bomb,base.slice(33)),'image/png')).rejects.toMatchObject({code:'photo-invalid'});
 const cyclic=tiff(1),v=new DataView(cyclic.buffer);v.setUint16(10,0x8769,true);v.setUint16(12,4,true);v.setUint32(18,8,true);await expect(strip(c,join(base.slice(0,33),pngChunk('eXIf',cyclic),base.slice(33)),'image/png')).rejects.toMatchObject({code:'photo-invalid'});
});
