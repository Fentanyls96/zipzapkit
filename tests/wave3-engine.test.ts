import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { zipSync, unzipSync } from 'fflate';
import { inspectArchive } from '@repo/core/archive';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import { createNodeImageCodec } from '@repo/core/node';
import type { EngineContext, ToolEngine } from '@repo/core/contract';
import { engine as zip } from '../packages/tools/zip-kit/src/engine';
import { engine as docs } from '../packages/tools/doc-text/src/engine';
import { engine as images } from '../packages/tools/image-convert/src/engine';
import { transformImage, editDefaults } from '../packages/tools/image-convert/src/engine/actions';
import { sanitizeSvg } from '../packages/tools/image-convert/src/engine/svg';
import { SaxesParser } from 'saxes';
import { matchingActions, detectFileType, validateManifest } from '@repo/core';
import { toolCatalog } from '../apps/web/src/catalog';
import { coverageReport } from '../scripts/report-coverage';
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function setup(){const files=new MemoryFileStore(),signal={aborted:false},image=createNodeImageCodec();const ctx:EngineContext={files,signal,image,assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},report:vi.fn()};return {ctx,files,signal,image};}
async function fixture(h:ReturnType<typeof setup>,tool:string,name:string,type:string){return h.files.write(new Uint8Array(await readFile(`packages/tools/${tool}/fixtures/${name}`)),{name,type});}
async function text(h:ReturnType<typeof setup>,engine:ToolEngine,operation:string,ref:Awaited<ReturnType<typeof fixture>>,params={}){const result=await engine.operations[operation]!({inputs:[ref],params},h.ctx);return {result,data:await h.files.read(result.outputs[0]!) };}
it('validates every manifest, routes unknown drops to ZIP, and offers image PDF plus every new image action',()=>{
 const tools=toolCatalog.map(e=>e.manifest);for(const e of toolCatalog)expect(validateManifest(e.manifest,e.errorCodes,[],tools.map(t=>t.id))).toEqual([]);
 expect(matchingActions([{type:'application/x-unknown'}],tools).map(e=>e.action.id)).toEqual(['zip','checksum']);
 const matches=matchingActions([{type:'image/png'}],tools);expect(matches.map(e=>e.action.id)).toEqual(expect.arrayContaining(['from-images','crop','rotate','favicon','zip']));
 expect(detectFileType(zipSync({}), 'file.docx')).toBe(DOCX);expect(detectFileType(new Uint8Array(),'readme.md')).toBe('text/markdown');
 for(const ext of tools.flatMap(t=>t.accepts.extensions))expect(coverageReport()).toContain(`| ${ext} |`);
 expect(coverageReport()).toContain('Merge PDFs (pdf-kit;');
});
it.each([0,1,6,9])('packs and extracts relative folders with compression %s and handles duplicates',async(level)=>{
 const h=setup(),refs=await Promise.all(['folder/a.txt','other/a.txt','other/a.txt'].map(name=>h.files.write(new TextEncoder().encode('Hello'),{name,type:'text/plain'})));
 const made=await zip.operations.zip!({inputs:refs,params:{level:String(level),keepFolders:true}},h.ctx),data=await h.files.read(made.outputs[0]!);expect(Object.keys(unzipSync(data))).toEqual(['folder/a.txt','other/a.txt','other/a (2).txt']);
 const inspect=await zip.operations.inspect!({inputs:made.outputs,params:{}},h.ctx);expect((inspect.summary as any).entries).toHaveLength(3);
 const output=await zip.operations.extract!({inputs:made.outputs,params:{selected:'[0,2]'}},h.ctx);expect(output.outputs.map(r=>r.name)).toEqual(['folder/a.txt','other/a (2).txt']);expect(new TextDecoder().decode(await h.files.read(output.outputs[1]!))).toBe('Hello');
 const flat=await zip.operations.zip!({inputs:refs,params:{level:0,keepFolders:false}},h.ctx);expect(Object.keys(unzipSync(await h.files.read(flat.outputs[0]!)))).toEqual(['a.txt','a (2).txt','a (3).txt']);
});
it.each([['zip-bomb.zip','archive-ratio'],['locked.zip','archive-locked']])('rejects hostile fixture %s before writing outputs',async(name,code)=>{
 const h=setup(),ref=await fixture(h,'zip-kit',name!,'application/zip'),write=vi.spyOn(h.files,'write');await expect(zip.operations.inspect!({inputs:[ref],params:{}},h.ctx)).rejects.toMatchObject({code});expect(write).not.toHaveBeenCalled();
 await expect(zip.operations.extract!({inputs:[ref],params:{selected:'[0]'}},h.ctx)).rejects.toMatchObject({code});expect(write).not.toHaveBeenCalled();
});
it('extracts the safe zip-slip fixture entry and reports the skipped entry',async()=>{
 const h=setup(),ref=await fixture(h,'zip-kit','zip-slip.zip','application/zip'),write=vi.spyOn(h.files,'write');
 const inspected=await zip.operations.inspect!({inputs:[ref],params:{}},h.ctx);
 expect(inspected.summary).toMatchObject({skippedEntries:1,totalEntries:1,fileIndices:[0],entries:[{index:0,name:'safe.txt'}]});expect(write).not.toHaveBeenCalled();
 const result=await zip.operations.extract!({inputs:[ref],params:{selected:'[0]'}},h.ctx);
 expect(result.outputs.map(ref=>ref.name)).toEqual(['safe.txt']);expect(result.summary).toEqual({skippedEntries:1});
 expect(new TextDecoder().decode(await h.files.read(result.outputs[0]!))).toBe('Safe file from the archive.\n');
 await expect(inspectArchive(h.ctx,ref)).rejects.toMatchObject({code:'unsafe-path'});
});
it.each(['/etc/passwd','C:/file','a/../../bad','a\\..\\bad','./bad'])('skips unsafe archive name %s and extracts safe entries',async(name)=>{
 const h=setup(),ref=await h.files.write(zipSync({[name]:new Uint8Array([1]),'safe.txt':new Uint8Array([2,3]),'last.txt':new Uint8Array([4])}),{name:'bad.zip',type:'application/zip'});
 const inspected=await zip.operations.inspect!({inputs:[ref],params:{}},h.ctx);
 expect(inspected.summary).toMatchObject({skippedEntries:1,totalEntries:2,fileIndices:[0,1],entries:[{index:0,name:'safe.txt'},{index:1,name:'last.txt'}]});
 const result=await zip.operations.extract!({inputs:[ref],params:{selected:'[1,0]'}},h.ctx);
 expect(result.outputs.map(ref=>ref.name)).toEqual(['last.txt','safe.txt']);expect(await h.files.read(result.outputs[1]!)).toEqual(new Uint8Array([2,3]));
 await expect(zip.operations.extract!({inputs:[ref],params:{selected:'[2]'}},h.ctx)).rejects.toMatchObject({code:'invalid-options'});
});
it('keeps the first duplicate name and skips the later entry without overwriting',async()=>{
 // Independent ZIP writer, then change both local and central names of the second entry.
 const raw=zipSync({'a.txt':new Uint8Array([1]),'b.txt':new Uint8Array([2]),'c.txt':new Uint8Array([3])},{level:0});
 for(let i=0;i<raw.length-4;i++)if(raw[i]===98&&new TextDecoder().decode(raw.subarray(i,i+5))==='b.txt')raw[i]=97;
 const h=setup(),ref=await h.files.write(raw,{name:'duplicates.zip',type:'application/zip'});
 expect((await zip.operations.inspect!({inputs:[ref],params:{}},h.ctx)).summary).toMatchObject({skippedEntries:1,totalEntries:2,fileIndices:[0,1],entries:[{name:'a.txt'},{name:'c.txt'}]});
 const result=await zip.operations.extract!({inputs:[ref],params:{selected:'[0,1]'}},h.ctx);
 expect(result.outputs.map(ref=>ref.name)).toEqual(['a.txt','c.txt']);expect(await h.files.read(result.outputs[0]!)).toEqual(new Uint8Array([1]));
});
it('returns an empty safe list when every path is unsafe',async()=>{
 const h=setup(),ref=await h.files.write(zipSync({'../bad':new Uint8Array([1]),'/bad':new Uint8Array([2])}),{name:'unsafe.zip',type:'application/zip'});
 expect((await zip.operations.inspect!({inputs:[ref],params:{}},h.ctx)).summary).toEqual({skippedEntries:2,totalEntries:0,entries:[],fileIndices:[]});
 await expect(zip.operations.extract!({inputs:[ref],params:{selected:'[0]'}},h.ctx)).rejects.toMatchObject({code:'invalid-options'});
});
it.each(['symlink','local-name-mismatch'])('skips a %s entry while keeping record validation',async(kind)=>{
 const raw=zipSync({'bad.txt':new Uint8Array([1]),'safe.txt':new Uint8Array([2])},{level:0}),v=new DataView(raw.buffer);
 if(kind==='symlink'){
  for(let i=0;i<raw.length-46;i++)if(v.getUint32(i,true)===0x02014b50){v.setUint32(i+38,0xa0000000,true);break;}
 }else raw[30]=120;
 const h=setup(),ref=await h.files.write(raw,{name:'unsafe.zip',type:'application/zip'});
 expect((await zip.operations.inspect!({inputs:[ref],params:{}},h.ctx)).summary).toMatchObject({skippedEntries:1,totalEntries:1,entries:[{index:0,name:'safe.txt'}]});
 const result=await zip.operations.extract!({inputs:[ref],params:{selected:'[0]'}},h.ctx);expect(result.outputs[0]!.name).toBe('safe.txt');
 // Corrupt the skipped local header: partial extraction must still reject malformed records.
 v.setUint32(0,0,true);const malformed=await h.files.write(raw,{name:'malformed.zip',type:'application/zip'});
 await expect(zip.operations.inspect!({inputs:[malformed],params:{}},h.ctx)).rejects.toMatchObject({code:'archive-invalid'});
});
it('checks expansion limits on skipped entries as well as safe entries',async()=>{
 const h=setup(),raw=zipSync({'safe.txt':new Uint8Array([1]),'../bomb':new Uint8Array(1_000_000)},{level:9});
 const ref=await h.files.write(raw,{name:'unsafe-bomb.zip',type:'application/zip'}),write=vi.spyOn(h.files,'write');
 for(const operation of ['inspect','extract'])await expect(zip.operations[operation]!({inputs:[ref],params:operation==='extract'?{selected:'[0]'}:{}},h.ctx)).rejects.toMatchObject({code:'archive-ratio'});
 expect(write).not.toHaveBeenCalled();
 const v=new DataView(raw.buffer);for(let i=0;i<raw.length-46;i++)if(v.getUint32(i,true)===0x02014b50&&v.getUint16(i+28,true)===7)v.setUint32(i+24,2_000_000_001,true);
 const huge=await h.files.write(raw,{name:'unsafe-huge.zip',type:'application/zip'});
 await expect(zip.operations.inspect!({inputs:[huge],params:{}},h.ctx)).rejects.toMatchObject({code:'archive-size'});
});
it('rejects a declared 2 GB expansion and a lying size during inflation',async()=>{
 const h=setup();const raw=zipSync({'a.txt':new TextEncoder().encode('hello'.repeat(30))},{level:6});const v=new DataView(raw.buffer);let cd=0;while(v.getUint32(cd,true)!==0x02014b50)cd++;
 const huge=raw.slice(),hv=new DataView(huge.buffer);hv.setUint32(cd+24,2_000_000_001,true);const ref=await h.files.write(huge,{name:'huge.zip',type:'application/zip'});await expect(zip.operations.inspect!({inputs:[ref],params:{}},h.ctx)).rejects.toMatchObject({code:'archive-size'});
 v.setUint32(22,1,true);v.setUint32(cd+24,1,true);const liar=await h.files.write(raw,{name:'liar.zip',type:'application/zip'}),remove=vi.spyOn(h.files,'remove');await expect(zip.operations.extract!({inputs:[liar],params:{selected:'[0]'}},h.ctx)).rejects.toMatchObject({code:'archive-size'});expect(remove).toHaveBeenCalledOnce();
});
it('handles empty archives, rejects invalid selections, CRC corruption and cancellation',async()=>{
 const h=setup(),empty=await h.files.write(zipSync({}),{name:'empty.zip',type:'application/zip'});expect((await zip.operations.inspect!({inputs:[empty],params:{}},h.ctx)).summary).toMatchObject({entries:[],totalEntries:0});
 await expect(zip.operations.extract!({inputs:[empty],params:{selected:'[0]'}},h.ctx)).rejects.toMatchObject({code:'invalid-options'});
 const bytes=zipSync({'a':new Uint8Array([1,2,3])},{level:0});bytes[31]=bytes[31]!^1;const bad=await h.files.write(bytes,{name:'bad.zip',type:'application/zip'});await expect(zip.operations.extract!({inputs:[bad],params:{selected:'[0]'}},h.ctx)).rejects.toMatchObject({code:'archive-invalid'});
 h.signal.aborted=true;await expect(zip.operations.zip!({inputs:[empty],params:{}},h.ctx)).rejects.toMatchObject({code:'cancelled'});
});
it.each(['text','md','html'])('exports DOCX %s with semantic content and images beside it',async(format)=>{
 const h=setup(),ref=await fixture(h,'doc-text','content.docx',DOCX),out=await text(h,docs,'word',ref,{format}),entries=unzipSync(out.data),name=`document.${format==='text'?'txt':format==='md'?'md':'html'}`,value=new TextDecoder().decode(entries[name]);
 expect(Object.keys(entries)).toEqual(expect.arrayContaining([name,'images/image-1.png']));expect(value).toContain('Box notes');expect(value).toContain('First item');expect(value).toContain('Open');
 expect(await h.image.decode(entries['images/image-1.png']!,'image/png')).toMatchObject({width:1,height:1});
 if(format==='md'){expect(value).toContain('# Box notes');expect(value).toContain('**Bold**');expect(value).toContain('*italic*');expect(value).toContain('| Name | Value |');expect(value).toContain('https://example.com');expect(value).toContain('images/image-1.png');}
 if(format==='html'){for(const tag of ['h1','ul','table','strong','em'])expect(value).toContain('<'+tag);expect(value).toContain('href="https://example.com"');expect(value).toContain('Content-Security-Policy');}
});
it('exports plain DOCX without ZIP and rejects legacy or corrupt documents',async()=>{
 const h=setup(),ref=await fixture(h,'doc-text','text.docx',DOCX);expect((await text(h,docs,'word',ref,{format:'md'})).result.outputs[0]!.type).toBe('text/markdown');
 const old=await h.files.write(new Uint8Array([1]),{name:'old.doc',type:'application/msword'});await expect(docs.operations.word!({inputs:[old],params:{}},h.ctx)).rejects.toMatchObject({code:'legacy-doc'});
 const bad=await h.files.write(new Uint8Array([1]),{name:'bad.docx',type:DOCX});await expect(docs.operations.word!({inputs:[bad],params:{}},h.ctx)).rejects.toMatchObject({code:'archive-invalid'});
});
it.each(['text','md'])('keeps the complete %s export in the preview beyond the old character limit',async format=>{
 const h=setup(),entries=unzipSync(new Uint8Array(await readFile('packages/tools/doc-text/fixtures/text.docx')));
 const xml=new TextDecoder().decode(entries['word/document.xml']);
 entries['word/document.xml']=new TextEncoder().encode(xml.replace('</w:body>',`<w:p><w:r><w:t>${'Long text '.repeat(3000)}</w:t></w:r></w:p></w:body>`));
 const ref=await h.files.write(zipSync(entries),{name:'long.docx',type:DOCX}),out=await text(h,docs,'word',ref,{format});
 const exported=new TextDecoder().decode(out.data);expect(exported.length).toBeGreaterThan(20_000);expect((out.result.summary as {preview:string}).preview).toBe(exported);
});
it('renders Markdown as clean HTML with print rules; strips hostile markup and every external image',async()=>{
 const h=setup(),ref=await fixture(h,'doc-text','notes.md','text/markdown'),normal=await text(h,docs,'markdown',ref);expect(new TextDecoder().decode(normal.data)).toContain('@media print');
 const hostile=await fixture(h,'doc-text','hostile.md','text/markdown'),out=await text(h,docs,'markdown',hostile),html=new TextDecoder().decode(out.data);expect(html).not.toMatch(/<script|<iframe|<img|onerror=|href="javascript:/i);
});
it('crops and transforms labelled pixels in the expected order',()=>{
 const image={width:3,height:2,data:Uint8Array.from([1,2,3,4,5,6].flatMap(n=>[n,0,0,255]))},p={...editDefaults,mode:'rotate'};
 const ids=(image:ReturnType<typeof transformImage>)=>[...image.data].filter((_,i)=>i%4===0);
 expect(ids(transformImage(image,{...p,angle:90}))).toEqual([4,1,5,2,6,3]);expect(ids(transformImage(image,{...p,angle:180}))).toEqual([6,5,4,3,2,1]);expect(ids(transformImage(image,{...p,flipX:true}))).toEqual([3,2,1,6,5,4]);expect(ids(transformImage(image,{...p,flipY:true}))).toEqual([4,5,6,1,2,3]);
 expect(ids(transformImage(image,{...p,mode:'crop',cropWidth:67,cropHeight:50}))).toEqual([1,2]);
 for(const aspect of ['1:1','4:3','16:9','custom'])expect(transformImage(image,{...p,mode:'crop',aspect}).data.length).toBeGreaterThan(0);
});
it.each(['crop','rotate','favicon'])('runs the %s image action with real PNG bytes',async(mode)=>{
 const h=setup(),ref=await h.files.write(await h.image.encode({width:2,height:1,data:new Uint8Array([20,40,60,255,80,100,120,255])},{type:'image/png'}),{name:'image.png',type:'image/png'}),out=await text(h,images,mode,ref,{mode,angle:'90'});
 if(mode==='favicon') {const files=unzipSync(out.data),ico=files['favicon.ico']!,v=new DataView(ico.buffer,ico.byteOffset,ico.byteLength);expect(v.getUint16(2,true)).toBe(1);expect(v.getUint16(4,true)).toBe(3);for(let i=0;i<3;i++){const at=6+i*16,size=[16,32,48][i]!,offset=v.getUint32(at+12,true),length=v.getUint32(at+8,true);expect(ico[at]).toBe(size);expect(await h.image.decode(ico.slice(offset,offset+length),'image/png')).toMatchObject({width:size,height:size});}expect(Object.keys(files)).toHaveLength(8);expect(new TextDecoder().decode(files['favicon.html'])).toContain('rel="icon"');}
 else expect(await h.image.decode(out.data,'image/png')).toMatchObject({width:1,height:2});
});
it('removes SVG scripts, foreign content, handlers, styles and external href before platform decoding',async()=>{
 const raw=await readFile('packages/tools/image-convert/fixtures/hostile.svg','utf8'),clean=sanitizeSvg(raw,64,32);expect(clean).not.toMatch(/script|onload|<image|<style|foreignObject|https:\/\/example|href="https/i);expect(clean).toContain('width="64"');expect(clean).toContain('<rect');
 const h=setup(),decode=vi.fn(async(bytes:Uint8Array)=>{expect(new TextDecoder().decode(bytes)).toBe(clean);return {width:64,height:32,data:new Uint8Array(64*32*4)};});h.ctx.image={...h.image,decode};const ref=await h.files.write(new TextEncoder().encode(raw),{name:'hostile.svg',type:'image/svg+xml'});const out=await text(h,images,'svg',ref,{mode:'svg',svgWidth:64,svgHeight:32});expect(decode).toHaveBeenCalledOnce();expect(await h.image.decode(out.data,'image/png')).toMatchObject({width:64,height:32});
 expect(()=>sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg>&x;</svg>',10,10)).toThrow();expect(()=>sanitizeSvg('<svg><g></svg>',10,10)).toThrow();
});

it('emits only untainted SVG: no external references, active elements, event attributes or external CSS URLs',()=>{
 const source=`<svg xmlns="http://www.w3.org/2000/svg" onload="run()"><defs><path id="shape" d="M0 0"/></defs><use href="#shape"/><use href="relative.svg#shape"/><use href="https://evil.invalid/shape"/><use xlink:href="data:image/svg+xml,bad"/><image href="blob:original"/><foreignObject><div>bad</div></foreignObject><script>run()</script><rect onclick="run()" onmouseover="run()" fill="url(https://evil.invalid/fill)" stroke="url(#shape)"/><path fill="url('relative.svg')"/></svg>`;
 const clean=sanitizeSvg(source,32,16),parser=new SaxesParser({xmlns:false});let references=0;
 parser.on('opentag',node=>{
   expect(['image','foreignobject','script']).not.toContain(node.name.toLowerCase());
   for(const [key,value] of Object.entries(node.attributes)){
     expect(key).not.toMatch(/^on/i);
     if(/^(?:xlink:)?href$/i.test(key)){expect(value).toMatch(/^#[\w.-]+$/);references++;}
     if(/url\s*\(/i.test(value))expect(value).toMatch(/^url\(\s*#[\w.-]+\s*\)$/i);
   }
 });parser.write(clean).close();expect(references).toBe(1);expect(clean).not.toContain('evil.invalid');
});

it('accepts 500 sources, rejects empty or oversized selections and pages the archive list',async()=>{
 const h=setup(),refs=await Promise.all(Array.from({length:500},(_,i)=>h.files.write(new Uint8Array(),{name:`folder/file-${i}.txt`,type:'text/plain'})));
 const made=await zip.operations.zip!({inputs:refs,params:{level:0}},h.ctx);
 const list=await zip.operations.inspect!({inputs:made.outputs,params:{page:4}},h.ctx);expect((list.summary as any).entries).toHaveLength(100);expect((list.summary as any).entries[0].index).toBe(400);expect((list.summary as any).fileIndices).toHaveLength(500);
 for(const inputs of [[],[...refs,refs[0]!]])await expect(zip.operations.zip!({inputs,params:{}},h.ctx)).rejects.toMatchObject({code:'intake-invalid'});
});
