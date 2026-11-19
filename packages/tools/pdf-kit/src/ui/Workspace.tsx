import {formatNumber} from '@repo/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { formatCount, matchingActions, resolveContent } from '@repo/core';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import UpgradeWorkspace from './UpgradeWorkspace';
import { upgradeModes } from '../upgrade';
import { parseRanges } from '../engine/ranges';
import { Thumbnail, type PageItem } from './Thumbnail';
import { FileCards, OptionField, PrivacyLine } from './ToolLayout';
interface Inspection { total: number; documents: {id: string; pages: {page: number; width: number; height: number; rotation: number}[]}[] }
function ClassicWorkspace({host,scene,duration,onStateChange,onOptionsChange,onModeChange,onUnlockFirst,onAddFiles}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;onModeChange:(mode:string,params:Record<string,JsonValue>,inputs?:ArtifactRef[])=>void;onUnlockFirst:()=>void;onAddFiles?:()=>void}) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels;
  const available=matchingActions(host.inputs,[host.manifest]);
  const mode=String(host.initialParams.mode ?? available[0]?.action.operation ?? 'organise');
  const [params,setParams]=useState<Record<string,JsonValue>>({...host.initialParams});
  const [files,setFiles]=useState(host.inputs),[pages,setPages]=useState<PageItem[]>([]),[total,setTotal]=useState(host.inputs.every(ref=>ref.type!=='application/pdf')?host.inputs.length:0);
  const [loading,setLoading]=useState(host.inputs.some(ref=>ref.type==='application/pdf')),[busy,setBusy]=useState(false);
  const [pageCounts,setPageCounts]=useState<Record<string,number>>({});
  const [locked,setLocked]=useState(false);
  const [error,setError]=useState(''),[output,setOutput]=useState<ArtifactRef>(),[summary,setSummary]=useState<Record<string,JsonValue>>({});
  const [progress,setProgress]=useState(''),[inspectionAttempt,setInspectionAttempt]=useState(0);
  const queue=useRef<Promise<unknown>>(Promise.resolve()),nextKey=useRef(0),mounted=useRef(true),runLock=useRef(false),outputRef=useRef<ArtifactRef|undefined>(undefined),autoAttempt=useRef('');
  useEffect(()=>{onOptionsChange?.(mode,params,files);},[mode,params,files]);
  function errorText(error:unknown){return c.errorMessages[(error as {code?:string})?.code ?? 'internal-error'] ?? c.errorMessages['internal-error']!;}
  useEffect(()=>{
    mounted.current=true;
    if(host.inputs.some(ref=>ref.type==='application/pdf')){
      setLoading(true);setError('');
      void host.run('inspect',{inputs:host.inputs,params:{}},p=>{if(mounted.current)setProgress(u.progress!.replace('{done}',formatNumber(p.done ?? 0,host.locale)).replace('{total}',formatNumber(p.total ?? 0,host.locale)));}).then(result=>{
        if(!mounted.current)return;
        const data=result.summary as unknown as Inspection;setTotal(data.total);setPageCounts(Object.fromEntries(data.documents.map(doc=>[doc.id,doc.pages.length])));
        setPages((data.documents[0]?.pages ?? []).map(page=>({key:nextKey.current++,page:page.page,rotation:0,originalRotation:page.rotation})));
      }).catch(error=>{if(mounted.current){setError(errorText(error));setLocked((error as {code?:string})?.code==='locked-pdf');onStateChange?.('error');}}).finally(()=>{if(mounted.current){setLoading(false);setProgress('');}});
    }
    return()=>{mounted.current=false;};
  },[host,inspectionAttempt]);
  function invalidate(){if(outputRef.current){void host.files.remove(outputRef.current.id);outputRef.current=undefined;}setOutput(undefined);setSummary({});setError('');onStateChange?.('idle');}
  function change(key:string,value:JsonValue){invalidate();setParams(current=>({...current,[key]:value}));}
  function arrange<T>(list:T[],from:number,to:number):T[]{if(to<0 || to>=list.length)return list;const next=[...list];next.splice(to,0,next.splice(from,1)[0]!);return next;}
  const selectedTotal=files.reduce((sum,file)=>sum+(file.type==='application/pdf'?(pageCounts[file.id]??0):1),0);
  useEffect(()=>{if(!loading)setTotal(selectedTotal);},[files,pageCounts,loading]);
  function removeFile(index:number){if(files.length===1){host.reset();return;}invalidate();setFiles(current=>current.filter((_,i)=>i!==index));}
  function moveFile(from:number,to:number){invalidate();setFiles(current=>arrange(current,from,to));}
  function movePage(from:number,to:number){invalidate();setPages(current=>arrange(current,from,to));}
  function editPage(index:number,kind:'rotate'|'delete'|'duplicate'){
    invalidate();setPages(current=>{const next=[...current],page=next[index]!;
      if(kind==='delete')next.splice(index,1);
      if(kind==='rotate')next[index]={...page,rotation:(page.rotation+90)%360};
      if(kind==='duplicate')next.splice(index+1,0,{...page,key:nextKey.current++});return next;});
  }
  async function run(){
    if(runLock.current || loading)return;runLock.current=true;setBusy(true);setError('');onStateChange?.('working');
    try{
      const result=await host.run(mode,{inputs:files,params:{...params,mode,...(mode==='organise'?{pages:JSON.stringify(pages.map(({page,rotation})=>({page,rotation})))}:{})}},p=>{if(mounted.current)setProgress(u.progress!.replace('{done}',formatNumber(p.done ?? 0,host.locale)).replace('{total}',formatNumber(p.total ?? 0,host.locale)));});
      if(!mounted.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}
      outputRef.current=result.outputs[0];setOutput(result.outputs[0]);setSummary(result.summary as Record<string,JsonValue> ?? {});onStateChange?.('done');
    }catch(error){if(mounted.current){setError(errorText(error));setLocked((error as {code?:string})?.code==='locked-pdf');onStateChange?.('error');}}
    finally{runLock.current=false;if(mounted.current){setBusy(false);setProgress('');}}
  }
  async function download(){if(!output || runLock.current)return;runLock.current=true;try{await host.download(output);}catch(error){setError(errorText(error));}finally{runLock.current=false;}}
  const setModeValue=(value:string)=>{invalidate();onModeChange(value,params,files);};
  const operations=[...new Set([mode,...matchingActions(files,[host.manifest]).map(choice=>choice.action.operation)])];
  const heading=output ? mode==='merge'?formatCount(u,'merged',Number(summary.files), undefined, host.locale):mode==='split'?formatCount(u,'split',Number(summary.files), undefined, host.locale):mode==='organise'?formatCount(u,'organised',Number(summary.pages),{removed:Number(summary.removed)}, host.locale):mode==='images'?formatCount(u,'imagesDone',Number(summary.pages), undefined, host.locale):mode==='text'?(params.textFormat==='md'?u['done.markdown']!:u.textDone!):formatCount(u,'pdfDone',Number(summary.pages), undefined, host.locale) : mode==='organise' && !loading ? formatCount(u,'organised',pages.length,{removed:total-new Set(pages.map(page=>page.page)).size}, host.locale) : total ? formatCount(u,'pageCount',total, undefined, host.locale) : formatCount(u,'ready',files.length, undefined, host.locale);
  const action=params.intent==='extract'?'extract':params.intent==='remove'?'remove':mode==='text'&&params.textFormat==='md'?'markdown':mode;
  let groups:number[][]|undefined,valid=true;
  if(mode==='split'&&!loading){
    try {
      if(params.splitMode==='every'&&params.intent!=='extract'){
        const every=Number(params.every??1);if(!Number.isInteger(every)||every<1||every>2000)throw new Error();
        groups=Array.from({length:Math.ceil(total/every)},(_,i)=>Array.from({length:Math.min(every,total-i*every)},(_,j)=>i*every+j));
      }else groups=parseRanges(String(params.ranges??''),total);
      if(action==='extract')groups=[groups.flat()];
    }catch{valid=false;}
  }
  if(mode==='organise'&&!pages.length&&!loading)valid=false;
  if(mode==='images'){const scale=Number(params.scale??1.5);valid=Number.isFinite(scale)&&scale>=0.25&&scale<=4;}
  if(mode==='from-images'||mode==='merge'){const margin=Number(params.margin??0);valid=Number.isInteger(margin)&&margin>=0&&margin<=144;}
  const count=mode==='merge'?files.length:mode==='organise'?pages.length:mode==='images'?total:action==='extract'?groups?.[0]?.length:mode==='split'?groups?.length:undefined;
  const primary=output?u.download:count!==undefined&&count>0&&valid?formatCount(u,`button.${action}`,count, undefined, host.locale):u[`buttonPlain.${action}`];
  let outcome=u[`outcomePlain.${action}`]!;
  if(!loading&&valid&&(total>0||mode==='from-images')){
    if(mode==='merge'||mode==='organise'||mode==='from-images'||action==='extract')outcome=formatCount(u,'outcome.pages',mode==='organise'?pages.length:mode==='from-images'?files.length:action==='extract'?groups?.[0]?.length??0:total, undefined, host.locale);
    else if(mode==='images')outcome=formatCount(u,'outcome.images',total, undefined, host.locale);
    else if(groups){
      const ranges=groups.map(group=>group.length===1?u.rangeSingle!.replace('{n}',formatNumber(group[0]!+1,host.locale)):u.rangeMany!.replace('{first}',formatNumber(group[0]!+1,host.locale)).replace('{last}',formatNumber(group.at(-1)!+1,host.locale)));
      const description=ranges.length>1?ranges.slice(0,-1).join(u.rangeJoin)+u.rangeLast+ranges.at(-1):ranges[0]!;
      outcome=formatCount(u,'outcome.split',groups.length,{ranges:description}, host.locale);
    }
  }
  useEffect(()=>{
    if(mode!=='text'){autoAttempt.current='';return;}
    if(loading||busy||output||error||autoAttempt.current===mode)return;
    autoAttempt.current=mode;void run();
  },[mode,loading,busy,output,error]);
  function select(name:string,values:string[],fallback:string){return <OptionField name={name} values={values} value={String(params[name]??fallback)} labels={l} ui={u} disabled={busy} onChange={value=>change(name,value)}/>;}
  function number(name:string,fallback:number,min:number,max:number,step=1){return <label>{l[name]}<input type="number" aria-label={l[name]} value={Number(params[name] ?? fallback)} min={min} max={max} step={step} disabled={busy} onChange={event=>change(name,event.target.valueAsNumber)} /></label>;}
  return <section className="workspace-result pdf-workspace tool-layout" aria-label={u.workspace}>
    <div className="tool-files">
      <div className="tool-files-heading"><h2>{formatCount(u,'fileCount',files.length, undefined, host.locale)}</h2>{(mode==='merge'||mode==='from-images')&&<p>{u.reorderHint}</p>}</div>
      {mode!=='organise'&&<FileCards host={host} files={files} pageCounts={pageCounts} queue={queue} active={!loading&&!busy} busy={busy} reorder={mode==='merge'||mode==='from-images'} onMove={moveFile} onRemove={removeFile} onSort={()=>{invalidate();setFiles(current=>[...current].sort((a,b)=>a.name.localeCompare(b.name,host.locale,{numeric:true})));}} {...(onAddFiles?{onAdd:onAddFiles}:{})} mode={mode}/>}
    {mode==='organise' && <ol className="pdf-pages" aria-label={u.pagesLabel}>{pages.map((page,index)=><li key={page.key} draggable={!busy} tabIndex={0} aria-label={u.selected!.replace('{n}',formatNumber(page.page,host.locale)).replace('{rotation}',formatNumber((page.originalRotation+page.rotation)%360,host.locale))} onKeyDown={event=>{if(event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();movePage(index,index+(event.key==='ArrowLeft'?-1:1));}}} onDragStart={event=>{event.dataTransfer.setData('application/x-pdf-page',String(index));}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const from=event.dataTransfer.getData('application/x-pdf-page');if(from!==''&&!busy)movePage(Number(from),index);}}>
      <Thumbnail host={host} page={page} queue={queue} active={!loading&&!busy} /><p>{u.preview!.replace('{n}',formatNumber(page.page,host.locale))}</p><div className="pdf-page-controls">
        <button className="secondary" disabled={busy||index===0} onClick={()=>movePage(index,index-1)}>{u.moveBefore}</button><button className="secondary" disabled={busy||index===pages.length-1} onClick={()=>movePage(index,index+1)}>{u.moveAfter}</button>
        <button className="secondary" disabled={busy} onClick={()=>editPage(index,'rotate')}>{u.rotate}</button><button className="secondary" disabled={busy||pages.length>=2000} onClick={()=>editPage(index,'duplicate')}>{u.duplicate}</button><button className="secondary" disabled={busy} onClick={()=>editPage(index,'delete')}>{u.delete}</button>
      </div>
    </li>)}</ol>}
    </div>
    <div className="tool-side">
      <div className="tool-side-body">
    <div className="workspace-heading">{scene}<div><h2 role="status">{busy?u.working:loading?u.loading:heading}</h2>{output && duration && <p className="muted">{u.done!.replace('{time}',duration)}</p>}</div><button className="text-button" onClick={()=>host.reset()}>{busy||loading?u.cancel:u.reset}</button></div>
    <div className="tool-controls">
      {operations.length>1 && <label>{l.mode}<select aria-label={l.mode} value={mode} disabled={busy||loading} onChange={event=>setModeValue(event.target.value)}>{operations.map(op=><option key={op} value={op}>{l[op]}</option>)}</select></label>}
      {mode==='split' && <>{params.intent!=='extract' && select('splitMode',['ranges','every'],'ranges')}{params.splitMode==='every' && params.intent!=='extract'?number('every',1,1,2000):<label>{l.ranges}<input aria-label={l.ranges} value={String(params.ranges ?? '')} placeholder={u.rangeExample} disabled={busy} onChange={event=>change('ranges',event.target.value)} /></label>}</>}
      {mode==='text' && select('textFormat',['plain','md'],'plain')}
      {mode==='images' && <>{select('format',['image/png','image/jpeg'],'image/png')}{number('scale',1.5,0.25,4,0.25)}</>}
      {(mode==='from-images'||mode==='merge'&&files.some(file=>file.type!=='application/pdf')) && <>{select('pageSize',['fit','a4','letter'],'fit')}{number('margin',0,0,144)}</>}
      <details className="pdf-help"><summary aria-label={u.help}>{u.helpSymbol}</summary><p>{params.intent==='remove'?u.removeHelp:params.intent==='extract'?u.extractHelp:mode==='split'?u.rangeHint:u.helpText}</p></details>
    </div>
    <Guide ui={u} action={mode==='split'&&params.splitMode==='every'&&action!=='extract'?'split-every':action} done={!!output}/>
    {(busy||loading) && <p role="status">{progress}</p>}
    {error && <p role="alert">{error}</p>}{locked&&<button className="secondary" disabled={busy||loading} onClick={onUnlockFirst}>{u.unlockFirst}</button>}
      </div>
      <div className="tool-side-foot"><Outcome text={outcome}/>
      <button className="pdf-primary primary" disabled={busy||loading||!valid&&!(error&&total===0)} onClick={()=>{if(error&&total===0&&files[0]?.type==='application/pdf')setInspectionAttempt(n=>n+1);else void(output?download():run());}}>{primary}</button>
        <PrivacyLine text={u.privacyLine!}/>
      </div>
    </div>
  </section>;
}

