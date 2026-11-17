import Papa from 'papaparse';
import { address, inlineEscapes } from './xlsx-text.js';
import type { ArtifactRef, EngineContext, JsonValue } from '@repo/core/contract';
import { manifest } from '../manifest.js';
import { check, range, textChunks } from './io.js';
export const XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',CSV='text/csv',TSV='text/tab-separated-values';
export type Params=Record<string,JsonValue>;
export interface Detection {encoding:string;encodingSource:string;delimiter:string;delimiterUncertain:boolean;quote:string;lineEnding:string;bom:boolean}
export interface Table {id:string;file:string;name:string;columns:string[];detection:Detection|null;rows:()=>AsyncGenerator<string[]>}
export interface ExcelCell {value:unknown;text:string}
export interface ExcelSheet {id:number;name:string;rowCount:number;columnCount:number;getRow(n:number):{values:unknown[];getCell(n:number):ExcelCell};addRow(values:unknown[]):unknown}
export interface ExcelBook {worksheets:ExcelSheet[];addWorksheet(name:string):ExcelSheet;xlsx:{load(data:Uint8Array):Promise<unknown>;writeBuffer():Promise<Uint8Array>}}
export interface Excel {Workbook:new()=>ExcelBook}
let excelUrl:string|undefined;
export function setExcelUrl(url:string){excelUrl=url;}
export async function excel():Promise<Excel>{const moduleUrl=excelUrl??'exceljs/dist/exceljs.min.js';return (await import(/* @vite-ignore */ moduleUrl)).default as Excel;}
export function validColumns(columns:string[],unique=false){if(columns.length>manifest.freeLimits.columns!)throw {code:'column-limit'};if(unique&&(!columns.length||columns.some(key=>!key.trim())||new Set(columns).size!==columns.length))throw {code:'invalid-columns'};}
export async function detect(ctx:EngineContext,ref:ArtifactRef,params:Params):Promise<Detection>{
  const bytes=await range(ctx,ref,0,65_536),bom=bytes[0]===239&&bytes[1]===187&&bytes[2]===191;
  let encoding='utf-8',encodingSource='detected';
  if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le';else if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be';
  else if(!bom){let even=0,odd=0;for(let i=0;i<Math.min(bytes.length,1024);i++)if(bytes[i]===0){if(i%2)odd++;else even++;}
    if(odd>=2&&odd>Math.min(bytes.length,1024)/6&&odd>even*3){encoding='utf-16le';encodingSource='suggested';}else if(even>=2&&even>Math.min(bytes.length,1024)/6&&even>odd*3){encoding='utf-16be';encodingSource='suggested';}
    else try{new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:true});}catch{encoding='windows-1252';encodingSource='suggested';}
  }
  if(params.encoding && params.encoding!=='auto'){encoding=String(params.encoding);encodingSource='override';}
  const sample=new TextDecoder(encoding).decode(bytes),lines=sample.match(/\r\n|\r|\n/g)??[];
  const endings=new Set(lines);const lineEnding=endings.size>1?'mixed':lines[0]==='\r\n'?'CRLF':lines[0]==='\r'?'CR':lines[0]==='\n'?'LF':'none';
  const quote=params.quote && params.quote!=='auto'?String(params.quote):/(?:^|[,;\t|\r\n])"/.test(sample)?'"':/(?:^|[,;\t|\r\n])'/.test(sample)?"'":'"';
  const firstLines=sample.slice(0,sample.lastIndexOf('\n')>0?sample.lastIndexOf('\n'):undefined);
  let delimiter=params.delimiter && params.delimiter!=='auto'?String(params.delimiter):'';
  let delimiterUncertain=false;
  if(!delimiter){
    const candidates=[',','\t',';','|'].map(value=>{const result=Papa.parse(firstLines,{delimiter:value,quoteChar:quote,preview:20,skipEmptyLines:true});const sizes=result.data.map(row=>row.length);const first=sizes[0]??1;return {value,score:first>1?sizes.filter(n=>n===first).length*100+first:0};}).sort((a,b)=>b.score-a.score);
    delimiter=candidates[0]!.score?candidates[0]!.value:ref.type===TSV?'\t':',';delimiterUncertain=!candidates[0]!.score||candidates[0]!.score===candidates[1]!.score;
  }
  return {encoding,encodingSource,delimiter,delimiterUncertain,quote:sample.includes(quote)?quote:'none',lineEnding,bom};
}
/** Complete records only reach PapaParse; a record may cross any chunk boundary. */
export async function* csvRows(ctx:EngineContext,ref:ArtifactRef,detection:Detection){
  const quote=detection.quote==='none'?'"':detection.quote;let quoted=false,fieldStart=true,afterQuote=false,skipLF=false,carry='';let row=0;
  for await(const chunk of textChunks(ctx,ref,detection.encoding)){
    let start=0;
    for(let i=0;i<chunk.length;i++){
      const char=chunk[i]!;
      if(skipLF){skipLF=false;if(char==='\n'){start=i+1;continue;}}
      if(char===quote && (quoted||fieldStart||afterQuote)){quoted=!quoted;afterQuote=!quoted;fieldStart=false;}
      else if(char===detection.delimiter&&!quoted){fieldStart=true;afterQuote=false;}
      else if((char==='\r'||char==='\n')&&!quoted){
        const record=carry+chunk.slice(start,i);carry='';start=i+1;skipLF=char==='\r';fieldStart=true;
        const result=Papa.parse(record,{delimiter:detection.delimiter,quoteChar:quote,skipEmptyLines:false});
        if(result.errors.length)throw {code:'invalid-table',detail:{row:row+1}};
        row++;yield result.data[0]??[''];
      }else {fieldStart=false;afterQuote=false;}
      if(carry.length+i-start>manifest.freeLimits.rowChars!)throw {code:'row-limit',detail:{row:row+1}};
    }
    carry+=chunk.slice(start);if(carry.length>manifest.freeLimits.rowChars!)throw {code:'row-limit',detail:{row:row+1}};
  }
  if(carry.length){const result=Papa.parse(carry,{delimiter:detection.delimiter,quoteChar:quote});if(result.errors.length||quoted)throw {code:'invalid-table',detail:{row:row+1}};yield result.data[0]??[''];}
}
function flatten(value:unknown,prefix:string[]=[],result:Record<string,string>=Object.create(null)):Record<string,string>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw {code:'invalid-json'};
  for(const [key,item] of Object.entries(value)){
    const path=[...prefix,key],name=path.join('.');
    if(item!==null&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length){flatten(item,path,result);}
    else{if(Object.hasOwn(result,name))throw {code:'flatten-collision'};result[name]=item===null?'':typeof item==='string'?item:JSON.stringify(item);}
  }
  return result;
}
/** Array objects and NDJSON are framed incrementally, without JSON.parse(file). */
export async function* jsonObjects(ctx:EngineContext,ref:ArtifactRef,encoding:string){
  let array:boolean|undefined,depth=0,string=false,escape=false,record='',ended=false,afterValue=false,comma=false,seen=false;
  for await(const chunk of textChunks(ctx,ref,encoding))for(const char of chunk){
    if(array===undefined){if(/\s/.test(char))continue;array=char==='[';if(array)continue;}
    if(ended){if(!/\s/.test(char))throw {code:'invalid-json'};continue;}
    if(!record){
      if(/\s/.test(char)){if(!array&&afterValue)afterValue=false;continue;}
      if(array&&char===']'){if(comma)throw {code:'invalid-json'};ended=true;continue;}
      if(array&&char===','&&afterValue){afterValue=false;comma=true;continue;}
      if(afterValue||char!=='{')throw {code:'invalid-json'};
      depth=1;record='{';string=false;escape=false;comma=false;continue;
    }
    record+=char;
    if(record.length>manifest.freeLimits.rowChars!)throw {code:'row-limit'};
    if(string){if(escape)escape=false;else if(char==='\\')escape=true;else if(char==='"')string=false;}
    else if(char==='"')string=true;else if(char==='{'||char==='[')depth++;else if(char==='}'||char===']')depth--;
    if(depth===0){let parsed:unknown;try{parsed=JSON.parse(record);}catch{throw {code:'invalid-json'};}yield flatten(parsed);record='';afterValue=true;seen=true;}
  }
  if(record||array===undefined||array&&!ended||!array&&!seen)throw {code:'invalid-json'};
}
function cellText(value:unknown,inline=false):string{
  if(value===null||value===undefined)return '';
  if(value instanceof Date)return value.toISOString();
  if(typeof value==='object'){
    const cell=value as {formula?:string;sharedFormula?:string;result?:unknown;richText?:{text:string}[];text?:string;error?:string};
    if(cell.formula!==undefined||cell.sharedFormula!==undefined){if(cell.result===undefined)throw {code:'formula-result-missing'};return cellText(cell.result,inline);}
    if(cell.richText)return cellText(cell.richText.map(part=>part.text).join(''),inline);if(cell.text!==undefined)return cellText(cell.text,inline);if(cell.error)return cell.error;
    return JSON.stringify(value);
  }
  // ExcelJS leaves OOXML character escapes in text cells unchanged. Decode once,
  // so _x005F_x0041_ remains the literal _x0041_ rather than becoming A.
  return inline?String(value).replace(/_x([\da-f]{4})_/gi,(_match,hex:string)=>String.fromCharCode(parseInt(hex,16))):String(value);
}
export function selection(value:JsonValue|undefined):string[]{if(value===undefined||value==='')return [];try{const keys=JSON.parse(String(value));if(!Array.isArray(keys)||!keys.every(key=>typeof key==='string'))throw 0;return keys;}catch{throw {code:'invalid-options'};}}
function headerPresent(first:string[],params:Params){
  if(params.header==='no')return false;if(params.header!=='auto')return true;
  return first.length>0&&first.every(value=>!!value.trim()&&typeOf(value)==='text')&&new Set(first).size===first.length;
}
export async function openTables(ctx:EngineContext,inputs:ArtifactRef[],params:Params):Promise<Table[]>{
  const tables:Table[]=[];
  for(const ref of inputs){check(ctx);
    if(ref.type===XLSX){
      if(ref.bytes>manifest.freeLimits.workbookBytes!)throw {code:'workbook-limit'};
      const Excel=await excel(),book=new Excel.Workbook();let escaped:Map<number,Set<string>>;
      try{const data=await ctx.files.read(ref);escaped=inlineEscapes(data);await book.xlsx.load(data);}catch{throw {code:'invalid-table'};}
      for(let index=0;index<book.worksheets.length;index++){
        const sheet=book.worksheets[index]!,inline=escaped.get(sheet.id);
        const text=(row:number,col:number)=>cellText(sheet.getRow(row).getCell(col).value,inline?.has(address(row,col)));
        const first=Array.from({length:sheet.columnCount},(_,col)=>text(1,col+1)),header=headerPresent(first,params),columns=header?first:first.map((_,i)=>manifest.content.en.ui.columnFallback!.replace('{n}',String(i+1)));validColumns(columns);
        tables.push({id:`${ref.id}:${index}`,file:ref.name,name:sheet.name,columns,detection:null,async *rows(){for(let n=header?2:1;n<=sheet.rowCount;n++){check(ctx);if(n%256===0){ctx.report({stage:'rows',done:n-1,total:sheet.rowCount-1});await new Promise<void>(resolve=>setTimeout(resolve,0));}yield columns.map((_,col)=>text(n,col+1));}}});
      }
    }else if(ref.type==='application/json'||ref.type==='application/x-ndjson'){
      const d=await detect(ctx,ref,params),columns:string[]=[];const keys=new Set<string>();
      let scanned=0;for await(const object of jsonObjects(ctx,ref,d.encoding)){for(const key of Object.keys(object)){if(!keys.has(key)){keys.add(key);columns.push(key);}if(columns.length>manifest.freeLimits.columns!)throw {code:'column-limit'};}if(params.previewOnly===true&&++scanned>=200)break;}
      validColumns(columns,true);
      tables.push({id:ref.id,file:ref.name,name:ref.name,columns,detection:d,async *rows(){for await(const object of jsonObjects(ctx,ref,d.encoding))yield columns.map(key=>object[key]??'');}});
    }else if(ref.type===CSV||ref.type===TSV){
      const d=await detect(ctx,ref,params),iterator=csvRows(ctx,ref,d),first=await iterator.next();await iterator.return(undefined);
      const firstRow=first.value??[];if(!firstRow.length)throw {code:'invalid-table'};const header=headerPresent(firstRow,params),columns=header?firstRow:firstRow.map((_,i)=>manifest.content.en.ui.columnFallback!.replace('{n}',String(i+1)));validColumns(columns);
      tables.push({id:ref.id,file:ref.name,name:ref.name,columns,detection:d,async *rows(){let n=0;for await(const row of csvRows(ctx,ref,d)){if(n++===0&&header)continue;
        // Blank records are rows too. Clean up can remove them explicitly.
        if(row.length===1&&row[0]===''&&columns.length>1){yield columns.map(()=>'');continue;}
        if(row.length!==columns.length)throw {code:'ragged-rows',detail:{row:n,table:ref.name,expected:columns.length,found:row.length}};yield row;
      }}});
    }else throw {code:'invalid-table'};
  }
  if(!tables.length)throw {code:'invalid-table'};
  return tables;
}
export function pickTables(tables:Table[],params:Params){const selected=selection(params.sheets);if(!selected.length)return tables;const picked=tables.filter(table=>selected.includes(table.id));if(picked.length!==selected.length)throw {code:'invalid-options'};return picked;}
export function typeOf(value:string){return value===''?'emptyType':/^(true|false)$/i.test(value)?'boolean':/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)?'number':/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)&&Number.isFinite(Date.parse(value))?'date':'text';}
export async function inspectTables(tables:Table[],previewOnly=false){
  const result=[],encoder=new TextEncoder(),decoder=new TextDecoder();
  for(const table of tables){let count=0;let shortened=false;const preview:string[][]=[],types=table.columns.map(()=>new Set<string>());
    for await(const row of table.rows()){count++;if(preview.length<Math.max(1,Math.min(200,Math.floor(20000/table.columns.length)))){// Copy sampled cells so short substrings cannot retain a large source record.
        preview.push(row.map(value=>{const long=value.length>512;if(long)shortened=true;return decoder.decode(encoder.encode(long?value.slice(0,512):value))+(long?'…':'');}));row.forEach((value,index)=>{if(value!=='')types[index]!.add(typeOf(value));});}if(previewOnly&&count>=200)break;}
    result.push({id:table.id,file:table.file,name:table.name,columns:table.columns,detection:table.detection,rows:count,partial:previewOnly&&count>=200,shortened,preview,types:types.map(values=>values.size>1?'mixedType':[...values][0]??'emptyType')});
  }
  return result;
}
