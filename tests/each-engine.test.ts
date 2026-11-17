import {mkdir,mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect,it,vi} from 'vitest';
import {unzipSync,zipSync} from 'fflate';
import {runEach,type EachSummary} from '@repo/core/runtime';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import type {EngineContext,ToolEngine,JsonValue} from '@repo/core/contract';
import {engine as docs} from '../packages/tools/doc-text/src/engine';
import {engine as sheets} from '../packages/tools/sheet-kit/src/engine';
import {engine as pdf} from '../packages/tools/pdf-kit/src/engine';
import {DiskFiles} from './helpers/sheet-disk';
function setup(){const ctx:EngineContext={files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};return ctx;}
const text=(s:string)=>new TextEncoder().encode(s),decode=(b:Uint8Array)=>new TextDecoder().decode(b);
it('runs real independently constructed JSON inputs serially, keeps later results after malformed/empty files, and bundles with safe unique names',async()=>{
 const ctx=setup(),inputs=await Promise.all(['[{"a":1}]','broken','','[{"a":2}]'].map((value,i)=>ctx.files.write(text(value),{name:i===0?'../../same.json':i===3?'same.json':`${i}.json`,type:'application/json'})));
 const result=await runEach(sheets,{inputs,params:{operation:'json-csv',options:{}}},ctx),summary=result.summary as unknown as EachSummary;
 expect(summary).toMatchObject({completed:2,failed:2});expect(summary.files.map(file=>file.input)).toEqual(inputs.map(ref=>ref.id));
 expect(result.outputs.map(ref=>ref.name)).toEqual(['same.csv','same-2.csv','results.zip']);
 const zip=unzipSync(await ctx.files.read(result.outputs.at(-1)!));expect(Object.keys(zip)).toEqual(['same.csv','same-2.csv']);expect(decode(zip['same.csv']!)).toContain('1');expect(decode(zip['same-2.csv']!)).toContain('2');expect(ctx.report).toHaveBeenLastCalledWith({stage:'files',done:4,total:4});
});
it.each(['text','md','html'])('runs real DOCX %s jobs from independent OOXML with a hostile middle file',async format=>{
 const ctx=setup(),type='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
 const data=zipSync({'[Content_Types].xml':text('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),'word/document.xml':text('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Independent words</w:t></w:r></w:p></w:body></w:document>')});
 const inputs=await Promise.all([data,zipSync({'../bad':text('bad')}),data].map((data,i)=>ctx.files.write(data,{name:`${i}.docx`,type})));
 const result=await runEach(docs,{inputs,params:{operation:'word',options:{format}}},ctx);expect(result.summary).toMatchObject({completed:2,failed:1});
 for(const ref of result.outputs.slice(0,-1))expect(decode(await ctx.files.read(ref))).toContain('Independent words');
 expect(Object.keys(unzipSync(await ctx.files.read(result.outputs.at(-1)!)))).toHaveLength(2);
});
it('batch PDF text uses the same runner and leaves scanned and malformed files isolated',async()=>{
 const ctx=setup(),inputs=await Promise.all(['mixed.pdf','blank.pdf','locked.pdf'].map(async name=>ctx.files.write(new Uint8Array(await readFile(`packages/tools/pdf-kit/fixtures/${name}`)),{name,type:'application/pdf'})));
 const result=await runEach(pdf,{inputs,params:{operation:'text',options:{}}},ctx);expect(result.summary).toMatchObject({completed:1,failed:2});expect(decode(await ctx.files.read(result.outputs[0]!))).toContain('Fixture page 1');
});
it('validates empty and excessive jobs and refuses prototype operation names',async()=>{
 const ctx=setup();for(const operation of ['toString','__proto__','missing'])await expect(runEach(docs,{inputs:[],params:{operation,options:{}}},ctx)).rejects.toMatchObject({code:'unknown-operation'});
 await expect(runEach(docs,{inputs:[],params:{operation:'word',options:{}}},ctx)).rejects.toMatchObject({code:'too-many-files'});
 const ref=await ctx.files.write(new Uint8Array(),{name:'empty',type:'text/plain'});await expect(runEach(docs,{inputs:Array(51).fill(ref),params:{operation:'word',options:{}}},ctx)).rejects.toMatchObject({code:'too-many-files'});
});
it('serialises jobs, cleans partial failures, and cancels without leaving any outputs',async()=>{
 const ctx=setup(),inputs=await Promise.all([0,1,2].map(i=>ctx.files.write(text(String(i)),{name:`${i}`,type:'text/plain'}))),written:string[]=[];let active=0,max=0;
 const engine:ToolEngine={operations:{async convert({inputs},ctx){max=Math.max(max,++active);try{const ref=await ctx.files.write(text(inputs[0]!.name),{name:'out.txt',type:'text/plain'});written.push(ref.id);await new Promise(resolve=>setTimeout(resolve,0));if(inputs[0]!.name==='1')throw {code:'broken'};return {outputs:[ref]};}finally{active--;}}}};
 const result=await runEach(engine,{inputs,params:{operation:'convert',options:{}}},ctx);expect(max).toBe(1);expect(result.summary).toMatchObject({completed:2,failed:1});await expect(ctx.files.read({id:written[1]!} as any)).rejects.toMatchObject({code:'file-not-found'});
 const clean=setup(),refs=await Promise.all([0,1].map(i=>clean.files.write(text('x'),{name:String(i),type:'text/plain'})));clean.report=p=>{if(p.done===1)(clean.signal as {aborted:boolean}).aborted=true;};const remove=vi.spyOn(clean.files,'remove');
 await expect(runEach(engine,{inputs:refs,params:{operation:'convert',options:{}}},clean)).rejects.toMatchObject({code:'cancelled'});expect(remove).toHaveBeenCalled();
});
it('streams a large results ZIP through bounded range reads with prototype-based storage',async()=>{
 await mkdir('.wave-a-tmp',{recursive:true});const dir=await mkdtemp(join('.wave-a-tmp','each-'));
 try{const ctx=setup(),disk=new DiskFiles(dir);ctx.files=disk;
 const input=await disk.write(text('input'),{name:'large.json',type:'application/json'});
 const engine:ToolEngine={operations:{async convert(_,ctx){const files=ctx.files as DiskFiles,ref=await files.begin({name:'large.csv',type:'text/csv'}),chunk=new Uint8Array(65536).fill(65);for(let i=0;i<520;i++)await files.append(ref,chunk);return {outputs:[await files.finish(ref)]};}}};
 const result=await runEach(engine,{inputs:[input],params:{operation:'convert',options:{}}},ctx);expect(result.outputs[0]!.bytes).toBe(520*65536);expect(disk.wholeReads).toBe(0);expect(disk.maxRead).toBeLessThanOrEqual(65536);expect(disk.maxWrite).toBeLessThan(131072);
 const zip=unzipSync(await disk.read(result.outputs.at(-1)!));expect(zip['large.csv']!.length).toBe(520*65536);
 }finally{await rm(dir,{recursive:true,force:true});}
});
it('reordering independent jobs only reorders outputs, without changing their contents',async()=>{
 const ctx=setup(),inputs=await Promise.all(['[{"a":1}]','[{"a":2}]'].map((value,i)=>ctx.files.write(text(value),{name:`${i}.json`,type:'application/json'})));
 const values=async(selection:typeof inputs)=>{const out=await runEach(sheets,{inputs:selection,params:{operation:'json-csv',options:{}}},ctx);return Promise.all(out.outputs.slice(0,-1).map(async ref=>[ref.name,decode(await ctx.files.read(ref))]));};
 expect(await values([...inputs].reverse())).toEqual((await values(inputs)).reverse());
});

it.each(['table-csv','csv-json'])('runs %s on independent delimited files, isolating ragged rows',async operation=>{
 const ctx=setup(),inputs=await Promise.all(['id\tname\r\n001\tAda\r\n','id\tname\n1\tx\textra\n','id\tname\n002\tBo\n'].map((value,i)=>ctx.files.write(text(value),{name:`${i}.tsv`,type:'text/tab-separated-values'})));
 const result=await runEach(sheets,{inputs,params:{operation,options:{}}},ctx);expect(result.summary).toMatchObject({completed:2,failed:1});
 for(const ref of result.outputs.slice(0,-1)){const value=decode(await ctx.files.read(ref));if(operation==='csv-json')expect(JSON.parse(value)[0].name).toMatch(/Ada|Bo/);else expect(value).toMatch(/id,name/);}
});
it('runs Excel to CSV on independently constructed OOXML workbooks',async()=>{
 const ctx=setup(),type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 const book=zipSync({'[Content_Types].xml':text('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),'_rels/.rels':text('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),'xl/workbook.xml':text('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="People" sheetId="1" r:id="rId1"/></sheets></workbook>'),'xl/_rels/workbook.xml.rels':text('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),'xl/worksheets/sheet1.xml':text('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:A2"/><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Ada</t></is></c></row></sheetData></worksheet>')});
 const inputs=await Promise.all([book,text('broken'),book].map((data,i)=>ctx.files.write(data,{name:`${i}.xlsx`,type})));
 const result=await runEach(sheets,{inputs,params:{operation:'xlsx-csv',options:{}}},ctx);expect(result.summary).toMatchObject({completed:2,failed:1});expect(decode(await ctx.files.read(result.outputs[0]!))).toContain('Ada');
});
it('runs SVG jobs after sanitization, validates each PNG by decoding it, and isolates malformed SVG',async()=>{
 const {engine}=await import('../packages/tools/image-convert/src/engine'),{createNodeImageCodec}=await import('@repo/core/node'),ctx=setup(),codec=createNodeImageCodec();
 ctx.image={...codec,async decode(data,type){if(type!=='image/svg+xml')return codec.decode(data,type);const value=decode(data);expect(value).not.toMatch(/<script|onload|https:/);return {width:2,height:1,data:new Uint8Array([255,0,0,255,0,255,0,255])};}};
 const inputs=await Promise.all(['<svg xmlns="http://www.w3.org/2000/svg"><rect width="2" height="1"/></svg>','<svg><g></svg>','<svg xmlns="http://www.w3.org/2000/svg" onload="evil()"><script>evil()</script><image href="https://evil.invalid/a"/></svg>'].map((value,i)=>ctx.files.write(text(value),{name:`${i}.svg`,type:'image/svg+xml'})));
 const result=await runEach(engine,{inputs,params:{operation:'svg',options:{svgWidth:2,svgHeight:1}}},ctx);expect(result.summary).toMatchObject({completed:2,failed:1});
 for(const ref of result.outputs.slice(0,-1))expect(await codec.decode(await ctx.files.read(ref),'image/png')).toMatchObject({width:2,height:1});
});

it('retains individual results if memory-only storage cannot hold the results ZIP',async()=>{
 const ctx=setup(),input=await ctx.files.write(text('input'),{name:'large',type:'text/plain'});
 const engine:ToolEngine={operations:{async convert(_,ctx){return {outputs:[await ctx.files.write(new Uint8Array(8_000_001),{name:'large.txt',type:'text/plain'})]};}}};
 const result=await runEach(engine,{inputs:[input],params:{operation:'convert',options:{}}},ctx);
 expect(result.summary).toMatchObject({completed:1,archiveError:'storage-required'});expect(result.outputs).toHaveLength(1);expect(await ctx.files.read(result.outputs[0]!)).toHaveLength(8_000_001);
});
