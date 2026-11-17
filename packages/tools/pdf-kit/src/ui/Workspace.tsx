import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ArtifactRef, JsonValue, WorkspaceHost } from '@repo/core/contract';
import { fileBadge, formatCount, matchingActions, resolveContent } from '@repo/core';
import { Guide, Outcome } from '../../../image-convert/src/ui/Guide';
import UpgradeWorkspace from './UpgradeWorkspace';
import { upgradeModes } from '../upgrade';
import { parseRanges } from '../engine/ranges';
interface PageItem { key: number; page: number; rotation: number; originalRotation: number }
interface Inspection { total: number; documents: {id: string; pages: {page: number; width: number; height: number; rotation: number}[]}[] }
interface Queue { current: Promise<unknown> }
/** Prime the visible first row without waiting for an observer; queue the rest lazily. */
/** With `input`, the picture is the first page of that one file (for file lists) rather than a page of the whole selection. */
function Thumbnail({host,page,queue,active,input,compact}:{host:WorkspaceHost;page:PageItem;queue:Queue;active:boolean;input?:ArtifactRef;compact?:boolean}) {
  const c=resolveContent(host.manifest,host.locale),root=useRef<HTMLDivElement>(null),preview=useRef<HTMLImageElement>(null);
  const [data,setData]=useState<Blob>(),[failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!data || !preview.current)return;
    const image=preview.current,url=URL.createObjectURL(data);image.src=url;
    // Detach the image before releasing its URL, including when a page is
    // removed or processing pauses previews while an image is still loading.
    return()=>{image.removeAttribute('src');URL.revokeObjectURL(url);};
  },[data]);
  useEffect(()=>{
    let disposed=false,version=0,scheduled=false;
    setData(undefined);setFailed(false);
    const clear=()=>{scheduled=false;version++;setData(undefined);};
    const render=()=>{
      if(scheduled)return;scheduled=true;
      const token=++version;
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        if(disposed || token!==version || !active)return;
        let ref:ArtifactRef|undefined;
        try {
          const result=await host.run('thumbnail',{inputs:input?[input]:host.inputs,params:{page:page.page}});ref=result.outputs[0];
          if(!ref || disposed || token!==version)return;
          const data=await host.files.read(ref);
          if(disposed || token!==version)return;
          setData(new Blob([new Uint8Array(data)],{type:'image/png'}));
        }catch{if(!disposed && token===version)setFailed(true);}
        finally{if(ref)await host.files.remove(ref.id);}
      });
    };
    const observer=new IntersectionObserver(entries=>{if(entries[0]?.isIntersecting)render();else clear();},{rootMargin:'80px'});
    if(active && root.current){
      const rect=root.current.getBoundingClientRect(),first=root.current.closest('ol')?.querySelector('.pdf-thumbnail')?.getBoundingClientRect();
      if(rect.height>0 && rect.top===first?.top && rect.bottom>0 && rect.top<window.innerHeight)render();
      observer.observe(root.current);
    }
    return()=>{disposed=true;observer.disconnect();};
  },[host,page.page,active]);
  return <div className={compact?'pdf-thumbnail pdf-thumbnail-small':'pdf-thumbnail'} ref={root}>{data ? <img ref={preview} alt={c.ui.preview!.replace('{n}',String(page.page))} style={{transform:`rotate(${page.rotation}deg)`}} /> : <span>{failed ? c.ui.previewError : c.ui.preview!.replace('{n}',String(page.page))}</span>}</div>;
}
function ClassicWorkspace({host,scene,duration,onStateChange,onOptionsChange,onModeChange,onUnlockFirst}:{host:WorkspaceHost;scene?:ReactNode;duration?:string;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void;onModeChange:(mode:string,params:Record<string,JsonValue>)=>void;onUnlockFirst:()=>void}) {
  const c=resolveContent(host.manifest,host.locale),u=c.ui,l=c.paramLabels;
  const available=matchingActions(host.inputs,[host.manifest]);
  const [mode,setMode]=useState(String(host.initialParams.mode ?? available[0]?.action.operation ?? 'organise'));
  const [params,setParams]=useState<Record<string,JsonValue>>({...host.initialParams});
  const [files,setFiles]=useState(host.inputs),[pages,setPages]=useState<PageItem[]>([]),[total,setTotal]=useState(host.inputs.every(ref=>ref.type!=='application/pdf')?host.inputs.length:0);
  const [loading,setLoading]=useState(host.inputs.some(ref=>ref.type==='application/pdf')),[busy,setBusy]=useState(false);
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
      void host.run('inspect',{inputs:host.inputs,params:{}},p=>{if(mounted.current)setProgress(u.progress!.replace('{done}',String(p.done ?? 0)).replace('{total}',String(p.total ?? 0)));}).then(result=>{
        if(!mounted.current)return;
        const data=result.summary as unknown as Inspection;setTotal(data.total);
        setPages((data.documents[0]?.pages ?? []).map(page=>({key:nextKey.current++,page:page.page,rotation:0,originalRotation:page.rotation})));
      }).catch(error=>{if(mounted.current){setError(errorText(error));setLocked((error as {code?:string})?.code==='locked-pdf');onStateChange?.('error');}}).finally(()=>{if(mounted.current){setLoading(false);setProgress('');}});
    }
    return()=>{mounted.current=false;};
  },[host,inspectionAttempt]);
  function invalidate(){if(outputRef.current){void host.files.remove(outputRef.current.id);outputRef.current=undefined;}setOutput(undefined);setSummary({});setError('');onStateChange?.('idle');}
  function change(key:string,value:JsonValue){invalidate();setParams(current=>({...current,[key]:value}));}
  function arrange<T>(list:T[],from:number,to:number):T[]{if(to<0 || to>=list.length)return list;const next=[...list];next.splice(to,0,next.splice(from,1)[0]!);return next;}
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
      const result=await host.run(mode,{inputs:files,params:{...params,mode,...(mode==='organise'?{pages:JSON.stringify(pages.map(({page,rotation})=>({page,rotation})))}:{})}},p=>{if(mounted.current)setProgress(u.progress!.replace('{done}',String(p.done ?? 0)).replace('{total}',String(p.total ?? 0)));});
      if(!mounted.current){for(const ref of result.outputs)await host.files.remove(ref.id);return;}
      outputRef.current=result.outputs[0];setOutput(result.outputs[0]);setSummary(result.summary as Record<string,JsonValue> ?? {});onStateChange?.('done');
    }catch(error){if(mounted.current){setError(errorText(error));setLocked((error as {code?:string})?.code==='locked-pdf');onStateChange?.('error');}}
    finally{runLock.current=false;if(mounted.current){setBusy(false);setProgress('');}}
  }
  async function download(){if(!output || runLock.current)return;runLock.current=true;try{await host.download(output);}catch(error){setError(errorText(error));}finally{runLock.current=false;}}
  const setModeValue=(value:string)=>{if(upgradeModes.includes(value)){onModeChange(value,params);return;}invalidate();setMode(value);setParams(current=>({...current,mode:value,intent:'all'}));};
  const operations=[...new Set(available.map(choice=>choice.action.operation))];
  const heading=output ? mode==='merge'?formatCount(u,'merged',Number(summary.files)):mode==='split'?formatCount(u,'split',Number(summary.files)):mode==='organise'?formatCount(u,'organised',Number(summary.pages),{removed:Number(summary.removed)}):mode==='images'?formatCount(u,'imagesDone',Number(summary.pages)):mode==='text'?(params.textFormat==='md'?u['done.markdown']!:u.textDone!):formatCount(u,'pdfDone',Number(summary.pages)) : mode==='organise' && !loading ? formatCount(u,'organised',pages.length,{removed:total-new Set(pages.map(page=>page.page)).size}) : total ? formatCount(u,'pageCount',total) : formatCount(u,'ready',files.length);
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
  const primary=output?u.download:count!==undefined&&count>0&&valid?formatCount(u,`button.${action}`,count):u[`buttonPlain.${action}`];
  let outcome=u[`outcomePlain.${action}`]!;
  if(!loading&&valid&&(total>0||mode==='from-images')){
    if(mode==='merge'||mode==='organise'||mode==='from-images'||action==='extract')outcome=formatCount(u,'outcome.pages',mode==='organise'?pages.length:mode==='from-images'?files.length:action==='extract'?groups?.[0]?.length??0:total);
    else if(mode==='images')outcome=formatCount(u,'outcome.images',total);
    else if(groups){
      const ranges=groups.map(group=>group.length===1?u.rangeSingle!.replace('{n}',String(group[0]!+1)):u.rangeMany!.replace('{first}',String(group[0]!+1)).replace('{last}',String(group.at(-1)!+1)));
      const description=ranges.length>1?ranges.slice(0,-1).join(u.rangeJoin)+u.rangeLast+ranges.at(-1):ranges[0]!;
      outcome=formatCount(u,'outcome.split',groups.length,{ranges:description});
    }
  }
  useEffect(()=>{
    if(mode!=='text'){autoAttempt.current='';return;}
    if(loading||busy||output||error||autoAttempt.current===mode)return;
    autoAttempt.current=mode;void run();
  },[mode,loading,busy,output,error]);
  function select(name:string,values:string[],fallback:string){return <label>{l[name]}<select aria-label={l[name]} value={String(params[name] ?? fallback)} disabled={busy} onChange={event=>change(name,event.target.value)}>{values.map(value=><option key={value} value={value}>{l[value]}</option>)}</select></label>;}
  function number(name:string,fallback:number,min:number,max:number,step=1){return <label>{l[name]}<input type="number" aria-label={l[name]} value={Number(params[name] ?? fallback)} min={min} max={max} step={step} disabled={busy} onChange={event=>change(name,event.target.valueAsNumber)} /></label>;}
  return <section className="workspace-result pdf-workspace" aria-label={u.workspace}>
    <div className="workspace-heading">{scene}<div><h2 role="status">{busy?u.working:loading?u.loading:heading}</h2>{output && duration && <p className="muted">{u.done!.replace('{time}',duration)}</p>}</div><button className="text-button" onClick={()=>host.reset()}>{busy||loading?u.cancel:u.reset}</button></div>
    <Guide ui={u} action={mode==='split'&&params.splitMode==='every'&&action!=='extract'?'split-every':action} done={!!output}/>
    <div className="pdf-controls">
      {operations.length>1 && <label>{l.mode}<select aria-label={l.mode} value={mode} disabled={busy||loading} onChange={event=>setModeValue(event.target.value)}>{operations.map(op=><option key={op} value={op}>{l[op]}</option>)}</select></label>}
      {mode==='split' && <>{params.intent!=='extract' && select('splitMode',['ranges','every'],'ranges')}{params.splitMode==='every' && params.intent!=='extract'?number('every',1,1,2000):<label>{l.ranges}<input aria-label={l.ranges} value={String(params.ranges ?? '')} placeholder={u.rangeExample} disabled={busy} onChange={event=>change('ranges',event.target.value)} /></label>}</>}
      {mode==='text' && select('textFormat',['plain','md'],'plain')}
      {mode==='images' && <>{select('format',['image/png','image/jpeg'],'image/png')}{number('scale',1.5,0.25,4,0.25)}</>}
      {(mode==='from-images'||mode==='merge'&&files.some(file=>file.type!=='application/pdf')) && <>{select('pageSize',['fit','a4','letter'],'fit')}{number('margin',0,0,144)}</>}
      <details className="pdf-help"><summary aria-label={u.help}>{u.helpSymbol}</summary><p>{params.intent==='remove'?u.removeHelp:params.intent==='extract'?u.extractHelp:mode==='split'?u.rangeHint:u.helpText}</p></details>
      <button className="pdf-primary primary" disabled={busy||loading||!valid&&!(error&&total===0)} onClick={()=>{if(error&&total===0&&files[0]?.type==='application/pdf')setInspectionAttempt(n=>n+1);else void(output?download():run());}}>{primary}</button>
    </div>
    {(busy||loading) && <p role="status">{progress}</p>}
    {error && <p role="alert">{error}</p>}{locked&&<button className="secondary" disabled={busy||loading} onClick={onUnlockFirst}>{u.unlockFirst}</button>}
    {(mode==='merge'||mode==='from-images') && <ol className="pdf-files" aria-label={u.files}>{files.map((file,index)=><li key={file.id} draggable={!busy} onDragStart={event=>{event.dataTransfer.setData('application/x-pdf-file',String(index));}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const from=event.dataTransfer.getData('application/x-pdf-file');if(from!==''&&!busy)moveFile(Number(from),index);}} onKeyDown={event=>{if(event.altKey && ['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();moveFile(index,index+(event.key==='ArrowUp'?-1:1));}}}>
      {file.type==='application/pdf'&&<Thumbnail host={host} page={{key:index,page:1,rotation:0,originalRotation:0}} queue={queue} active={!loading&&!busy} input={file} compact />}<span className={`type-badge type-${fileBadge(file.name,u.fileBadgeOther!).kind}`} aria-hidden="true">{fileBadge(file.name,u.fileBadgeOther!).label}</span><span className="pdf-file-name">{file.name}</span><button className="secondary" disabled={busy||index===0} onClick={()=>moveFile(index,index-1)}>{u.moveBefore}</button><button className="secondary" disabled={busy||index===files.length-1} onClick={()=>moveFile(index,index+1)}>{u.moveAfter}</button>
    </li>)}</ol>}
    {mode==='organise' && <ol className="pdf-pages" aria-label={u.pagesLabel}>{pages.map((page,index)=><li key={page.key} draggable={!busy} tabIndex={0} aria-label={u.selected!.replace('{n}',String(page.page)).replace('{rotation}',String((page.originalRotation+page.rotation)%360))} onKeyDown={event=>{if(event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();movePage(index,index+(event.key==='ArrowLeft'?-1:1));}}} onDragStart={event=>{event.dataTransfer.setData('application/x-pdf-page',String(index));}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const from=event.dataTransfer.getData('application/x-pdf-page');if(from!==''&&!busy)movePage(Number(from),index);}}>
      <Thumbnail host={host} page={page} queue={queue} active={!loading&&!busy} /><p>{u.preview!.replace('{n}',String(page.page))}</p><div className="pdf-page-controls">
        <button className="secondary" disabled={busy||index===0} onClick={()=>movePage(index,index-1)}>{u.moveBefore}</button><button className="secondary" disabled={busy||index===pages.length-1} onClick={()=>movePage(index,index+1)}>{u.moveAfter}</button>
        <button className="secondary" disabled={busy} onClick={()=>editPage(index,'rotate')}>{u.rotate}</button><button className="secondary" disabled={busy||pages.length>=2000} onClick={()=>editPage(index,'duplicate')}>{u.duplicate}</button><button className="secondary" disabled={busy} onClick={()=>editPage(index,'delete')}>{u.delete}</button>
      </div>
    </li>)}</ol>}
    <Outcome text={outcome}/>
  </section>;
}

interface WorkspaceProps {host:WorkspaceHost;scene?:ReactNode;duration?:string;onStateChange?:(state:'idle'|'working'|'done'|'error')=>void;onOptionsChange?:(operation:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>void}
export default function Workspace(props:WorkspaceProps) {
  const {host}=props;
  const [choice,setChoice]=useState({mode:String(host.initialParams.mode??''),params:host.initialParams,inputs:host.inputs});
  const latest=useRef({mode:choice.mode,params:choice.params,inputs:choice.inputs});
  const [resume,setResume]=useState<{mode:string;params:Record<string,JsonValue>;inputs:ArtifactRef[]} | undefined>(()=>typeof host.initialParams.unlockFrom==='string'?{mode:host.initialParams.unlockFrom,params:{...host.initialParams,mode:host.initialParams.unlockFrom},inputs:host.inputs}:undefined);
  const active=useMemo(()=>({...host,inputs:choice.inputs,initialParams:{...choice.params,...(choice.mode?{mode:choice.mode}:{})}}),[host,choice]);
  function choose(mode:string,params:Record<string,JsonValue>,inputs?:ArtifactRef[]){setChoice(current=>({...current,...(inputs?{inputs}:{}),mode,params:{...params,mode,intent:'all'}}));}
  function unlock(){const inputs=latest.current.inputs;setResume({mode:latest.current.mode||String(host.initialParams.mode??'organise'),params:latest.current.params,inputs});choose('unlock',latest.current.params,inputs.filter(ref=>ref.type==='application/pdf'));}
  const options=(mode:string,params:Record<string,JsonValue>,inputs:ArtifactRef[])=>{latest.current={mode,params,inputs};props.onOptionsChange?.(mode,params,inputs);};
  return (upgradeModes.includes(choice.mode)||choice.mode==='text'&&choice.inputs.length>1)?<UpgradeWorkspace key={choice.mode} {...props} host={active} onOptionsChange={options} onModeChange={choose} onUnlockFirst={unlock} {...(resume?{onUnlocked:(inputs:ArtifactRef[])=>{let index=0;const restored=resume.inputs.map(ref=>ref.type==='application/pdf'?inputs[index++]!:ref);setChoice({mode:resume.mode,params:resume.params,inputs:restored});setResume(undefined);}}:{})}/>:<ClassicWorkspace {...props} host={active} onOptionsChange={options} onModeChange={choose} onUnlockFirst={unlock}/>;
}
