import type { EngineContext, JsonValue, OperationHandler, ToolEngine } from '@repo/core/contract';
import { manifest } from '../manifest.js';
import { Archive, artifactChunks, check, Sink } from './io.js';
import { CSV, inspectTables, openTables, pickTables, selection, type Params, type Table, XLSX, validColumns } from './tables.js';
import { TextWriter, writeWorkbook } from './outputs.js';
import {transform,transformModes} from './transform.js';
export { setExcelUrl } from './tables.js';
const u=manifest.content.en.ui;
function columnsFor(table:Table,params:Params){const selected=selection(params.columns);if(!selected.length)return table.columns.map((_,i)=>i);const indices=selected.map(name=>/^#\d+$/.test(name)?Number(name.slice(1)):table.columns.indexOf(name));if(indices.some(n=>n<0||n>=table.columns.length)||new Set(indices).size!==indices.length)throw {code:'invalid-options'};return indices;}
function sameColumns(tables:Table[]){const expected=tables[0]!.columns;for(const table of tables.slice(1))if(JSON.stringify(table.columns)!==JSON.stringify(expected))throw {code:'column-mismatch',detail:{table:`${table.file} / ${table.name}`,expected,found:table.columns}};}
async function csvWriter(ctx:EngineContext,owned:Set<string>,name=u.csvName!){const sink=await new Sink(ctx,{name,type:CSV},owned).open();return new TextWriter(sink);}
async function tableCsv(ctx:EngineContext,table:Table,owned:Set<string>,name?:string){const writer=await csvWriter(ctx,owned,name);await writer.row(table.columns);let rows=0;for await(const row of table.rows()){await writer.row(row);rows++;}return {ref:await writer.finish(),rows};}
async function execute(mode:string,inputs:Parameters<OperationHandler>[0]['inputs'],params:Params,ctx:EngineContext,owned:Set<string>){
  if(transformModes.includes(mode))return transform(mode,inputs,params,ctx,owned);
  const tables=pickTables(await openTables(ctx,inputs,params),params);
  if(mode==='inspect')return {outputs:[],summary:{tables:await inspectTables(tables,params.previewOnly===true)}};
  if(mode==='csv-xlsx'){
    const result=await writeWorkbook(ctx,tables,params,owned);return {outputs:[result.ref],summary:{rows:result.rows,columns:tables[0]!.columns.length,sheets:result.sheets}};
  }
  if(mode==='combine'){
    if(tables.length<2||tables.length>50)throw {code:'invalid-options'};
    // Match columns by heading: a different order is reordered, a heading only some tables have gets blank cells elsewhere.
    const identical=tables.every(table=>JSON.stringify(table.columns)===JSON.stringify(tables[0]!.columns));
    if(!identical&&tables.some(table=>new Set(table.columns).size!==table.columns.length))sameColumns(tables);
    const columns=identical?tables[0]!.columns:[...new Set(tables.flatMap(table=>table.columns))];if(columns.length>manifest.freeLimits.columns!)throw {code:'column-limit'};
    const writer=await csvWriter(ctx,owned);await writer.row(columns);let rows=0,reordered=0;
    for(const table of tables){
      const map=identical?undefined:columns.map(name=>table.columns.indexOf(name));if(map&&map.some((from,to)=>from!==to&&from>=0))reordered++;
      for await(const row of table.rows()){await writer.row(map?map.map(from=>from<0?'':row[from]??''):row);rows++;}
    }
    return {outputs:[await writer.finish()],summary:{rows,columns:columns.length,reordered,addedColumns:columns.length-tables[0]!.columns.length}};
  }
  if(mode==='xlsx-csv'){
    if(tables.length===1){const result=await tableCsv(ctx,tables[0]!,owned);return {outputs:[result.ref],summary:{rows:result.rows,columns:tables[0]!.columns.length,files:1}};}
    const archive=await new Archive(ctx,u.zipName!,'application/zip',owned).open();let rows=0;
    try{
      for(let index=0;index<tables.length;index++){const result=await tableCsv(ctx,tables[index]!,owned,`${u.sheetName}-${index+1}.csv`);rows+=result.rows;await archive.entry(result.ref.name,artifactChunks(ctx,result.ref));await ctx.files.remove(result.ref.id);owned.delete(result.ref.id);}
      return {outputs:[await archive.finish()],summary:{rows,columns:tables[0]!.columns.length,files:tables.length}};
    }catch(error){archive.stop();throw error;}
  }
  if(tables.length!==1)throw {code:'invalid-options'};const table=tables[0]!;
  if(mode==='csv-json'){
    validColumns(table.columns,true);
    const sink=await new Sink(ctx,{name:u.jsonName!,type:'application/json'},owned).open(),writer=new TextWriter(sink);await writer.text('[');let rows=0;
    for await(const row of table.rows()){const object=Object.fromEntries(table.columns.map((name,index)=>[name,row[index]]));await writer.text((rows?',\n':'')+JSON.stringify(object));rows++;}
    await writer.text(']\n');return {outputs:[await writer.finish()],summary:{rows,columns:table.columns.length}};
  }
  if(mode==='json-csv'||mode==='table-csv'){const result=await tableCsv(ctx,table,owned);return {outputs:[result.ref],summary:{rows:result.rows,columns:table.columns.length}};}
  if(mode==='clean'){
    const indices=columnsFor(table,params),writer=await csvWriter(ctx,owned),seen=new Set<string>();await writer.row(indices.map(i=>table.columns[i]!));let trimmed=0,empty=0,duplicates=0,rows=0;
    for await(const source of table.rows()){
      const row=params.trim===false?source:source.map(value=>value.trim());if(JSON.stringify(row)!==JSON.stringify(source))trimmed++;
      if(params.empty!==false&&row.every(value=>value==='')){empty++;continue;}
      if(params.duplicates!==false){const key=JSON.stringify(row);if(seen.has(key)){duplicates++;continue;}if(seen.size>=manifest.freeLimits.duplicateRows!)throw {code:'duplicate-limit'};seen.add(key);}
      await writer.row(indices.map(i=>row[i]!));rows++;
    }
    return {outputs:[await writer.finish()],summary:{rows,columns:indices.length,trimmed,empty,duplicates}};
  }
  if(mode==='split'){
    const every=Number(params.every??10000),byValue=params.splitMode==='value',column=String(params.column??''),col=/^#\d+$/.test(column)?Number(column.slice(1)):table.columns.indexOf(column);
    if(!Number.isInteger(every)||every<1||every>1_048_575||byValue&&(col<0||col>=table.columns.length))throw {code:'invalid-options'};
    const groups=new Map<string,TextWriter>();let rows=0;
    for await(const row of table.rows()){
      const key=byValue?row[col]!:String(Math.floor(rows/every));let writer=groups.get(key);
      if(!writer){if(groups.size>=manifest.freeLimits.splitFiles!)throw {code:'group-limit'};writer=await csvWriter(ctx,owned,`${u.partName}-${groups.size+1}.csv`);await writer.row(table.columns);groups.set(key,writer);}
      await writer.row(row);rows++;
    }
    if(!groups.size){const writer=await csvWriter(ctx,owned,`${u.partName}-1.csv`);await writer.row(table.columns);groups.set('',writer);}
    const archive=await new Archive(ctx,u.zipName!,'application/zip',owned).open();
    try{for(const writer of groups.values()){const ref=await writer.finish();await archive.entry(ref.name,artifactChunks(ctx,ref));await ctx.files.remove(ref.id);owned.delete(ref.id);}return {outputs:[await archive.finish()],summary:{rows,columns:table.columns.length,files:groups.size}};}
    catch(error){archive.stop();throw error;}
  }
  throw {code:'unknown-operation'};
}
const handler=(mode:string):OperationHandler=>async(request,ctx)=>{
  check(ctx);const spec=manifest.operations.find(op=>op.id===mode)!;
  for(const [key,value] of Object.entries(request.params)){
    const rule=spec.params[key];if(!rule)throw {code:'invalid-options'};
    const valid=rule.type==='enum'?typeof value==='string'&&rule.values.includes(value):rule.type==='boolean'?typeof value==='boolean':rule.type==='number'?typeof value==='number'&&Number.isFinite(value)&&value>=rule.min&&value<=rule.max:typeof value==='string'&&value.length<=rule.maxLength;
    if(!valid)throw {code:'invalid-options'};
  }
  const max=mode==='compare'||mode==='join'?2:mode==='csv-xlsx'?20:mode==='combine'||mode==='inspect'||mode==='sort'||mode==='filter'?50:1;
  if(!request.inputs.length||request.inputs.length>max)throw {code:'too-many-files'};
  if(request.inputs.some(ref=>ref.bytes>manifest.accepts.maxBytes))throw {code:'file-too-large'};
  if(request.inputs.some(ref=>!spec.input.includes(ref.type)))throw {code:'invalid-table'};
  const owned=new Set<string>();
  try{
    const result=await execute(mode,request.inputs,request.params,ctx,owned);check(ctx);
    for(const ref of result.outputs)owned.delete(ref.id);
    return result as {outputs:typeof result.outputs;summary:JsonValue};
  }finally{for(const id of owned)await ctx.files.remove(id);}
};
export const engine:ToolEngine={operations:Object.fromEntries(manifest.operations.map(op=>[op.id,handler(op.id)]))};