interface WorkspaceProps {host:WorkspaceHost;scene?:ReactNode;duration?:string;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;onAddFiles?:()=>void}
export default function Workspace(props:WorkspaceProps) {
  const {host}=props;
  const [choice,setChoice]=useState({mode:String(host.initialParams.mode??''),params:host.initialParams,inputs:host.inputs});
  const latest=useRef({mode:choice.mode,params:choice.params,inputs:choice.inputs});
  const [resume,setResume]=useState<{mode:string;params:Record<string,JsonValue>;inputs:ArtifactRef[]} | undefined>(()=>typeof host.initialParams.unlockFrom==='string'?{mode:host.initialParams.unlockFrom,params:{...host.initialParams,mode:host.initialParams.unlockFrom},inputs:host.inputs}:undefined);
  const active=useMemo(()=>({...host,inputs:choice.inputs,initialParams:{...choice.params,...(choice.mode?{mode:choice.mode}:{})}}),[host,choice]);
  function choose(mode:string,params:Record<string,JsonValue>,inputs?:ArtifactRef[]){setChoice(current=>({...current,...(inputs?{inputs}:{}),mode,params:{...params,mode,intent:'all'}}));}
  function unlock(){const inputs=latest.current.inputs;setResume({mode:latest.current.mode||String(host.initialParams.mode??'organise'),params:latest.current.params,inputs});choose('unlock',latest.current.params,inputs.filter(ref=>ref.type==='application/pdf'));}
  const options=(mode:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>{latest.current={mode,params,inputs};props.onOptionsChange?.(mode,params,inputs);};
  return (upgradeModes.includes(choice.mode)||choice.mode==='text'&&choice.inputs.length>1)?<UpgradeWorkspace key={choice.mode} {...props} host={active} onOptionsChange={options} onModeChange={choose} onUnlockFirst={unlock} {...(resume?{onUnlocked:(inputs:ArtifactRef[])=>{let index=0;const restored=resume.inputs.map(ref=>ref.type==='application/pdf'?inputs[index++]!:ref);setChoice({mode:resume.mode,params:resume.params,inputs:restored});setResume(undefined);}}:{})}/>:<ClassicWorkspace key={choice.mode} {...props} host={active} onOptionsChange={options} onModeChange={choose} onUnlockFirst={unlock}/>;
}
