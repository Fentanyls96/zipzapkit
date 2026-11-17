import type { EngineContext } from '@repo/core/contract';
import Papa from 'papaparse';
import { unzipSync } from 'fflate';
import { Archive, CHUNK, one, Sink } from './io.js';
import { excel, type Params, type Table, XLSX } from './tables.js';
import { manifest } from '../manifest.js';
/** A signed plain number (-3, +1.5, -1,200.50, -1e3, -4%) is data, not a formula: leave it as typed. */
const plainNumber=/^[+-]?(?=\.?\d)(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:[eE][+-]?\d+)?%?$/;
export function safeCsv(value:string){return /^[=+\-@\t\r]/.test(value)&&!(/\d/.test(value)&&plainNumber.test(value))?"'"+value:value;}
export function csvLine(row:string[]){return Papa.unparse([row.map(safeCsv)],{delimiter:',',newline:'\r\n'})+'\r\n';}
export class TextWriter {
  private buffer='';
  constructor(private sink:Sink){}
  async text(value:string){this.buffer+=value;if(this.buffer.length>=CHUNK)await this.flush();}
  async row(row:string[]){await this.text(csvLine(row));}
  async flush(){if(this.buffer){const text=this.buffer;this.buffer='';await this.sink.text(text);}}
  async finish(){await this.flush();return this.sink.finish();}
}
export function xml(value:string){
  return value.replace(/_x[\da-f]{4}_/gi,match=>'_x005F_'+match.slice(1)).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,c=>`_x${c.charCodeAt(0).toString(16).padStart(4,'0')}_`).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
export function columnName(index:number){let value=index+1,name='';while(value){value--;name=String.fromCharCode(65+value%26)+name;value=Math.floor(value/26);}return name;}
function cell(value:string,index:number,row:number,detect:boolean){
  const ref=`${columnName(index)}${row}`;
  if(value.length>32_767)throw {code:'cell-limit',detail:{row,column:index+1}};
  if(detect){
    if(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)&&value.replace(/\D/g,'').length<=15&&Number.isFinite(Number(value)))return `<c r="${ref}"><v>${Number(value)}</v></c>`;
    if(/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value)return `<c r="${ref}" s="1"><v>${Date.parse(value+'T00:00:00Z')/86400000+25569}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}
export const EXCEL_DATA_ROWS=1_048_575;
export function sheetParts(rows:number,rowsPerSheet=EXCEL_DATA_ROWS){return Math.max(1,Math.ceil(rows/rowsPerSheet));}
export async function writeWorkbook(ctx:EngineContext,tables:Table[],params:Params,owned:Set<string>,rowsPerSheet=EXCEL_DATA_ROWS){
  const Excel=await excel(),book=new Excel.Workbook(),counts:number[]=[],names=new Set<string>();let sheets=0;
  for(const table of tables){let n=0;for await(const _ of table.rows())n++;counts.push(n);
    for(let part=0;part<sheetParts(n,rowsPerSheet);part++){
      if(++sheets>manifest.freeLimits.splitFiles!)throw {code:'group-limit'};
      const base=table.name.replace(/\.[^.]+$/,'').replace(/[\[\]*?:/\\]/g,' ').replace(/^'+|'+$/g,'').trim()||manifest.content.en.ui.sheetFallback!;
      let suffix=part?` ${part+1}`:'',name=base.slice(0,31-suffix.length)+suffix,duplicate=1;
      while(names.has(name.toLowerCase())){suffix=` ${++duplicate}`;name=base.slice(0,31-suffix.length)+suffix;}
      names.add(name.toLowerCase());const sheet=book.addWorksheet(name);
      // ExcelJS owns the workbook package and date style; only sheet rows stream.
      (sheet.getRow(1).getCell(1) as {numFmt?:string}).numFmt='yyyy-mm-dd';
    }
  }
  const template=unzipSync(new Uint8Array(await book.xlsx.writeBuffer())),archive=await new Archive(ctx,manifest.content.en.ui.xlsxName!,XLSX,owned).open();
  try{
    for(const [name,data] of Object.entries(template))if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(name))await archive.entry(name,one(data));
    let sheetIndex=0;
    for(let index=0;index<tables.length;index++){
      const table=tables[index]!,iterator=table.rows();let consumed=0;
      for(let part=0;part<sheetParts(counts[index]!,rowsPerSheet);part++){
        const take=Math.min(rowsPerSheet,counts[index]!-consumed);
        async function* worksheet(){
          const encode=new TextEncoder();let buffer='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
          const rowXml=(row:string[],n:number,detect:boolean)=>`<row r="${n}">${row.map((value,col)=>cell(value,col,n,detect)).join('')}</row>`;
          buffer+=rowXml(table.columns,1,false);
          for(let n=0;n<take;n++){
            const row=await iterator.next();if(row.done)throw {code:'invalid-table'};
            buffer+=rowXml(row.value,n+2,params.detectTypes===true);consumed++;
            if(buffer.length>=CHUNK){yield encode.encode(buffer);buffer='';}
          }
          yield encode.encode(buffer+'</sheetData></worksheet>');
        }
        await archive.entry(`xl/worksheets/sheet${++sheetIndex}.xml`,worksheet());
      }
      await iterator.return(undefined);
    }
    return {ref:await archive.finish(),rows:counts.reduce((a,b)=>a+b,0),sheets};
  }catch(error){archive.stop();throw error;}
}
