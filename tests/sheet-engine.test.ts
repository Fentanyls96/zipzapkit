import { expect, it, vi } from 'vitest';
import Papa from 'papaparse';
import { unzipSync } from 'fflate';
import { MemoryFileStore, RejectingAssetLoader, StaticEntitlements } from '@repo/core/memory';
import type { ArtifactRef, EngineContext, JsonValue } from '@repo/core/contract';
import { engine } from '../packages/tools/sheet-kit/src/engine';
import { csvRows, detect, excel, XLSX, CSV, TSV } from '../packages/tools/sheet-kit/src/engine/tables';
import { EXCEL_DATA_ROWS, sheetParts } from '../packages/tools/sheet-kit/src/engine/outputs';
import { CHUNK } from '../packages/tools/sheet-kit/src/engine/io';
import { manifest } from '../packages/tools/sheet-kit/src/manifest';
import { validateManifest, detectFileType, matchingActions } from '@repo/core';
function context():EngineContext{return {files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{supported:[],tier:'minimal',hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()};}
async function input(ctx:EngineContext,text:string|Uint8Array,type=CSV,name='table.csv'){return ctx.files.write(typeof text==='string'?new TextEncoder().encode(text):text,{type,name});}
const run=(ctx:EngineContext,mode:string,inputs:ArtifactRef[],params:Record<string,JsonValue>={})=>engine.operations[mode]!({inputs,params},ctx);
async function read(ctx:EngineContext,ref:ArtifactRef){return new TextDecoder().decode(await ctx.files.read(ref));}
async function csv(ctx:EngineContext,ref:ArtifactRef){return Papa.parse(await read(ctx,ref),{skipEmptyLines:true,delimiter:','}).data;}
it('registers free offline actions, distinct presets, portable file routing and complete licenses',()=>{
  expect(validateManifest(manifest,[],[],['sheet-kit'])).toEqual([]);expect(manifest.network).toBe('none');expect(manifest.features).toEqual([]);expect(manifest.benchmarks).toEqual([]);
  expect(manifest.presets.map(p=>p.id)).toEqual(['xlsx-to-csv','csv-to-xlsx','csv-to-json','json-to-csv','tsv-to-csv','merge-csv','split-csv','remove-duplicate-rows','sort-csv','filter-csv','compare-csv','merge-csv-by-column']);
  expect(new Set(manifest.presets.map(p=>p.content.en?.answer)).size).toBe(12);
  expect(detectFileType(new Uint8Array([80,75,3,4]),'one.xlsx')).toBe(XLSX);expect(detectFileType(new Uint8Array(),'one.tsv')).toBe(TSV);expect(detectFileType(new Uint8Array(),'one.jsonl')).toBe('application/x-ndjson');
  expect(matchingActions([{type:CSV},{type:TSV}],[manifest]).map(a=>a.action.id)).toEqual(expect.arrayContaining(['csv-xlsx','combine','inspect']));
});
it.each([['comma',','],['tab','\t'],['semicolon',';'],['pipe','|']])('detects %s, double quotes and CRLF, and preserves hostile cell contents',async(_name,delimiter)=>{
  const ctx=context(),ref=await input(ctx,`id${delimiter}note\r\n001${delimiter}"one\nline,;|\t"\r\n002${delimiter}"say ""hello"""\r\n`);
  const d=await detect(ctx,ref,{});expect(d).toMatchObject({encoding:'utf-8',delimiter,quote:'"',lineEnding:'mixed'});
  const result=await run(ctx,'inspect',[ref]);const table=(result.summary as any).tables[0];expect(table.rows).toBe(2);expect(table.preview).toEqual([['001','one\nline,;|\t'],['002','say "hello"']]);
});
it('frames embedded quotes, CRLF and Unicode across arbitrary chunk boundaries',async()=>{
  const ctx=context(),prefix='x'.repeat(CHUNK-20),rows=[['id','note'],['001',prefix+'"\r\n雪'],['002','tail']];
  const text=Papa.unparse(rows,{newline:'\r\n'})+'\r\n',ref=await input(ctx,text);const d=await detect(ctx,ref,{}),out=[];for await(const row of csvRows(ctx,ref,d))out.push(row);expect(out).toEqual(rows);
});
it.each(['utf-8-bom','utf-16le','utf-16be','windows-1252','windows-1251','iso-8859-2'])('detects BOMs or exposes %s overrides',async(encoding)=>{
  const ctx=context();let bytes:Uint8Array,params:Record<string,JsonValue>={};
  if(encoding==='utf-8-bom')bytes=new Uint8Array([239,187,191,...new TextEncoder().encode('id,name\n001,Café\n')]);
  else if(encoding.startsWith('utf-16')){const little=encoding==='utf-16le',body=Buffer.from('id,name\n001,Café\n','utf16le');if(!little)body.swap16();bytes=new Uint8Array([...(little?[255,254]:[254,255]),...body]);}
  else{bytes=new Uint8Array([...new TextEncoder().encode('id,name\r\n001,'),encoding==='windows-1252'?233:encoding==='windows-1251'?223:163,13,10]);if(encoding!=='windows-1252')params={encoding};}
  const ref=await input(ctx,bytes),result=await run(ctx,'inspect',[ref],params),table=(result.summary as any).tables[0];expect(table.rows).toBe(1);expect(table.preview[0][0]).toBe('001');
  expect(table.detection.encoding).toBe(encoding==='utf-8-bom'?'utf-8':encoding);expect(table.detection.encodingSource).toBe(encoding==='windows-1252'?'suggested':Object.keys(params).length?'override':'detected');
});
it('allows single quotes and delimiter overrides, reports ambiguity and malformed rows',async()=>{
  const ctx=context(),single=await input(ctx,"id;name\n001;'hello;there'\n");expect((await run(ctx,'inspect',[single])).summary).toMatchObject({tables:[{detection:{quote:"'",delimiter:';'},preview:[['001','hello;there']]}]});
  const ambiguous=await input(ctx,'a,b;c\n1,2;3\n');expect((await detect(ctx,ambiguous,{})).delimiterUncertain).toBe(true);expect((await detect(ctx,ambiguous,{delimiter:';'})).delimiter).toBe(';');
  for(const body of ['a,b\n1,2,3\n','a,b\n1\n'])await expect(run(ctx,'csv-json',[await input(ctx,body)],{delimiter:','})).rejects.toMatchObject({code:'ragged-rows',detail:{row:2}});
  await expect(run(ctx,'csv-json',[await input(ctx,'a,b\n1,"unclosed\n')])).rejects.toMatchObject({code:'invalid-table'});
  await expect(run(ctx,'inspect',[await input(ctx,new Uint8Array([97,10,255]))],{encoding:'utf-8'})).rejects.toMatchObject({code:'invalid-encoding'});
});
it('round trips ZIP codes, phones, long IDs, scientific-looking text and ambiguous dates through Excel',async()=>{
  const ctx=context(),rows=[['zip','phone','id','exponent','date','notes'],['00123','01234567890','1234567890123456','1E5','03/04/05',' leading and trailing '],['90210','555 0100','9999999999999999','2e3','2026-11-17','line\n"quote"']];
  const source=Papa.unparse(rows,{newline:'\r\n'})+'\r\n',ref=await input(ctx,source),result=await run(ctx,'csv-xlsx',[ref]);expect(result.summary).toMatchObject({rows:2,sheets:1});
  const Excel=await excel(),book=new Excel.Workbook();await book.xlsx.load(await ctx.files.read(result.outputs[0]!));expect(book.worksheets[0]!.getRow(2).getCell(1).value).toBe('00123');
  const back=await run(ctx,'xlsx-csv',result.outputs);expect(await csv(ctx,back.outputs[0]!)).toEqual(rows);expect(await read(ctx,back.outputs[0]!)).toBe(source);
});
it('detects only opted-in plain numbers and ISO dates, and preserves formulas as text',async()=>{
  const ctx=context(),ref=await input(ctx,'zip,date,ambiguous,long,formula\n00123,2026-11-17,03/04/05,1234567890123456,=2+2\n');
  for(const detectTypes of [false,true]){
    const result=await run(ctx,'csv-xlsx',[ref],{detectTypes}),Excel=await excel(),book=new Excel.Workbook();await book.xlsx.load(await ctx.files.read(result.outputs[0]!));const row=book.worksheets[0]!.getRow(2);
    expect(row.getCell(1).value).toBe(detectTypes?123:'00123');expect(row.getCell(2).value).toEqual(detectTypes?new Date('2026-11-17T00:00:00Z'):'2026-11-17');expect(row.getCell(3).value).toBe('03/04/05');expect(row.getCell(4).value).toBe('1234567890123456');expect(row.getCell(5).value).toBe('=2+2');
  }
});
it('protects formula starters in CSV headers and cells, including TSV conversions',async()=>{
  const ctx=context(),rows=[['=header','note'],...['=1+1','+12','-34','@SUM(A1)','\tstart','\rstart'].map(v=>[v,'ok'])],ref=await input(ctx,Papa.unparse(rows,{delimiter:'\t',newline:'\r\n'}),TSV,'one.tsv');
  const result=await run(ctx,'table-csv',[ref],{delimiter:'\t'});expect(await csv(ctx,result.outputs[0]!)).toEqual(rows.map(row=>row.map(v=>/^[=+\-@\t\r]/.test(v)&&!/^[+-]\d+$/.test(v)?"'"+v:v)));
});
it('uses one sheet per CSV/TSV, safe unique names, sheet selection and a ZIP for several sheets',async()=>{
  const ctx=context(),a=await input(ctx,'a,b\n1,2\n',CSV,'bad:name.csv'),b=await input(ctx,'a\tb\n3\t4\n',TSV,'BAD?NAME.tsv');
  const workbook=await run(ctx,'csv-xlsx',[a,b]),inspection=await run(ctx,'inspect',workbook.outputs);const tables=(inspection.summary as any).tables;expect(tables).toHaveLength(2);expect(new Set(tables.map((t:any)=>t.name.toLowerCase())).size).toBe(2);
  const all=await run(ctx,'xlsx-csv',workbook.outputs);const zip=unzipSync(await ctx.files.read(all.outputs[0]!));expect(Object.keys(zip)).toEqual(['sheet-1.csv','sheet-2.csv']);
  const one=await run(ctx,'xlsx-csv',workbook.outputs,{sheets:JSON.stringify([tables[1].id])});expect(one.outputs[0]!.type).toBe(CSV);expect(await csv(ctx,one.outputs[0]!)).toEqual([['a','b'],['3','4']]);
});
it.each(['array','ndjson'])('flattens nested %s with all discovered columns and no prototype pollution',async(mode)=>{
  const ctx=context(),objects=[{id:'001',profile:{name:'Ada'},tags:['x','y']},{id:'002',late:'yes',profile:{name:'Bo'}}];const ref=await input(ctx,mode==='array'?JSON.stringify(objects):objects.map(v=>JSON.stringify(v)).join('\n'),'application/json','one.json');
  const result=await run(ctx,'json-csv',[ref]);expect(await csv(ctx,result.outputs[0]!)).toEqual([['id','profile.name','tags','late'],['001','Ada','["x","y"]',''],['002','Bo','','yes']]);
  const back=await run(ctx,'csv-json',result.outputs);expect(JSON.parse(await read(ctx,back.outputs[0]!))[0]).toMatchObject({id:'001','profile.name':'Ada'});
  const hostile=await input(ctx,'[{"__proto__":{"polluted":"x"},"constructor":"yes"}]','application/json');expect((await run(ctx,'json-csv',[hostile])).outputs).toHaveLength(1);expect(({} as any).polluted).toBeUndefined();
});
it('reports dotted collisions, invalid JSON and duplicate or blank headers',async()=>{
  const ctx=context();await expect(run(ctx,'json-csv',[await input(ctx,'[{"a.b":1,"a":{"b":2}}]','application/json')])).rejects.toMatchObject({code:'flatten-collision'});
  for(const text of ['[{"a":1},]','[{"a":1}{"a":2}]','[1,2]','{"a":','null','[{"a":1}]junk'])await expect(run(ctx,'json-csv',[await input(ctx,text,'application/json')])).rejects.toMatchObject({code:'invalid-json'});
  for(const text of ['a,a\n1,2\n','a,\n1,2\n'])await expect(run(ctx,'csv-json',[await input(ctx,text)])).rejects.toMatchObject({code:'invalid-columns'});
});
it('combines tables by heading: reorders columns, adds missing ones as blanks, and rejects ambiguous headings',async()=>{
  const ctx=context(),a=await input(ctx,'id,name\n001,Ada\n'),b=await input(ctx,'id,name\n002,Bo\n');const result=await run(ctx,'combine',[a,b]);expect(await csv(ctx,result.outputs[0]!)).toEqual([['id','name'],['001','Ada'],['002','Bo']]);expect(result.summary).toMatchObject({rows:2,columns:2,reordered:0,addedColumns:0});
  const reordered=await run(ctx,'combine',[a,await input(ctx,'name,id\nBo,002\n',CSV,'reordered.csv')]);expect(await csv(ctx,reordered.outputs[0]!)).toEqual([['id','name'],['001','Ada'],['002','Bo']]);expect(reordered.summary).toMatchObject({reordered:1,addedColumns:0});
  const wider=await run(ctx,'combine',[a,await input(ctx,'city,name,id\nOslo,Cy,003\n',CSV,'wider.csv'),b]);expect(await csv(ctx,wider.outputs[0]!)).toEqual([['id','name','city'],['001','Ada',''],['003','Cy','Oslo'],['002','Bo','']]);expect(wider.summary).toMatchObject({rows:3,columns:3,addedColumns:1});
  await expect(run(ctx,'combine',[a,await input(ctx,'name,name\nBo,002\n',CSV,'twice.csv')])).rejects.toMatchObject({code:'column-mismatch',detail:{table:expect.stringContaining('twice.csv'),expected:['id','name'],found:['name','name']}});
});
it('cleans in order, counts each step and chooses columns after exact duplicate comparison',async()=>{
  const ctx=context(),ref=await input(ctx,'id,name,keep\n 001 , Ada ,x\n001,Ada,x\n,,\n002,Bo,y\n002,Bo,z\n');
  const result=await run(ctx,'clean',[ref],{trim:true,empty:true,duplicates:true,columns:JSON.stringify(['id','name'])});expect(result.summary).toMatchObject({rows:3,columns:2,trimmed:1,empty:1,duplicates:1});expect(await csv(ctx,result.outputs[0]!)).toEqual([['id','name'],['001','Ada'],['002','Bo'],['002','Bo']]);
  const unchanged=await run(ctx,'clean',[ref],{trim:false,empty:false,duplicates:false});expect(unchanged.summary).toMatchObject({rows:5,trimmed:0,empty:0,duplicates:0});
});
it.each(['rows','value'])('splits by %s into a ZIP with complete headers, safe names and no lost rows',async(splitMode)=>{
  const ctx=context(),ref=await input(ctx,'group,id\n../a,001\nx,002\n../a,003\n,004\nx,005\n');const result=await run(ctx,'split',[ref],{splitMode,every:2,column:'group'});const zip=unzipSync(await ctx.files.read(result.outputs[0]!));expect(Object.keys(zip)).toEqual(['part-1.csv','part-2.csv','part-3.csv']);let rows=0;for(const data of Object.values(zip)){const parsed=Papa.parse(new TextDecoder().decode(data),{skipEmptyLines:true,delimiter:','}).data;expect(parsed[0]).toEqual(['group','id']);rows+=parsed.length-1;}expect(rows).toBe(5);
});
it('inspects row counts and types while bounding the preview, with an initial preview path',async()=>{
  const ctx=context(),ref=await input(ctx,'id,value,when\n'+Array.from({length:321},(_,n)=>`${n},${n%2?'true':'false'},2026-11-17`).join('\n'));const result=await run(ctx,'inspect',[ref]);expect(result.summary).toMatchObject({tables:[{rows:321,types:['number','boolean','date']}]});expect((result.summary as any).tables[0].preview).toHaveLength(200);
  expect((await run(ctx,'inspect',[ref],{previewOnly:true})).summary).toMatchObject({tables:[{rows:200,partial:true}]});
});
it('enforces file counts, workbook, column, record and Excel cell limits without truncation',async()=>{
  const ctx=context(),ref=await input(ctx,'id\n1\n');await expect(run(ctx,'csv-xlsx',Array(21).fill(ref))).rejects.toMatchObject({code:'too-many-files'});
  await expect(run(ctx,'inspect',[{...ref,bytes:50_000_001,type:XLSX}])).rejects.toMatchObject({code:'workbook-limit'});
  await expect(run(ctx,'csv-xlsx',[await input(ctx,'id\n'+'x'.repeat(32768))])).rejects.toMatchObject({code:'cell-limit'});
  await expect(run(ctx,'inspect',[await input(ctx,'id\n'+'x'.repeat(4_000_001))])).rejects.toMatchObject({code:'row-limit'});
  await expect(run(ctx,'inspect',[await input(ctx,Array.from({length:16385},(_,n)=>'c'+n).join(','))])).rejects.toMatchObject({code:'column-limit'});
  expect(sheetParts(EXCEL_DATA_ROWS)).toBe(1);expect(sheetParts(EXCEL_DATA_ROWS+1)).toBe(2);
});
it('cleans unfinished outputs on cancellation and when a row fails after writing starts',async()=>{
  const ctx=context(),files=ctx.files as MemoryFileStore,remove=vi.spyOn(files,'remove'),ref=await input(ctx,'id,name\n001,Ada\n002,Bo,extra\n');await expect(run(ctx,'csv-json',[ref],{delimiter:','})).rejects.toMatchObject({code:'ragged-rows'});expect(remove).toHaveBeenCalled();
  const large=await input(ctx,'id,name\n'+Array.from({length:10000},(_,n)=>`${n},Ada`).join('\n'));const signal={aborted:false};ctx.signal=signal;ctx.report=p=>{if((p.done??0)>CHUNK)signal.aborted=true;};await expect(run(ctx,'csv-json',[large])).rejects.toMatchObject({code:'cancelled'});
});
it('preserves blank and repeated headers for CSV and Excel while rejecting ambiguous JSON keys',async()=>{
  const ctx=context(),rows=[['same','same',''],['001','002','003']],ref=await input(ctx,Papa.unparse(rows,{newline:'\r\n'}));
  const workbook=await run(ctx,'csv-xlsx',[ref]),back=await run(ctx,'xlsx-csv',workbook.outputs);expect(await csv(ctx,back.outputs[0]!)).toEqual(rows);
  const cleaned=await run(ctx,'clean',[ref],{columns:'["#1"]'});expect(await csv(ctx,cleaned.outputs[0]!)).toEqual([['same'],['002']]);
  await expect(run(ctx,'csv-json',[ref])).rejects.toMatchObject({code:'invalid-columns'});
});
it('continues rows across sheets through the same writer at a smaller boundary',async()=>{
  const {writeWorkbook}=await import('../packages/tools/sheet-kit/src/engine/outputs');const {openTables}=await import('../packages/tools/sheet-kit/src/engine/tables');
  const ctx=context(),ref=await input(ctx,'id\n001\n002\n003\n004\n005\n');const result=await writeWorkbook(ctx,await openTables(ctx,[ref],{}),{},new Set(),2);
  expect(result).toMatchObject({rows:5,sheets:3});const Excel=await excel(),book=new Excel.Workbook();await book.xlsx.load(await ctx.files.read(result.ref));expect(book.worksheets.map(sheet=>sheet.rowCount)).toEqual([3,3,2]);expect(book.worksheets.map(sheet=>sheet.getRow(1).getCell(1).value)).toEqual(['id','id','id']);expect(book.worksheets[2]!.getRow(2).getCell(1).value).toBe('005');
});
it('preserves XML escapes and text controls, reads stored formula results, and reports missing results',async()=>{
  const ctx=context(),values=['a&<>"\'b','_x0041_','null\u0000character','snow 雪',''];const ref=await input(ctx,Papa.unparse([['id','value'],...values.map((value,n)=>[String(n),value])],{newline:'\r\n'}));
  const workbook=await run(ctx,'csv-xlsx',[ref]),back=await run(ctx,'xlsx-csv',workbook.outputs);expect((await csv(ctx,back.outputs[0]!)).slice(1).map(row=>row[1])).toEqual(values);
  const Excel=await excel(),book=new Excel.Workbook(),sheet=book.addWorksheet('Formulas');sheet.addRow(['id','value']);sheet.addRow(['001',{formula:'1+1',result:2}]);
  const stored=await input(ctx,new Uint8Array(await book.xlsx.writeBuffer()),XLSX);expect(await csv(ctx,(await run(ctx,'xlsx-csv',[stored])).outputs[0]!)).toEqual([['id','value'],['001','2']]);
  sheet.addRow(['002',{formula:'1+2'}]);await expect(run(ctx,'xlsx-csv',[await input(ctx,new Uint8Array(await book.xlsx.writeBuffer()),XLSX)])).rejects.toMatchObject({code:'formula-result-missing'});
});
it('opens empty workbook sheets and rejects unsupported option values explicitly',async()=>{
  const ctx=context(),Excel=await excel(),book=new Excel.Workbook();book.addWorksheet('Empty');const ref=await input(ctx,new Uint8Array(await book.xlsx.writeBuffer()),XLSX);expect((await run(ctx,'inspect',[ref])).summary).toMatchObject({tables:[{rows:0,columns:[]}]});expect((await run(ctx,'xlsx-csv',[ref])).outputs).toHaveLength(1);
  const text=await input(ctx,'a\n1\n');await expect(run(ctx,'csv-json',[text],{encoding:'made-up'})).rejects.toMatchObject({code:'invalid-options'});
});
it('decodes OOXML escapes once for both shared and inline strings',async()=>{
  const ctx=context(),Excel=await excel(),book=new Excel.Workbook(),sheet=book.addWorksheet('Shared');sheet.addRow(['id','value']);sheet.addRow(['001','_x005F_x0041_']);
  const ref=await input(ctx,new Uint8Array(await book.xlsx.writeBuffer()),XLSX),result=await run(ctx,'xlsx-csv',[ref]);expect(await csv(ctx,result.outputs[0]!)).toEqual([['id','value'],['001','_x0041_']]);
});
it('suggests UTF-16 without a BOM for short and multi-chunk files',async()=>{
  for(const encoding of ['utf-16le','utf-16be'])for(const count of [1,10000]){
    const ctx=context(),data=Buffer.from('id,name\n'+Array.from({length:count},(_,n)=>`${n},Ada`).join('\n'),'utf16le');if(encoding==='utf-16be')data.swap16();const ref=await input(ctx,new Uint8Array(data)),result=await run(ctx,'inspect',[ref]);expect(result.summary).toMatchObject({tables:[{rows:count,detection:{encoding,encodingSource:'suggested'}}]});
  }
});
it('bounds preview cell strings while retaining complete conversion values',async()=>{
  const ctx=context(),value='x'.repeat(20000),ref=await input(ctx,'id,value\n001,'+value+'\n');const inspection=await run(ctx,'inspect',[ref]);const table=(inspection.summary as any).tables[0];expect(table.shortened).toBe(true);expect(table.preview[0][1]).toHaveLength(513);const result=await run(ctx,'csv-json',[ref]);expect(JSON.parse(await read(ctx,result.outputs[0]!))[0].value).toBe(value);
});
it('opens the generated fixtures shipped for review',async()=>{
  const {readFile}=await import('node:fs/promises'),ctx=context(),root=new URL('../packages/tools/sheet-kit/fixtures/',import.meta.url),expected=JSON.parse(await readFile(new URL('expected.json',root),'utf8'));
  const load=async(name:string,type=CSV)=>input(ctx,new Uint8Array(await readFile(new URL(name,root))),type,name);
  const text=await load('text-safe.csv'),book=await run(ctx,'csv-xlsx',[text]),roundtrip=await run(ctx,'xlsx-csv',book.outputs);expect(await csv(ctx,roundtrip.outputs[0]!)).toEqual(expected.textRows);
  expect((await run(ctx,'inspect',[await load('hostile.csv')])).summary).toMatchObject({tables:[{rows:expected.hostileRows}]});
  expect((await run(ctx,'inspect',[await load('sheets.xlsx',XLSX)])).summary).toMatchObject({tables:expected.workbookSheets.map((name:string)=>({name}))});
  for(const [name,encoding] of Object.entries(expected.encodings))expect((await detect(ctx,await load(name),{})).encoding).toBe(encoding);
  await expect(run(ctx,'csv-json',[await load('ragged.csv')])).rejects.toMatchObject({code:'ragged-rows'});
});
it('keeps trailing empty rows through text-safe Excel conversion',async()=>{
  const ctx=context(),source='id,name\r\n001,Ada\r\n,\r\n,\r\n',ref=await input(ctx,source),book=await run(ctx,'csv-xlsx',[ref]),back=await run(ctx,'xlsx-csv',book.outputs);expect(await read(ctx,back.outputs[0]!)).toBe(source);
});
