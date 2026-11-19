import {expect,it,vi} from 'vitest';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import {unzipSync} from 'fflate';
import {MemoryFileStore,RejectingAssetLoader,StaticEntitlements} from '@repo/core/memory';
import type {ArtifactRef,EngineContext,JsonValue} from '@repo/core/contract';
import {engine} from '../packages/tools/sheet-kit/src/engine';
import {DiskFiles} from './helpers/sheet-disk';
import {compareValue} from '../packages/tools/sheet-kit/src/engine/transform';
const CSV='text/csv',XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const context=():EngineContext=>({files:new MemoryFileStore(),assets:new RejectingAssetLoader(),entitlements:new StaticEntitlements(),capabilities:{tier:'minimal',supported:[],hardwareConcurrency:1},signal:{aborted:false},report:vi.fn()});
const input=(c:EngineContext,text:string,type=CSV,name='table.csv')=>c.files.write(new TextEncoder().encode(text),{name,type});
const run=(c:EngineContext,mode:string,inputs:ArtifactRef[],params:Record<string,JsonValue>={})=>engine.operations[mode]!({inputs,params},c);
const parse=(data:Uint8Array)=>Papa.parse(new TextDecoder().decode(data),{delimiter:',',skipEmptyLines:true}).data as string[][];
const sorted=(column='#0',type='text',direction='asc')=>({header:'yes',sortKeys:JSON.stringify([{column,type,direction}])});
it('stably sorts independent CSV/TSV by multiple keys and exact long decimal values without converting text',async()=>{
 const c=context(),ref=await input(c,'group,number,date,note\nb,9007199254740993,2024-02-29,A\na,10,2024-01-01,B\nb,9007199254740992,2024-03-01,C\na,10,2024-01-01,D\na,02,2024-01-02,E\n');
 const result=await run(c,'sort',[ref],{header:'yes',sortKeys:JSON.stringify([{column:'#0',type:'text',direction:'asc'},{column:'#1',type:'number',direction:'asc'}])}),rows=parse(await c.files.read(result.outputs[0]!));
 expect(rows.map(row=>row[3])).toEqual(['note','E','B','D','C','A']);expect(rows[1]![1]).toBe('02');
 const dates=await run(c,'sort',[ref],sorted('#2','date','desc'));expect(parse(await c.files.read(dates.outputs[0]!))[1]![3]).toBe('C');
 const repeat=await run(c,'sort',result.outputs,{...sorted('#0')});expect(parse(await c.files.read(repeat.outputs[0]!))).toEqual(rows);
 expect(compareValue('-99999999999999999.01','-99999999999999999.00','number')).toBeLessThan(0);
 expect(compareValue('2024-02-30','2024-02-29','date')).toBeGreaterThan(0);
});
it('detects numeric data without headings and permits overriding all-text heading suggestions',async()=>{
 const c=context(),ref=await input(c,'2\tB\n1\tA\n','text/tab-separated-values');const result=await run(c,'sort',[ref],{...sorted('#0','number'),header:'auto'});expect(parse(await c.files.read(result.outputs[0]!))).toEqual([['Column 1','Column 2'],['1','A'],['2','B']]);
 const text=await input(c,'Zulu\nAlpha\n');const no=await run(c,'sort',[text],{...sorted(),header:'no'});expect(parse(await c.files.read(no.outputs[0]!))).toEqual([['Column 1'],['Alpha'],['Zulu']]);
});
it('filters with AND, keeps/drop/reorders columns and replaces literal text after row selection',async()=>{
 const c=context(),ref=await input(c,'id,name,score,empty\n001,Ada Ada,10,\n002,Bo,2,x\n003,Ada,20,\n004,Ada,no,\n');
 const result=await run(c,'filter',[ref],{header:'yes',columns:'["#1","#0"]',filters:JSON.stringify([{column:'#1',op:'contains',value:'Ada'},{column:'#2',op:'gte',value:'10'},{column:'#3',op:'empty',value:''}]),replaceColumn:'#1',find:'Ada',replacement:'=SUM(1,2)'});
 expect(parse(await c.files.read(result.outputs[0]!))).toEqual([['name','id'],["'=SUM(1,2) =SUM(1,2)",'001'],["'=SUM(1,2)",'003']]);
 const dropped=await run(c,'filter',[ref],{header:'yes',columnMode:'drop',columns:'["#1","#3"]',filters:JSON.stringify([{column:'#0',op:'equals',value:'002'}])});expect(parse(await c.files.read(dropped.outputs[0]!))).toEqual([['id','score'],['002','2']]);
 for(const [op,value,count] of [['gt','2',2],['lte','10',2],['lt','10',1],['not-empty','',4]] as const){const r=await run(c,'filter',[ref],{header:'yes',filters:JSON.stringify([{column:'#2',op,value}])});expect(parse(await c.files.read(r.outputs[0]!))).toHaveLength(count+1);}
});
it('compares by key regardless of order and reports added, removed and changed cells in CSV and Excel',async()=>{
 const c=context(),left=await input(c,'id,name,note\n001,Ada,old\n002,Bo,same\n003,Cy,gone\n'),right=await input(c,'id,name,note\n004,Di,new\n002,Bo,same\n001,Ada,updated\n');
 for(const reportFormat of ['csv','xlsx']){
 const result=await run(c,'compare',[left,right],{header:'yes',key:'#0',rightKey:'#0',reportFormat});expect(result.summary).toMatchObject({added:1,removed:1,changed:1,unchanged:1,preview:{preview:expect.arrayContaining([['Changed','001','note','old','updated']])}});
 if(reportFormat==='csv')expect(parse(await c.files.read(result.outputs[0]!))).toContainEqual(['Changed','001','note','old','updated']);
 else{const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await c.files.read(result.outputs[0]!)) as any);expect(book.worksheets[0]!.getRow(2).values).toEqual([undefined,'Changed','001','note','old','updated']);expect(book.worksheets[0]!.getRow(2).getCell(2).type).toBe(ExcelJS.ValueType.String);}
 }
 const same=await run(c,'compare',[left,await input(c,'id,name,note\n001,Ada,old\n002,Bo,same\n003,Cy,gone\n')],{header:'yes',key:'#0',rightKey:'#0'});expect(same.summary).toMatchObject({added:0,removed:0,changed:0,unchanged:3});
 const reversed=await run(c,'compare',[right,left],{header:'yes',key:'#0',rightKey:'#0'});expect(reversed.summary).toMatchObject({added:1,removed:1,changed:1});expect((reversed.summary as any).preview.preview).toContainEqual(['Changed','001','note','updated','old']);
});
it('supports position comparison and rejects duplicate keys and mismatching columns',async()=>{
 const c=context(),left=await input(c,'id,value\nx,one\nx,two\n'),right=await input(c,'id,value\nx,changed\n');
 await expect(run(c,'compare',[left,right],{header:'yes',key:'#0',rightKey:'#0'})).rejects.toMatchObject({code:'duplicate-key'});
 const result=await run(c,'compare',[left,right],{header:'yes',matchBy:'position'});expect(result.summary).toMatchObject({changed:1,removed:1});
 await expect(run(c,'compare',[left,await input(c,'id,other\nx,1\n')],{key:'#0',rightKey:'#0'})).rejects.toMatchObject({code:'column-mismatch'});
});
it('joins exact text keys, chooses first source duplicate, retains left duplicates and reports unmatched keys',async()=>{
 const c=context(),left=await input(c,'id,name\n002,Bo\n001,Ada\n001,Another\n003,Cy\n'),right=await input(c,'code,city\n001,First\n001,Second\n2,No leading zero\n004,Unused\n');
 const result=await run(c,'join',[left,right],{header:'yes',key:'#0',rightKey:'#0',joinColumns:'["#1"]'});expect(result.summary).toMatchObject({rows:4,unmatchedLeft:2,unmatchedRight:2,duplicateLeft:1,duplicateRight:1});
 const zip=unzipSync(await c.files.read(result.outputs[0]!));expect(parse(zip['joined.csv']!)).toEqual([['id','name','city'],['001','Ada','First'],['001','Another','First'],['002','Bo',''],['003','Cy','']]);const audit=parse(zip['keys.csv']!);expect(audit).toContainEqual(['Duplicate key','Second','001','2']);expect(audit).toContainEqual(['Duplicate key','First','001','2']);expect(audit).toContainEqual(['Unmatched key','Second','2','1']);
});
it('keeps exact text in both join CSVs, including fields that need quoting', async () => {
  const c = context();
  const left = await input(c, 'id,note\n+86 138 0013 8000,"=Tea, ""Cedar"""\n');
  const right = await input(c, 'id,value\n@home,Home\n');
  const options = { header: 'yes', key: '#0', rightKey: '#0' };

  for (const keepText of [false, true]) {
    const result = await run(c, 'join', [left, right], { ...options, keepText });
    const zip = unzipSync(await c.files.read(result.outputs[0]!));
    const prefix = keepText ? '' : "'";
    expect(parse(zip['joined.csv']!)[1]).toEqual([
      prefix + '+86 138 0013 8000', prefix + '=Tea, "Cedar"', '', '',
    ]);
    expect(parse(zip['keys.csv']!)).toContainEqual(['Unmatched key', 'Second', prefix + '@home', '1']);
  }
});
it.each(['sort','filter','compare','join'])('opens independently constructed Excel for %s, and delimited batches produce valid ZIPs',async mode=>{
 const c=context(),book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Input');sheet.addRows([['id','name'],['002','Bo'],['001','Ada']]);const ref=await c.files.write(new Uint8Array(await book.xlsx.writeBuffer()),{type:XLSX,name:'input.xlsx'});
 const params=mode==='sort'?sorted('#0'):mode==='filter'?{header:'yes',columns:'["#1"]'}:{header:'yes',key:'#0',rightKey:'#0'};
 const result=await run(c,mode,mode==='compare'||mode==='join'?[ref,{...ref,id:(await c.files.write(new Uint8Array(await book.xlsx.writeBuffer()),{type:XLSX,name:'other.xlsx'})).id}]:[ref],params);expect(result.outputs).toHaveLength(1);
 if(mode==='sort'||mode==='filter'){expect(parse(await c.files.read(result.outputs[0]!))).toContainEqual(mode==='sort'?['001','Ada']:['Ada']);const batch=await run(c,mode,[ref,await input(c,'id\tname\n003\tCy\n','text/tab-separated-values')],params);expect(Object.keys(unzipSync(await c.files.read(batch.outputs[0]!)))).toHaveLength(2);}
});
it.each(['sort','filter','compare','join'])('handles empty data rows and rejects empty, malformed and hostile options for %s',async mode=>{
 const c=context(),header=await input(c,'id,value\n'),params=mode==='sort'?sorted():mode==='filter'?{header:'yes'}:{header:'yes',key:'#0',rightKey:'#0'};
 const inputs=mode==='compare'||mode==='join'?[header,await input(c,'id,value\n')]:[header];const result=await run(c,mode,inputs,params);expect(result.outputs).toHaveLength(1);
 for(const body of ['', 'id,value\n1,2,3\n','id,value\n1,"open']){const bad=await input(c,body);await expect(run(c,mode,mode==='compare'||mode==='join'?[bad,header]:[bad],params)).rejects.toHaveProperty('code');}
 await expect(run(c,mode,inputs,{...params,unknown:'evil'})).rejects.toMatchObject({code:'invalid-options'});
});
it('uses external sorted runs for a large file, preserves stable ties, and removes temporary data',async()=>{
 await mkdir('.wave-c-tmp',{recursive:true});const directory=await mkdtemp(join('.wave-c-tmp','table-'));
 try{const c=context(),disk=new DiskFiles(directory);c.files=disk;const rows=Array.from({length:15000},(_,i)=>`${(i%17).toString().padStart(2,'0')},${i},${'x'.repeat(600)}`),ref=await input(c,'key,order,pad\n'+rows.join('\n')+'\n');
 const result=await run(c,'sort',[ref],sorted()),wholeReads=disk.wholeReads;expect(wholeReads).toBe(0);expect(disk.maxRead).toBeLessThanOrEqual(65536);expect(disk.refs.size).toBe(2);const parsed=parse(await disk.read(result.outputs[0]!));expect(parsed).toHaveLength(15001);const same=parsed.slice(1).filter(row=>row[0]==='00').map(row=>Number(row[1]));expect(same).toEqual([...same].sort((a,b)=>a-b));
 }finally{await rm(directory,{recursive:true,force:true});}
},15000);
it('cancels transformations and removes unfinished outputs',async()=>{
 const c=context(),ref=await input(c,'id,value\n1,a\n'),remove=vi.spyOn(c.files,'remove');(c.signal as {aborted:boolean}).aborted=true;await expect(run(c,'sort',[ref],sorted())).rejects.toMatchObject({code:'cancelled'});expect(await c.files.read(ref)).toBeDefined();expect(remove).not.toHaveBeenCalledWith(ref.id);
});
it('rejects replacement expansion before allocating an oversized output cell',async()=>{
 const c=context(),ref=await input(c,'id,value\n1,'+'a'.repeat(10000)+'\n');await expect(run(c,'filter',[ref],{header:'yes',replaceColumn:'#1',find:'a',replacement:'b'.repeat(10000)})).rejects.toMatchObject({code:'row-limit'});
});
