import { formatNumber } from '@repo/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatCount, formatFileSize, matchingActions, resolveContent } from '@repo/core';
import { BadgeCards, CheckOption, FileStrip, Foot, OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import CsvTextOptions from './CsvTextOptions';
import TransformWorkspace from './TransformWorkspace';
export interface Inspection {id:string;file:string;name:string;columns:string[];rows:number;partial?:boolean;shortened?:boolean;preview:string[][];types:string[];detection:{encoding:string;encodingSource:string;delimiter:string;delimiterUncertain:boolean;quote:string;lineEnding:string;bom:boolean}|null}
export function Preview({table,u,markChanges=false,locale='en'}:{table:Inspection;u:Record<string,string>;markChanges?:boolean;locale?:string}){
  const [position,setPosition]=useState({row:0,column:0});
  const start=Math.min(position.row,Math.max(0,table.preview.length-1)),end=Math.min(start+14,table.preview.length),left=Math.min(position.column,Math.max(0,table.columns.length-1)),right=Math.min(left+8,table.columns.length);
  const cols=table.columns.slice(left,right),gap=(width:number)=><th aria-hidden="true" className="sheet-gap" style={{width,minWidth:width,padding:0}}/>;
  return <div><div className="sheet-preview" tabIndex={0} role="region" aria-label={u.preview} onScroll={event=>setPosition({row:Math.max(0,Math.floor((event.currentTarget.scrollTop-48)/32)),column:Math.floor(event.currentTarget.scrollLeft/160)})}>
    <table aria-rowcount={table.rows+1} aria-colcount={table.columns.length} style={{width:table.columns.length*160}}>
      <thead><tr>{left>0&&gap(left*160)}{cols.map((col,index)=><th scope="col" key={left+index} aria-colindex={left+index+1} title={col}>{col||u.columnFallback!.replace('{n}',formatNumber(left+index+1,locale))}<span className="muted">{u[table.types[left+index]??'text']}</span></th>)}{right<table.columns.length&&gap((table.columns.length-right)*160)}</tr></thead>
      <tbody>{start>0&&<tr aria-hidden="true" style={{height:start*32}}><td colSpan={cols.length+2}/></tr>}{table.preview.slice(start,end).map((row,index)=><tr key={start+index} aria-rowindex={start+index+2} className={markChanges&&row[0]===u.removedStatus?'sheet-removed':markChanges&&row[0]===u.addedStatus?'sheet-added':undefined}>{left>0&&<td aria-hidden="true" className="sheet-gap" style={{width:left*160,padding:0}}/>}{row.slice(left,right).map((value,col)=><td key={left+col} aria-colindex={left+col+1} title={value}>{markChanges&&row[0]===u.changedStatus&&left+col>=3?<mark>{value}</mark>:value}</td>)}{right<table.columns.length&&<td aria-hidden="true" className="sheet-gap" style={{width:(table.columns.length-right)*160,padding:0}}/>}</tr>)}{end<table.preview.length&&<tr aria-hidden="true" style={{height:(table.preview.length-end)*32}}><td colSpan={cols.length+2}/></tr>}</tbody>
    </table>
  </div><p className="muted">{formatCount(u,'previewNote',table.preview.length, undefined, locale)}</p>{table.shortened&&<p className="muted">{u.previewCells}</p>}</div>;
}
function BaseWorkspace({host,scene,duration,onStateChange,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}){
  const {messages}=useCopy();
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels;
  const matches=matchingActions(host.inputs,[host.manifest]);const operations=[...new Set(matches.map(match=>match.action.operation))];
  const [mode]=useState(String(host.initialParams.mode??operations[0]??'inspect'));
  const [params,setParams]=useState<Record<string,JsonValue>>({...host.initialParams});
  const [inputs,setInputs]=useState(host.inputs),[tables,setTables]=useState<Inspection[]>([]),[active,setActive]=useState('');
  const [loading,setLoading]=useState(true),[counting,setCounting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[detail,setDetail]=useState(''),[progress,setProgress]=useState('');
  const [resultPreview,setResultPreview]=useState<Inspection>(),[inspectionAttempt,setInspectionAttempt]=useState(0);
  const [output,setOutput]=useState<ArtifactRef>(),[summary,setSummary]=useState<Record<string,JsonValue>>({});
  const [downloading,setDownloading]=useState(false);
  const mounted=useRef(true),generation=useRef(0),runLock=useRef(false),outputRef=useRef<ArtifactRef|undefined>(undefined),autoAttempt=useRef('');
  const table=tables.find(item=>item.id===active)??tables[0];
  const selected=(key:string):string[]=>{try{return JSON.parse(String(params[key]??'[]')) as string[];}catch{return [];}};
  useEffect(()=>{onOptionsChange?.(mode,params,inputs);},[mode,params,inputs]);
  function errorText(error:unknown){const value=error as {code?:string;detail?:{row?:number;table?:string;expected?:string[];found?:string[]}};const d=value?.detail;
    setDetail(d?.table&&Array.isArray(d.expected)?u.mismatchDetail!.replace('{table}',d.table)+' '+u.expected!.replace('{columns}',d.expected.join(', '))+' '+u.found!.replace('{columns}',(d.found??[]).join(', ')):d?.row?u.rowDetail!.replace('{row}',formatNumber(d.row,host.locale)):'');
    return c.errorMessages[value?.code??'internal-error']??c.errorMessages['internal-error']!;
  }
  function onProgress(p:{done?:number;total?:number}){if(mounted.current)setProgress(u.progress!.replace('{done}',formatNumber(p.done??0,host.locale)).replace('{total}',formatNumber(p.total??0,host.locale)));}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
  useEffect(()=>{
    let disposed=false;const token=++generation.current;setLoading(true);setError('');setDetail('');setCounting(false);
    void (async()=>{
      try{
        const result=await host.run('inspect',{inputs,params:{encoding:params.encoding??'auto',delimiter:params.delimiter??'auto',quote:params.quote??'auto',previewOnly:true}},onProgress);
        if(disposed||token!==generation.current)return;
        const inspected=(result.summary as unknown as {tables:Inspection[]}).tables;setTables(inspected);setActive(current=>inspected.some(t=>t.id===current)?current:inspected[0]?.id??'');setLoading(false);setProgress('');
        if(inspected.some(table=>table.partial)){
          setCounting(true);const full=await host.run('inspect',{inputs,params:{encoding:params.encoding??'auto',delimiter:params.delimiter??'auto',quote:params.quote??'auto'}},onProgress);
          if(!disposed&&token===generation.current)setTables((full.summary as unknown as {tables:Inspection[]}).tables);
        }
      }catch(error){if(!disposed&&token===generation.current){setError(errorText(error));onStateChange?.('error');}}
      finally{if(!disposed&&token===generation.current){setLoading(false);setCounting(false);setProgress('');}}
    })();
    return()=>{disposed=true;};
  },[host,inputs,params.encoding,params.delimiter,params.quote,inspectionAttempt]);
  function invalidate(){generation.current++;if(outputRef.current){void host.files.remove(outputRef.current.id);outputRef.current=undefined;}setOutput(undefined);setResultPreview(undefined);setSummary({});setError('');setDetail('');onStateChange?.('idle');}
  function change(key:string,value:JsonValue){invalidate();setParams(current=>({...current,[key]:value}));}
  function toggle(key:string,value:string,all:string[]){const current=selected(key);const values=current.length?current:all;const next=values.includes(value)?values.filter(item=>item!==value):[...values,value];if(!next.length){setError(u.noSelection!);return;}if(key==='sheets'&&!next.includes(active))setActive(next[0]!);change(key,JSON.stringify(next));}
  // A changed file list is read again; mark it loading now so the primary button is never enabled before that read.
  function move(from:number,to:number){if(to<0||to>=inputs.length)return;invalidate();setLoading(true);setInputs(current=>{const next=[...current];next.splice(to,0,next.splice(from,1)[0]!);return next;});}
  async function run(){
    if(runLock.current||loading||counting)return;runLock.current=true;setBusy(true);setError('');setDetail('');onStateChange?.('working');
    const token=++generation.current;
    try{
      const single=['clean','split','json-csv','csv-json','table-csv'].includes(mode);
      const sheets=single&&table?JSON.stringify([table.id]):params.sheets??'';
      const result=await host.run(mode,{inputs,params:acceptedParams(host.manifest,mode,{...params,mode,sheets,previewOnly:false})},onProgress);
      if(!mounted.current||token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}
      outputRef.current=result.outputs[0];setOutput(result.outputs[0]);setSummary(result.summary as Record<string,JsonValue>??{});
      if(mode==='inspect')setTables((result.summary as unknown as {tables:Inspection[]}).tables);
      else if(result.outputs[0]?.type==='text/csv'){
        const preview=await host.run('inspect',{inputs:result.outputs,params:{previewOnly:true,encoding:'utf-8',delimiter:',',quote:'"'}});
        if(mounted.current&&token===generation.current){const resultTables=(preview.summary as unknown as {tables:Inspection[]}).tables;setResultPreview(resultTables[0]);}
      }
      onStateChange?.('done');
    }catch(error){if(mounted.current&&token===generation.current){setError(errorText(error));onStateChange?.('error');}}
    finally{runLock.current=false;if(mounted.current){setBusy(false);setProgress('');}}
  }
  async function download(){if(!output||runLock.current)return;runLock.current=true;setDownloading(true);try{await host.download(output);}catch(error){setError(errorText(error));}finally{runLock.current=false;setDownloading(false);}}
  function select(key:string,values:string[],fallback:string){return <label>{l[key]}<select aria-label={l[key]} value={String(params[key]??fallback)} disabled={busy||counting} onChange={event=>change(key,event.target.value)}>{values.map(value=><option key={value} value={value}>{l[value]}</option>)}</select></label>;}
  const rowCount=Number(summary.rows??table?.rows??0),columnCount=Number(summary.columns??table?.columns.length??0);
  const status=u[`status${rowCount===1?'OneRow':''}${columnCount===1?'OneColumn':''}`]??u.status!;
  const headline=busy?u.working:loading?u.loading:output&&mode==='csv-xlsx'?formatCount(u,'sheetsReady',Number(summary.sheets), undefined, host.locale):output&&mode==='xlsx-csv'&&Number(summary.files)>1?formatCount(u,'format',Number(summary.files), undefined, host.locale):output&&mode==='clean'&&Number(summary.duplicates)>0?formatCount(u,'removed',Number(summary.duplicates),{n:Number(summary.duplicates).toLocaleString(host.locale)}, host.locale):table?(table.partial&&!output?formatCount(u,'partial',table.rows,{rows:table.rows.toLocaleString(host.locale)}, host.locale):status).replace('{rows}',Number(summary.rows??table.rows).toLocaleString(host.locale)).replace('{columns}',Number(summary.columns??table.columns.length).toLocaleString(host.locale)):u.ready;
  const detection=table?.detection;
  const detectionText=detection?u.detected!.replace('{encoding}',detection.bom?u.bom!:l[detection.encoding]??detection.encoding).replace('{delimiter}',l[detection.delimiter]??detection.delimiter).replace('{quote}',detection.quote==='none'?u.noQuotes!:detection.quote==='"'?u.quoteDouble!:u.quoteSingle!).replace('{lineEnding}',u[detection.lineEnding]??detection.lineEnding):'';
  const action=mode==='combine'&&inputs.every(input=>input.type==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')?'combine-sheets':mode;
  const chosen=tables.filter(item=>!selected('sheets').length||selected('sheets').includes(item.id));
  const every=Number(params.every??10000);
  const valid=mode==='combine'?chosen.length>=2:mode!=='split'||(Number.isInteger(every)&&every>=1&&every<=1048575&&(params.splitMode!=='value'||!!table?.columns.some((col,index)=>params.column===col||params.column===`#${index}`)));
  const knownParts=mode==='split'&&params.splitMode!=='value'&&table&&!table.partial&&!counting&&valid?Math.max(1,Math.ceil(table.rows/every)):undefined;
  const count=['xlsx-csv','csv-xlsx','combine'].includes(mode)&&tables.length?chosen.length:knownParts;
  const button=output?u.download:mode==='csv-xlsx'?u['buttonPlain.csv-xlsx']:count!==undefined&&valid?formatCount(u,`button.${action}`,count, undefined, host.locale):u[`buttonPlain.${action}`];
  let outcome=u[`outcomePlain.${action}`]!;
  if(count!==undefined&&valid&&['xlsx-csv','csv-xlsx','split'].includes(mode))outcome=formatCount(u,`outcome.${mode}`,count, undefined, host.locale);
  const unambiguous=mode==='xlsx-csv'||tables.length===1&&detection?.encodingSource!=='suggested'&&(mode==='json-csv'||!detection?.delimiterUncertain);
  const autoKey=JSON.stringify([mode,inputs.map(input=>input.id),params.encoding,params.delimiter,params.quote,active,params.keepText===true]);
  useEffect(()=>{
    let cancelled=false;
    if(['xlsx-csv','json-csv','csv-json','table-csv'].includes(mode)&&unambiguous&&!loading&&!counting&&!busy&&!output&&!error&&autoAttempt.current!==autoKey){
      queueMicrotask(()=>{if(!cancelled){autoAttempt.current=autoKey;void run();}});
    }
    return()=>{cancelled=true;};
  },[autoKey,unambiguous,loading,counting,busy,output,error]);
  const disabled=busy||loading||counting;
  const writesCsv = !!host.manifest.operations.find(op => op.id === mode)?.params.keepText;
  const primary = <button className="pdf-primary primary" disabled={disabled||!table&&!error||!valid&&!error} onClick={()=>{if(!table&&error)setInspectionAttempt(n=>n+1);else void(output?download():run());}}>{!table&&error?u.retry:button}</button>;
  const tableStatus=(item:Inspection)=>{const text=u[`status${item.rows===1?'OneRow':''}${item.columns.length===1?'OneColumn':''}`]??u.status!;return (item.partial?formatCount(u,'partial',item.rows,{rows:item.rows.toLocaleString(host.locale)},host.locale):text).replace('{rows}',item.rows.toLocaleString(host.locale)).replace('{columns}',item.columns.length.toLocaleString(host.locale));};
  const stripMeta=table?[tableStatus(table),...(detection?[detection.bom?u.bom!:l[detection.encoding]??detection.encoding,l[detection.delimiter]??detection.delimiter]:[])].join(messages.selectionSeparator):undefined;
  const tablesOf=(ref:ArtifactRef)=>tables.filter(item=>item.id===ref.id||item.id.startsWith(ref.id+':'));
  const removable=inputs.length>(mode==='combine'?2:1);
  function remove(index:number){invalidate();setLoading(true);setInputs(current=>current.filter((_,i)=>i!==index));}
  return <section className="workspace-result tool-layout sheet-workspace" aria-label={u.workspace}>
    <div className="tool-files">
      {inputs.length>1?<>
        <div className="tool-files-heading"><h2>{formatCount(u,'inBox',inputs.length, undefined, host.locale)}</h2>{mode==='combine'&&<p>{u.orderHelp}</p>}</div>
        <BadgeCards label={mode==='combine'?u.fileOrder:u.workspace} other={u.fileBadgeOther!} busy={disabled} items={inputs.map(ref=>{const own=tablesOf(ref);return {id:ref.id,name:ref.name,meta:[[formatFileSize(ref.bytes,host.locale),...(own.length===1?[tableStatus(own[0]!)]:[])].join(messages.selectionSeparator)]};})}
          onRemove={removable?remove:undefined} removeLabel={messages.removeFile} removeSymbol="×"
          order={mode==='combine'?{onMove:move,earlier:u.moveUp!,later:u.moveDown!,locale:host.locale}:undefined}/>
      </>:inputs[0]&&<FileStrip name={inputs[0].name} other={u.fileBadgeOther!} meta={stripMeta} changeLabel={messages.changeFile} onChange={()=>{generation.current++;host.reset();}}/>}
      {(resultPreview??table)&&<Preview locale={host.locale} key={(resultPreview??table)!.id} table={(resultPreview??table)!} u={u}/>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <div className="workspace-heading">{scene}<div><h2 role="status">{headline}</h2>{output&&duration&&<p className="muted">{u.done!.replace('{time}',duration)}</p>}</div><button className="text-button" onClick={()=>host.reset()}>{disabled?u.cancel:u.reset}</button></div>
        {output&&mode==='clean'&&<ul className="sheet-counts" aria-live="polite">{(['trimmed','empty','duplicates'] as const).map(key=><li key={key}>{u[(key==='trimmed'?'trimmed':key==='empty'?'emptyRemoved':'duplicatesRemoved')+(Number(summary[key])===1?'One':'')]!.replace('{n}',Number(summary[key]??0).toLocaleString(host.locale))}</li>)}<li>{u[Number(summary.rows)===1?'keptOne':'kept']!.replace('{n}',Number(summary.rows??0).toLocaleString(host.locale))}</li></ul>}
        <Guide ui={u} action={mode==='split'&&params.splitMode==='value'?'split-value':action} done={!!output||mode==='inspect'&&!loading&&!!table}/>
        <div className="tool-controls">
          {select('encoding',['auto','utf-8','utf-16le','utf-16be','windows-1252','windows-1251','iso-8859-2'],'auto')}
          {detection&&<div className="tool-pair">{select('delimiter',['auto',',','\t',';','|'],'auto')}{select('quote',['auto','"',"'"],'auto')}</div>}
          {detection&&<div className="tool-note sheet-detection"><p>{detectionText}</p>{detection.encodingSource==='suggested'&&<p>{u.encodingGuess}</p>}{detection.encodingSource==='override'&&<p>{u.encodingOverride}</p>}{detection.delimiterUncertain&&<p>{u.delimiterGuess}</p>}</div>}
          {tables.length>1&&<label>{l.sheets}<select aria-label={l.sheets} value={table?.id??''} disabled={disabled} onChange={event=>{invalidate();setActive(event.target.value);}}>{tables.map(item=><option key={item.id} value={item.id}>{u.selection!.replace('{file}',item.file).replace('{sheet}',item.name)}</option>)}</select></label>}
          {tables.length>1&&['xlsx-csv','combine'].includes(mode)&&<details className="sheet-choices"><summary>{u.sheetsLabel}</summary>{tables.map(item=><label className="sheet-check" key={item.id}><input type="checkbox" checked={!selected('sheets').length||selected('sheets').includes(item.id)} disabled={disabled} onChange={()=>toggle('sheets',item.id,tables.map(item=>item.id))}/>{item.name}</label>)}</details>}
          {mode==='csv-xlsx'&&<><CheckOption label={l.detectTypes!} help={u.typesHelp} checked={params.detectTypes===true} disabled={disabled} onChange={value=>change('detectTypes',value)}/><div className="tool-note"><p>{u.helpText}</p><p>{u.formulaHelp}</p></div></>}
          {(mode==='json-csv'||mode==='csv-json')&&<p className="tool-note">{u.flattenHelp}</p>}
          {mode==='clean'&&['trim','empty','duplicates'].map(key=><CheckOption key={key} label={l[key]!} checked={params[key]!==false} disabled={disabled} onChange={value=>change(key,value)}/>)}
          {mode==='clean'&&table&&<details className="sheet-choices"><summary>{u.columnsLabel}</summary><div className="sheet-column-choices">{table.columns.map((col,index)=><label className="sheet-check" key={index}><input type="checkbox" checked={!selected('columns').length||selected('columns').includes(`#${index}`)} disabled={disabled} onChange={()=>toggle('columns',`#${index}`,table.columns.map((_,n)=>`#${n}`))}/>{col||u.columnFallback!.replace('{n}',formatNumber(index+1,host.locale))}</label>)}</div></details>}
          {mode==='split'&&<><OptionField name="splitMode" values={['rows','value']} value={String(params.splitMode??'rows')} labels={l} ui={u} disabled={disabled} cards onChange={value=>change('splitMode',value)}/>{params.splitMode==='value'?<label>{l.column}<select aria-label={l.column} value={String(params.column??'')} disabled={disabled} onChange={event=>change('column',event.target.value)}><option value="" disabled>{l.column}</option>{table?.columns.map((col,index)=><option key={index} value={`#${index}`}>{col||u.columnFallback!.replace('{n}',formatNumber(index+1,host.locale))}</option>)}</select></label>:<label>{l.every}<input type="number" min={1} max={1048575} value={Number(params.every??10000)} disabled={disabled} onChange={event=>change('every',event.target.valueAsNumber)}/></label>}</>}
          {writesCsv&&<CsvTextOptions label={l.keepText!} ui={u} keepText={params.keepText===true} disabled={disabled||downloading} onChange={value=>change('keepText',value)}/>}
        </div>
        {(loading||busy||counting)&&<p role="status">{counting?u.counting:progress}</p>}
        {error&&<div role="alert"><p>{error}</p>{detail&&<p>{detail}</p>}</div>}
      </div>
      <Foot outcome={<Outcome text={outcome}/>} lock={<PrivacyLine text={messages.privacyTag}/>}>{primary}</Foot>
    </div>
  </section>;
}

/** The page resolves every option the tool knows; an operation takes only the ones in its own list. */
export function acceptedParams(manifest:WorkspaceHost['manifest'],operation:string,params:Record<string,JsonValue>):Record<string,JsonValue>{const known=manifest.operations.find(op=>op.id===operation)?.params??{};return Object.fromEntries(Object.entries(params).filter(([key])=>key in known));}
export default function Workspace(props:Parameters<typeof BaseWorkspace>[0]){return ['sort','filter','compare','join'].includes(String(props.host.initialParams.mode))?<TransformWorkspace {...props}/>:<BaseWorkspace {...props}/>;}
