import { formatNumber } from '@repo/core';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {resolveContent, formatCount, formatFileSize } from '@repo/core';
import type {ArtifactRef,JsonValue,WorkspaceHost} from '@repo/core/contract';
import {Guide,Outcome} from '../../../image-convert/src/ui/Guide';
import {acceptedParams,Preview,type Inspection} from './Workspace';
import CsvTextOptions from './CsvTextOptions';
import { BadgeCards, FileStrip, Foot, OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';
import { useCopy } from '../../../../../apps/web/src/locale-copy';
interface Sort {column:string;type:string;direction:string}
interface Filter {column:string;op:string;value:string}
export default function TransformWorkspace({host,scene,onStateChange,onOptionsChange}:{host:WorkspaceHost;scene?:ReactNode;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}){
  const {messages}=useCopy();
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels,mode=String(host.initialParams.mode);
  const [params,setParams]=useState<Record<string,JsonValue>>({...host.initialParams,header:host.initialParams.header??'auto'}),[tables,setTables]=useState<Inspection[]>([]),[active,setActive]=useState(''),[output,setOutput]=useState<ArtifactRef>(),[preview,setPreview]=useState<Inspection>(),[summary,setSummary]=useState<Record<string,JsonValue>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
  const [keys,setKeys]=useState<Sort[]>(()=>parse(host.initialParams.sortKeys,[{column:'',type:'text',direction:'asc'}])),[filters,setFilters]=useState<Filter[]>(()=>parse(host.initialParams.filters,[])),[columns,setColumns]=useState<string[]>(()=>parse(host.initialParams.columns,[]));
  const [downloading,setDownloading]=useState(false);
  const generation=useRef(0),lock=useRef(false),out=useRef<ArtifactRef|undefined>(undefined),inspectCache=useRef<{key:string;task:ReturnType<WorkspaceHost['run']>}|undefined>(undefined);
  const table=tables.find(t=>t.id===active)??tables[0],pair=mode==='join'||mode==='compare';
  const inFile=(t:Inspection,n:number)=>t.id===host.inputs[n]!.id||t.id.startsWith(host.inputs[n]!.id+':');
  const left=tables.find(t=>t.id===params.leftTable)??tables.find(t=>inFile(t,0)),right=pair?tables.find(t=>t.id===params.rightTable)??tables.find(t=>inFile(t,1)):undefined;
  const message=(e:unknown)=>c.errorMessages[(e as {code?:string})?.code??'internal-error']??c.errorMessages['internal-error']!;
  function invalidate(){generation.current++;if(out.current){void host.files.remove(out.current.id);out.current=undefined;}setOutput(undefined);setPreview(undefined);setSummary({});setError('');onStateChange?.('idle');}
  function change(key:string,value:JsonValue){invalidate();setParams(p=>({...p,[key]:value}));}
  const options={...params,mode,sortKeys:JSON.stringify(keys),filters:JSON.stringify(filters),columns:JSON.stringify(columns)};
  useEffect(()=>{onOptionsChange?.(mode,options,host.inputs);},[params,keys,filters,columns,host]);
  useEffect(()=>{let ended=false;setLoading(true);setError('');const key=JSON.stringify([params.header,params.encoding,params.delimiter,params.quote,attempt,host.inputs.map(r=>r.id)]);
    if(inspectCache.current?.key!==key)inspectCache.current={key,task:host.run('inspect',{inputs:host.inputs,params:{header:params.header??'auto',encoding:params.encoding??'auto',delimiter:params.delimiter??'auto',quote:params.quote??'auto',previewOnly:true}})};
    void inspectCache.current.task.then(result=>{if(!ended){const found=(result.summary as unknown as {tables:Inspection[]}).tables;setTables(found);setActive(current=>found.some(t=>t.id===current)?current:found[0]?.id??'');}},e=>{if(!ended)setError(message(e));}).finally(()=>{if(!ended)setLoading(false);});return()=>{ended=true;generation.current++;};
  },[host,params.header,params.encoding,params.delimiter,params.quote,attempt]);
  useEffect(()=>()=>{generation.current++;},[]);
  useEffect(()=>{if(mode==='sort'&&table)setKeys(old=>old.length===1&&!old[0]!.column?[{...old[0]!,column:'#0'}]:old);},[mode,table?.id]);
  // Pre-select a likely key so the button is usable at once; the user can change it.
  useEffect(()=>{if(!pair||!left||!right)return;const pick=(t:Inspection)=>{const n=t.columns.findIndex(name=>/^(?:id|key|code|no\.?|number|sku|e-?mail)$|[ _-]id$/i.test(name.trim()));return n<0?0:n;};
    setParams(p=>{if(p.key&&p.rightKey)return p;const leftAt=p.key?Number(String(p.key).slice(1)):pick(left),same=right.columns.indexOf(left.columns[leftAt]??'');return {...p,key:p.key||`#${leftAt}`,rightKey:p.rightKey||`#${same<0?pick(right):same}`};});
  },[pair,left?.id,right?.id]);
  const colSelect=(label:string,value:string,source:Inspection|undefined,onChange:(value:string)=>void)=><label>{label}<select value={value} disabled={busy||loading} onChange={e=>onChange(e.target.value)}><option value="">{u.columnFallback!.replace('{n}','')}</option>{source?.columns.map((name,i)=><option key={i} value={`#${i}`}>{name||u.columnFallback!.replace('{n}',formatNumber(i+1,host.locale))}</option>)}</select></label>;
  const select=(key:string,values:string[],fallback:string)=><label>{l[key]}<select value={String(params[key]??fallback)} disabled={busy||loading} onChange={e=>change(key,e.target.value)}>{values.map(v=><option key={v} value={v}>{l[v]??u[v]}</option>)}</select></label>;
  const position=mode==='compare'&&params.matchBy==='position';
  const valid=!!table&&(mode!=='sort'||keys.length>0&&keys.every(k=>!!k.column))&&(!pair||!!left&&!!right&&(position||!!params.key&&!!params.rightKey))&&filters.every(f=>!!f.column&&(!['gt','gte','lt','lte'].includes(f.op)||/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(f.value)))&&(!params.find||!!params.replaceColumn);
  async function run(){if(lock.current)return;lock.current=true;setBusy(true);setError('');onStateChange?.('working');const token=++generation.current;
    try{const result=await host.run(mode,{inputs:host.inputs,params:acceptedParams(host.manifest,mode,{...options,...(pair?{leftTable:left!.id,rightTable:right!.id}:{})})});
      if(token!==generation.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}out.current=result.outputs[0];setOutput(result.outputs[0]);const s=result.summary as Record<string,JsonValue>;setSummary(s??{});
      if(s?.preview)setPreview(s.preview as unknown as Inspection);
      else if(result.outputs[0]?.type==='text/csv'){const p=await host.run('inspect',{inputs:result.outputs,params:{encoding:'utf-8',delimiter:',',quote:'"',header:'yes',previewOnly:true}});if(token===generation.current)setPreview((p.summary as unknown as {tables:Inspection[]}).tables[0]);}
      if(token===generation.current)onStateChange?.('done');
    }catch(e){if(token===generation.current){setError(message(e));onStateChange?.('error');}}finally{lock.current=false;if(token===generation.current)setBusy(false);}
  }
  const order=columns.length?columns:params.columnMode==='drop'?[]:table?.columns.map((_,i)=>`#${i}`)??[];
  function toggle(value:string){const next=order.includes(value)?order.filter(c=>c!==value):[...order,value];if(!next.length&&params.columnMode!=='drop'){setError(u.noSelection!);return;}invalidate();setColumns(next);}
  async function download(result: ArtifactRef) {
    if (downloading) return;
    setDownloading(true);
    try { await host.download(result); }
    catch (e) { setError(message(e)); }
    finally { setDownloading(false); }
  }
  const writesCsv = mode !== 'compare' || params.reportFormat !== 'xlsx';
  const primary = <button className="pdf-primary primary" disabled={busy||loading||!valid&&!error} onClick={()=>{if(!tables.length&&error)setAttempt(n=>n+1);else if(output)void download(output);else void run();}}>{!tables.length&&error?u.retry:output?mode==='compare'?u.downloadReport:u.download:u[`buttonPlain.${mode}`]}</button>;
  const tableStatus=(item:Inspection)=>(u[`status${item.rows===1?'OneRow':''}${item.columns.length===1?'OneColumn':''}`]??u.status!).replace('{rows}',item.rows.toLocaleString(host.locale)).replace('{columns}',item.columns.length.toLocaleString(host.locale));
  const own=(n:number)=>tables.filter(t=>inFile(t,n));
  const several=host.inputs.length>1;
  return <section className="workspace-result tool-layout sheet-workspace" aria-label={u.workspace}>
    <div className="tool-files">
      {several?<>
        <div className="tool-files-heading"><h2>{formatCount(u,'inBox',host.inputs.length, undefined, host.locale)}</h2>{mode==='compare'&&<p>{u.pairHelp}</p>}</div>
        <BadgeCards label={u.workspace} other={u.fileBadgeOther!} busy={busy||loading} items={host.inputs.map((ref,n)=>{const found=own(n);return {id:ref.id,name:ref.name,meta:[[...(pair?[l[n?'rightTable':'leftTable']!]:[]),formatFileSize(ref.bytes,host.locale),...(found.length===1?[tableStatus(found[0]!)]:[])].join(messages.selectionSeparator)]};})}/>
      </>:host.inputs[0]&&<FileStrip name={host.inputs[0].name} other={u.fileBadgeOther!} meta={table?tableStatus(table):undefined} changeLabel={messages.changeFile} onChange={()=>{generation.current++;host.reset();}}/>}
      {tables.length>1&&!pair&&<label className="sheet-preview-choice">{u.previewTable}<select disabled={busy} value={table?.id??''} onChange={e=>setActive(e.target.value)}>{tables.map(t=><option key={t.id} value={t.id}>{t.file} / {t.name}</option>)}</select></label>}
      {(preview??table)&&<Preview locale={host.locale} key={(preview??table)!.id} table={(preview??table)!} u={u} markChanges={mode==='compare'&&!!preview}/>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
        <div className="workspace-heading">{scene}<h2 role="status">{busy?u.working:loading?u.loading:output?u[`done.${mode}`]:tables.length?formatCount(u,'inBox',tables.length, undefined, host.locale):u.ready}</h2><button className="text-button" onClick={()=>host.reset()}>{u.reset}</button></div>
        {output&&mode==='compare'&&<p role="status">{u.comparisonCounts!.replace('{added}',formatNumber(Number(summary.added??0),host.locale)).replace('{removedCount}',formatNumber(Number(summary.removed??0),host.locale)).replace('{changed}',formatNumber(Number(summary.changed??0),host.locale))}</p>}
        {output&&mode==='join'&&<p role="status">{u.joinCounts!.replace('{left}',formatNumber(Number(summary.unmatchedLeft??0),host.locale)).replace('{right}',formatNumber(Number(summary.unmatchedRight??0),host.locale)).replace('{duplicateLeft}',formatNumber(Number(summary.duplicateLeft??0),host.locale)).replace('{duplicateRight}',formatNumber(Number(summary.duplicateRight??0),host.locale))}</p>}
        <Guide ui={u} action={mode} done={!!output}/>
        <div className="tool-controls">
          {pair&&<>{mode==='join'&&<p className="tool-note">{u.joinHelp}</p>}{(['leftTable','rightTable'] as const).map((key,n)=><label key={key}>{l[key]}<select disabled={busy||loading} value={String(params[key]??(n?right?.id:left?.id)??'')} onChange={e=>change(key,e.target.value)}>{tables.filter(t=>inFile(t,n)).map(t=><option key={t.id} value={t.id}>{t.file} / {t.name}</option>)}</select></label>)}</>}
          {mode==='compare'&&select('matchBy',['key','position'],'key')}
          {pair&&!position&&<div className="tool-pair">{colSelect(l.key!,String(params.key??''),left,v=>change('key',v))}{colSelect(l.rightKey!,String(params.rightKey??''),right,v=>change('rightKey',v))}</div>}
          {mode==='sort'&&<>{keys.map((key,index)=><div className="sheet-rule" key={index}>{colSelect(l.sortKeys!,key.column,table,value=>{invalidate();setKeys(old=>old.map((k,i)=>i===index?{...k,column:value}:k));})}<div className="tool-pair"><label>{u.sortType}<select disabled={busy} value={key.type} onChange={e=>{invalidate();setKeys(old=>old.map((k,i)=>i===index?{...k,type:e.target.value}:k));}}>{['text','number','date','auto'].map(value=><option key={value} value={value}>{u[`${value}Sort`]}</option>)}</select></label><label>{u.sortDirection}<select disabled={busy} value={key.direction} onChange={e=>{invalidate();setKeys(old=>old.map((k,i)=>i===index?{...k,direction:e.target.value}:k));}}>{['asc','desc'].map(value=><option key={value} value={value}>{u[value]}</option>)}</select></label></div><button className="secondary" disabled={busy||keys.length===1} onClick={()=>{invalidate();setKeys(old=>old.filter((_,i)=>i!==index));}}>{u.removeRule}</button></div>)}<button className="secondary" disabled={busy} onClick={()=>{invalidate();setKeys(old=>[...old,{column:'',type:'text',direction:'asc'}]);}}>{u.addSort}</button></>}
          {mode==='filter'&&<>
            <OptionField name="columnMode" values={['keep','drop']} value={String(params.columnMode??'keep')} labels={l} ui={u} disabled={busy||loading} cards onChange={value=>change('columnMode',value)}/>
            <div className="sheet-column-choices">{table?.columns.map((col,index)=><label className="sheet-check" key={index}><input type="checkbox" disabled={busy} checked={order.includes(`#${index}`)} onChange={()=>toggle(`#${index}`)}/>{col}</label>)}</div>
            {params.columnMode!=='drop'&&<ol className="sheet-order" aria-label={u.columnOrder}>{order.map((value,index)=><li key={value}><span>{table?.columns[Number(value.slice(1))]}</span><button className="secondary" disabled={busy||index===0} onClick={()=>{invalidate();const next=[...order];next.splice(index-1,0,next.splice(index,1)[0]!);setColumns(next);}}>{u.moveColumnUp}</button><button className="secondary" disabled={busy||index===order.length-1} onClick={()=>{invalidate();const next=[...order];next.splice(index+1,0,next.splice(index,1)[0]!);setColumns(next);}}>{u.moveColumnDown}</button></li>)}</ol>}
            {filters.map((filter,index)=><div className="sheet-rule" key={index}>{colSelect(l.filters!,filter.column,table,value=>{invalidate();setFilters(old=>old.map((f,i)=>i===index?{...f,column:value}:f));})}<label>{u.filterOperation}<select disabled={busy} value={filter.op} onChange={e=>{invalidate();setFilters(old=>old.map((f,i)=>i===index?{...f,op:e.target.value}:f));}}>{['contains','equals','empty','not-empty','gt','gte','lt','lte'].map(v=><option key={v} value={v}>{u[v]}</option>)}</select></label>{!['empty','not-empty'].includes(filter.op)&&<label>{u.filterValue}<input disabled={busy} value={filter.value} onChange={e=>{invalidate();setFilters(old=>old.map((f,i)=>i===index?{...f,value:e.target.value}:f));}}/></label>}<button className="secondary" disabled={busy} onClick={()=>{invalidate();setFilters(old=>old.filter((_,i)=>i!==index));}}>{u.removeRule}</button></div>)}
            <button className="secondary" disabled={busy} onClick={()=>{invalidate();setFilters(old=>[...old,{column:'',op:'contains',value:''}]);}}>{u.addFilter}</button>
            {colSelect(l.replaceColumn!,String(params.replaceColumn??''),table,v=>change('replaceColumn',v))}
            <div className="tool-pair">{(['find','replacement'] as const).map(key=><label key={key}>{l[key]}<input disabled={busy} value={String(params[key]??'')} onChange={e=>change(key,e.target.value)}/></label>)}</div>
          </>}
          {mode==='join'&&right&&<fieldset className="sheet-choices" disabled={busy}><legend>{l.joinColumns}</legend>{right.columns.map((col,index)=>{const picked=parse<string[]>(params.joinColumns,[]);return <label className="sheet-check" key={index}><input type="checkbox" checked={!picked.length||picked.includes(`#${index}`)} onChange={()=>{const current=picked.length?picked:right.columns.map((_,i)=>`#${i}`),next=current.includes(`#${index}`)?current.filter(v=>v!==`#${index}`):[...current,`#${index}`];if(next.length)change('joinColumns',JSON.stringify(next));}}/>{col}</label>;})}</fieldset>}
          <OptionField name="header" values={['auto','yes','no']} value={String(params.header??'auto')} labels={l} ui={u} disabled={busy||loading} cards onChange={value=>change('header',value)}/>
          <p className="tool-note">{u.headerHelp}</p>
          {select('encoding',['auto','utf-8','utf-16le','utf-16be','windows-1252','windows-1251','iso-8859-2'],'auto')}
          <div className="tool-pair">{select('delimiter',['auto',',','\t',';','|'],'auto')}{select('quote',['auto','"',"'"],'auto')}</div>
          {mode==='compare'&&<OptionField name="reportFormat" values={['csv','xlsx']} value={String(params.reportFormat??'csv')} labels={l} ui={u} disabled={busy||loading} cards onChange={value=>change('reportFormat',value)}/>}
          {writesCsv&&<CsvTextOptions label={l.keepText!} ui={u} keepText={params.keepText===true} disabled={busy||loading||downloading} onChange={value=>change('keepText',value)}/>}
          {!pair&&<p className="tool-note">{u.batchTransform}</p>}
        </div>
        {error&&<p role="alert">{error}</p>}
      </div>
      <Foot outcome={<Outcome text={u[`outcomePlain.${mode}`]!}/>} lock={<PrivacyLine text={messages.privacyTag}/>}>{primary}</Foot>
    </div>
  </section>;
}
function parse<T>(value:JsonValue|undefined,fallback:T):T{try{return value?JSON.parse(String(value)) as T:fallback;}catch{return fallback;}}
