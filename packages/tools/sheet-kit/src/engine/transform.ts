import type {ArtifactRef,EngineContext,JsonValue,OperationResult} from '@repo/core/contract';
import {manifest} from '../manifest.js';
import {Archive,artifactChunks,check,Sink,textChunks} from './io.js';
import {openTables,pickTables,selection,type Params,type Table,CSV,XLSX,inspectTables} from './tables.js';
import {TextWriter,writeWorkbook} from './outputs.js';
export const transformModes=['sort','filter','compare','join'];
interface SortKey {column:string;type:'text'|'number'|'date'|'auto';direction:'asc'|'desc'}
interface Rule {column:string;op:string;value:string}
interface RecordRow {row:string[];order:number}
const fail=()=>{throw {code:'invalid-options'};};
function jsonArray(value:JsonValue|undefined){if(value===undefined||value==='')return [];try{const parsed=JSON.parse(String(value));if(!Array.isArray(parsed)||parsed.length>16384)fail();return parsed as unknown[];}catch{fail();return [];}}
export function columnIndex(table:Table,name:unknown){if(typeof name!=='string')return fail();const n=/^#\d+$/.test(name)?Number(name.slice(1)):table.columns.indexOf(name);if(!Number.isInteger(n)||n<0||n>=table.columns.length)fail();return n;}
function indices(table:Table,value:JsonValue|undefined){const names=selection(value);if(!names.length)return table.columns.map((_,i)=>i);const result=names.map(name=>columnIndex(table,name));if(new Set(result).size!==result.length)fail();return result;}
function numberParts(value:string){
  const match=/^([+-])?(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d*))?(?:[eE]([+-]?\d{1,4}))?$/.exec(value);
  if(!match||(match[2]===undefined&&!match[3]))return;
  let whole=(match[2]??'').replace(/,/g,''),fraction=match[3]??'';const shift=Number(match[4]??0);
  if(shift>0){const moved=fraction.padEnd(shift,'0');whole+=moved.slice(0,shift);fraction=moved.slice(shift);}
  else if(shift<0){const moved=whole.padStart(-shift,'0');fraction=moved.slice(moved.length+shift)+fraction;whole=moved.slice(0,moved.length+shift);}
  whole=whole.replace(/^0+/,'')||'0';fraction=fraction.replace(/0+$/,'');return {negative:match[1]==='-'&&(whole!=='0'||fraction!==''),whole,fraction};
}
/** Cells a number or date sort cannot read stay last in both directions. */
export function readable(value:string,type:string){return type==='number'?!!numberParts(value):type==='date'?date(value)!==undefined:true;}
function numeric(a:ReturnType<typeof numberParts>,b:ReturnType<typeof numberParts>){if(!a||!b)return 0;if(a.negative!==b.negative)return a.negative?-1:1;const result=a.whole.length-b.whole.length||lexical(a.whole,b.whole)||lexical(a.fraction.padEnd(Math.max(a.fraction.length,b.fraction.length),'0'),b.fraction.padEnd(Math.max(a.fraction.length,b.fraction.length),'0'));return a.negative?-result:result;}
function date(value:string){if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value))return;const n=Date.parse(value);if(!Number.isFinite(n))return;const day=value.slice(0,10);if(new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day)return;return n;}
function lexical(a:string,b:string){return a<b?-1:a>b?1:0;}
export function compareValue(a:string,b:string,type:string){
  if(type==='text')return lexical(a,b);
  const av=numberParts(a),bv=numberParts(b),ad=date(a),bd=date(b);
  if(type==='number')return av&&bv?numeric(av,bv):av?-1:bv?1:lexical(a,b);
  if(type==='date')return ad!==undefined&&bd!==undefined?ad-bd:ad!==undefined?-1:bd!==undefined?1:lexical(a,b);
  const ar=av?0:ad!==undefined?1:2,br=bv?0:bd!==undefined?1:2;
  return ar-br||(ar===0?numeric(av,bv):ar===1?ad!-bd!:lexical(a,b));
}
/** External merge sort: bounded runs and at most 32 open cursors, stable across runs. */
async function* sorted(table:Table,keys:SortKey[],ctx:EngineContext,owned:Set<string>):AsyncGenerator<string[]>{
  const cols=keys.map(key=>columnIndex(table,key.column));
  const compare=(a:RecordRow,b:RecordRow)=>{for(let i=0;i<keys.length;i++){const key=keys[i]!,ra=readable(a.row[cols[i]!]!,key.type),rb=readable(b.row[cols[i]!]!,key.type);if(ra!==rb)return ra?-1:1;const n=compareValue(a.row[cols[i]!]!,b.row[cols[i]!]!,key.type)*(key.direction==='desc'?-1:1);if(n)return n;}return a.order-b.order;};
  let runs:ArtifactRef[]=[],buffer:RecordRow[]=[],bytes=0,order=0;const temps=new Set<string>();
  const writer=async()=>new TextWriter(await new Sink(ctx,{name:'run.ndjson',type:'application/x-ndjson'},owned).open());
  async function flush(){buffer.sort(compare);const w=await writer();for(const row of buffer)await w.text(JSON.stringify(row)+'\n');const ref=await w.finish();temps.add(ref.id);runs.push(ref);buffer=[];bytes=0;}
  async function* read(ref:ArtifactRef){let carry='';for await(const text of textChunks(ctx,ref,'utf-8')){carry+=text;let at=0,end=0;while((end=carry.indexOf('\n',at))>=0){yield JSON.parse(carry.slice(at,end)) as RecordRow;at=end+1;}carry=carry.slice(at);}if(carry)throw {code:'invalid-table'};}
  async function* merge(group:ArtifactRef[]){const iterators=group.map(ref=>read(ref)),heads=await Promise.all(iterators.map(it=>it.next()));try{while(true){check(ctx);let best=-1;for(let i=0;i<heads.length;i++)if(!heads[i]!.done&&(best<0||compare(heads[i]!.value!,heads[best]!.value!)<0))best=i;if(best<0)return;yield heads[best]!.value!;heads[best]=await iterators[best]!.next();}}finally{await Promise.all(iterators.map(it=>it.return(undefined)));}}
  try{
    for await(const row of table.rows()){check(ctx);buffer.push({row,order:order++});bytes+=row.reduce((n,v)=>n+v.length*2+16,32);if(bytes>=4_000_000||buffer.length>=4096)await flush();}
    if(!runs.length){buffer.sort(compare);for(const record of buffer)yield record.row;return;}if(buffer.length)await flush();
    while(runs.length>32){const next:ArtifactRef[]=[];for(let at=0;at<runs.length;at+=32){const group=runs.slice(at,at+32),w=await writer();for await(const record of merge(group))await w.text(JSON.stringify(record)+'\n');const ref=await w.finish();temps.add(ref.id);next.push(ref);for(const old of group){await ctx.files.remove(old.id);owned.delete(old.id);temps.delete(old.id);}}runs=next;}
    for await(const record of merge(runs))yield record.row;
  }finally{for(const id of temps){await ctx.files.remove(id);owned.delete(id);}}
}
function sortKeys(table:Table,params:Params):SortKey[]{const values=jsonArray(params.sortKeys);if(!values.length)return fail();return values.map(value=>{if(!value||typeof value!=='object'||Array.isArray(value))return fail();const key=value as SortKey;columnIndex(table,key.column);if(!['text','number','date','auto'].includes(key.type)||!['asc','desc'].includes(key.direction))fail();return key;});}
function filterTable(table:Table,params:Params):Table{
  const drop=params.columnMode==='drop',picked=drop&&!selection(params.columns).length?[]:indices(table,params.columns),cols=drop?table.columns.map((_,i)=>i).filter(i=>!picked.includes(i)):picked;if(!cols.length)fail();
  const rules=jsonArray(params.filters).map(value=>{if(!value||typeof value!=='object')return fail();const rule=value as Rule,col=columnIndex(table,rule.column);if(!['contains','equals','empty','not-empty','gt','gte','lt','lte'].includes(rule.op)||typeof rule.value!=='string')fail();if(['gt','gte','lt','lte'].includes(rule.op)&&!numberParts(rule.value))fail();return {...rule,col};});
  const replace=params.find!==undefined&&params.find!=='';const replaceCol=replace?columnIndex(table,params.replaceColumn):-1;
  if(replace&&typeof params.replacement!=='string')fail();
  return {...table,columns:cols.map(i=>table.columns[i]!),async *rows(){for await(const source of table.rows()){
    const keep=rules.every(rule=>{const value=source[rule.col]!;if(rule.op==='contains')return value.includes(rule.value);if(rule.op==='equals')return value===rule.value;if(rule.op==='empty')return value==='';if(rule.op==='not-empty')return value!=='';const number=numberParts(value);if(!number)return false;const cmp=numeric(number,numberParts(rule.value));return rule.op==='gt'?cmp>0:rule.op==='gte'?cmp>=0:rule.op==='lt'?cmp<0:cmp<=0;});
    if(!keep)continue;const row=source.slice();if(replace){
      const value=row[replaceCol]!,find=String(params.find),replacement=String(params.replacement);let count=0,at=0;
      while((at=value.indexOf(find,at))>=0){count++;at+=find.length;}
      if(value.length+count*(replacement.length-find.length)>manifest.freeLimits.rowChars!)throw {code:'row-limit'};
      row[replaceCol]=value.split(find).join(replacement);
    }
    const result=cols.map(i=>row[i]!);if(result.reduce((n,v)=>n+v.length,0)>manifest.freeLimits.rowChars!)throw {code:'row-limit'};yield result;
  }}};
}
async function saveCsv(ctx:EngineContext,table:Table,owned:Set<string>,name:string){const w=new TextWriter(await new Sink(ctx,{name,type:CSV},owned).open());await w.row(table.columns);let rows=0;for await(const row of table.rows()){await w.row(row);rows++;}return {ref:await w.finish(),rows};}
function pair(tables:Table[],inputs:ArtifactRef[],params:Params){
  if(inputs.length!==2)fail();const left=tables.find(t=>t.id===params.leftTable)??tables.find(t=>t.id===inputs[0]!.id||t.id.startsWith(inputs[0]!.id+':')),right=tables.find(t=>t.id===params.rightTable)??tables.find(t=>t.id===inputs[1]!.id||t.id.startsWith(inputs[1]!.id+':'));
  if(!left||!right||left===right||!(left.id===inputs[0]!.id||left.id.startsWith(inputs[0]!.id+':'))||!(right.id===inputs[1]!.id||right.id.startsWith(inputs[1]!.id+':')))fail();return [left!,right!] as const;
}
async function* uniqueRows(rows:AsyncGenerator<string[]>,key:number){let previous:string|undefined;try{for await(const row of rows){if(row[key]===previous)throw {code:'duplicate-key'};previous=row[key];yield row;}}finally{await rows.return(undefined);}}
export async function transform(mode:string,inputs:ArtifactRef[],params:Params,ctx:EngineContext,owned:Set<string>):Promise<OperationResult>{
  const tables=await openTables(ctx,inputs,params),u=manifest.content.en.ui;
  if(mode==='sort'||mode==='filter'){
    const chosen=pickTables(tables,params),outputs:ArtifactRef[]=[];let rows=0;
    for(let index=0;index<chosen.length;index++){
      const table=chosen[index]!,keys=mode==='sort'?sortKeys(table,params):[];
      const resultTable=mode==='sort'?{...table,rows:()=>sorted(table,keys,ctx,owned)}:filterTable(table,params);
      const result=await saveCsv(ctx,resultTable,owned,`${index+1}-${u.csvName}`);outputs.push(result.ref);rows+=result.rows;
    }
    if(outputs.length===1)return {outputs,summary:{rows,columns:chosen[0]!.columns.length,files:1}};
    const archive=await new Archive(ctx,u.zipName!,'application/zip',owned).open();try{for(const ref of outputs){await archive.entry(ref.name,artifactChunks(ctx,ref));await ctx.files.remove(ref.id);owned.delete(ref.id);}return {outputs:[await archive.finish()],summary:{rows,files:outputs.length}};}finally{archive.stop();}
  }
  const [left,right]=pair(tables,inputs,params),position=mode==='compare'&&params.matchBy==='position';
  const lk=position?0:columnIndex(left,params.key),rk=position?0:columnIndex(right,params.rightKey??params.key);
  if(mode==='compare'){
    if(JSON.stringify(left.columns)!==JSON.stringify(right.columns))throw {code:'column-mismatch',detail:{table:right.name,expected:left.columns,found:right.columns}};
    const reportColumns=[u.reportStatus!,u.reportKey!,u.reportColumn!,u.reportBefore!,u.reportAfter!];let added=0,removed=0,changed=0,unchanged=0,reportRows=0;
    const leftRows=position?left.rows():uniqueRows(sorted(left,[{column:`#${lk}`,type:'text',direction:'asc'}],ctx,owned),lk),rightRows=position?right.rows():uniqueRows(sorted(right,[{column:`#${rk}`,type:'text',direction:'asc'}],ctx,owned),rk);
    const report:Table={...left,id:'comparison',name:u.compareName!,columns:reportColumns,async *rows(){let a=await leftRows.next(),b=await rightRows.next(),n=0;try{while(!a.done||!b.done){check(ctx);n++;const cmp=a.done?1:b.done?-1:position?0:lexical(a.value![lk]!,b.value![rk]!);const key=position?String(n):cmp<=0?a.value![lk]!:b.value![rk]!;
      if(cmp<0){removed++;for(let col=0;col<left.columns.length;col++){reportRows++;yield [u.removedStatus!,key,left.columns[col]!,a.value![col]!,''];}a=await leftRows.next();}
      else if(cmp>0){added++;for(let col=0;col<right.columns.length;col++){reportRows++;yield [u.addedStatus!,key,right.columns[col]!,'',b.value![col]!];}b=await rightRows.next();}
      else {let differs=false;for(let col=0;col<left.columns.length;col++)if(a.value![col]!==b.value![col]){differs=true;reportRows++;yield [u.changedStatus!,key,left.columns[col]!,a.value![col]!,b.value![col]!];}if(differs)changed++;else unchanged++;a=await leftRows.next();b=await rightRows.next();}
    }}finally{await leftRows.return(undefined);await rightRows.return(undefined);}}};
    // Materialise once: report generators count changes and must not be replayed.
    const saved=await saveCsv(ctx,report,owned,u.compareCsv!);
    const parsed=(await openTables(ctx,[saved.ref],{encoding:'utf-8',delimiter:',',quote:'"',header:'yes'}))[0]!;
    const preview=(await inspectTables([parsed],true))[0];
    if(params.reportFormat==='xlsx'){const result=await writeWorkbook(ctx,[parsed],{detectTypes:false},owned);await ctx.files.remove(saved.ref.id);owned.delete(saved.ref.id);return {outputs:[result.ref],summary:{added,removed,changed,unchanged,rows:reportRows,preview:preview as unknown as JsonValue}};}
    return {outputs:[saved.ref],summary:{added,removed,changed,unchanged,rows:reportRows,preview:preview as unknown as JsonValue}};
  }
  // Lookup join holds one row per cursor and one right-key group summary.
  const selected=indices(right,params.joinColumns),columns=[...left.columns,...selected.map(i=>right.columns[i]!)];if(columns.length>manifest.freeLimits.columns!)throw {code:'column-limit'};
  const a=sorted(left,[{column:`#${lk}`,type:'text',direction:'asc'}],ctx,owned),b=sorted(right,[{column:`#${rk}`,type:'text',direction:'asc'}],ctx,owned);
  const audit=new TextWriter(await new Sink(ctx,{name:u.joinAudit!,type:CSV},owned).open());await audit.row([u.reportStatus!,u.reportSide!,u.reportKey!,u.reportCount!]);
  let unmatchedLeft=0,unmatchedRight=0,duplicateLeft=0,duplicateRight=0,rows=0;
  async function* rightGroups(){let next=await b.next();try{while(!next.done){const first=next.value!,key=first[rk]!;let count=0;do{count++;next=await b.next();}while(!next.done&&next.value![rk]===key);if(count>1){duplicateRight+=count-1;await audit.row([u.duplicateStatus!,u.rightSide!,key,String(count)]);}yield {first,key,count};}}finally{await b.return(undefined);}}
  const groups=rightGroups();
  const joined:Table={...left,columns,name:u.joinName!,async *rows(){let lookup=await groups.next(),matched=false,last:string|undefined,count=0,missing=0;
    const flushLeft=async()=>{if(last===undefined)return;if(count>1){duplicateLeft+=count-1;await audit.row([u.duplicateStatus!,u.leftSide!,last,String(count)]);}if(missing)await audit.row([u.unmatchedStatus!,u.leftSide!,last,String(missing)]);};
    const advance=async()=>{if(!lookup.done&&!matched){unmatchedRight+=lookup.value!.count;await audit.row([u.unmatchedStatus!,u.rightSide!,lookup.value!.key,String(lookup.value!.count)]);}lookup=await groups.next();matched=false;};
    try{for await(const row of a){check(ctx);const key=row[lk]!;if(key!==last){await flushLeft();last=key;count=0;missing=0;}count++;
      while(!lookup.done&&lookup.value!.key<key)await advance();
      rows++;if(!lookup.done&&lookup.value!.key===key){matched=true;yield [...row,...selected.map(i=>lookup.value!.first[i]!)];}
      else{unmatchedLeft++;missing++;yield [...row,...selected.map(()=>'')];}
    }await flushLeft();while(!lookup.done)await advance();}finally{await a.return(undefined);await groups.return(undefined);}
  }};
  const data=await saveCsv(ctx,joined,owned,u.joinCsv!),auditRef=await audit.finish(),archive=await new Archive(ctx,u.joinZip!,'application/zip',owned).open();
  try{for(const ref of [data.ref,auditRef])await archive.entry(ref.name,artifactChunks(ctx,ref));const output=await archive.finish();const parsed=(await openTables(ctx,[data.ref],{encoding:'utf-8',delimiter:',',quote:'"',header:'yes'}))[0]!,preview=(await inspectTables([parsed],true))[0];return {outputs:[output],summary:{rows,unmatchedLeft,unmatchedRight,duplicateLeft,duplicateRight,preview:preview as unknown as JsonValue}};}finally{archive.stop();}
}
